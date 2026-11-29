import { schoolsApi } from './api'
import { getSlug } from './storage'
import {
  getPermanentBookmarksSync,
  savePermanentBookmarks,
} from './permanentConfig'
import {
  readBookmarksFromVaultFolder,
  writeBookmarksToVaultFolder,
} from './vault/vault'
import { normalizeBookmarkPath } from './navCatalog'
import { registerBookmarkPersistHook } from './bookmarkBridge'
import { useAppStore } from '@/store/appStore'

export type BookmarkSyncState = 'idle' | 'syncing' | 'synced' | 'local_only'

const PENDING_PREFIX = 'edutech_bookmarks_pending_'
const MIRROR_PREFIX = 'edutech-bookmarks'

let syncState: BookmarkSyncState = 'idle'
const listeners = new Set<(state: BookmarkSyncState) => void>()
let dbSyncTimer: ReturnType<typeof setTimeout> | null = null
let activeFlushInFlight: Promise<boolean> | null = null

function emitSyncState(next: BookmarkSyncState): void {
  syncState = next
  listeners.forEach((cb) => {
    try {
      cb(next)
    } catch {
      /* ignore listener errors */
    }
  })
}

export function getBookmarkSyncStatus(): BookmarkSyncState {
  return syncState
}

export function subscribeBookmarkSyncStatus(cb: (state: BookmarkSyncState) => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export interface BookmarkContext {
  slug: string
  userId: string
  contextKey: string
  mirrorKey: string
  pendingKey: string
}

export function getBookmarkContext(explicitSlug?: string | null): BookmarkContext {
  const userId =
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_user_id') : null) ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_user_id') : null) ||
    'default'

  const viewingId =
    typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_viewing_id') : null

  const resolvedSlug =
    explicitSlug ||
    viewingId ||
    getSlug() ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_inst_slug') : null) ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_inst_slug') : null) ||
    'edutech'

  const contextKey = `${resolvedSlug}_${userId}`
  const mirrorKey = userId !== 'default' ? `${MIRROR_PREFIX}_${resolvedSlug}_${userId}` : `${MIRROR_PREFIX}_${resolvedSlug}`
  const pendingKey = `${PENDING_PREFIX}${contextKey}`

  return { slug: resolvedSlug, userId, contextKey, mirrorKey, pendingKey }
}

function dedupeNormalized(paths: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of paths) {
    const clean = normalizeBookmarkPath(raw)
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      out.push(clean)
    }
  }
  return out
}

function markPendingDbSync(pendingKey: string, pending: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (pending) localStorage.setItem(pendingKey, String(Date.now()))
    else localStorage.removeItem(pendingKey)
  } catch {
    /* ignore */
  }
}

function hasPendingDbSync(pendingKey: string): boolean {
  try {
    return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(pendingKey))
  } catch {
    return false
  }
}

/**
 * Write navigation bookmarks immediately to Local PC Storage layers:
 * 1) Namespaced localStorage mirror (`edutech-bookmarks_{slug}_{userId}`)
 * 2) IndexedDB permanent config store (`bookmarksByContext`)
 * 3) Connected Local PC File System Vault folder (`bookmarks.json` + `users/{userId}/bookmarks.json`)
 */
export async function saveBookmarksToLocalPc(
  bookmarks: string[],
  updatedAt: number,
  explicitSlug?: string | null
): Promise<void> {
  const clean = dedupeNormalized(bookmarks)
  const { slug, userId, contextKey, mirrorKey } = getBookmarkContext(explicitSlug)
  const uid = userId === 'default' ? null : userId

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        mirrorKey,
        JSON.stringify({ state: { bookmarks: clean, updatedAt }, version: 1 })
      )
    }
  } catch {
    /* ignore quota error */
  }

  await savePermanentBookmarks(contextKey, clean, updatedAt).catch(() => {})
  await writeBookmarksToVaultFolder(clean, updatedAt, slug, uid).catch(() => false)
}

/**
 * Push current bookmarks to the Institution Database (`schools.bookmarks_data`),
 * falling back to offline pending queue if connectivity is temporarily lost.
 */
export async function saveBookmarksToInstitutionDb(
  bookmarks: string[],
  updatedAt: number,
  explicitSlug?: string | null
): Promise<boolean> {
  const clean = dedupeNormalized(bookmarks)
  const ctx = getBookmarkContext(explicitSlug)

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    markPendingDbSync(ctx.pendingKey, true)
    emitSyncState('local_only')
    return false
  }

  emitSyncState('syncing')
  try {
    await schoolsApi.saveBookmarks(ctx.slug, clean, updatedAt)
    markPendingDbSync(ctx.pendingKey, false)
    emitSyncState('synced')
    return true
  } catch {
    markPendingDbSync(ctx.pendingKey, true)
    emitSyncState('local_only')
    return false
  }
}

/**
 * Persist bookmarks to BOTH Local PC storage and Institution Database.
 */
export function persistBookmarksDual(
  bookmarks: string[],
  updatedAt: number,
  options?: { skipServer?: boolean; slug?: string | null }
): void {
  const clean = dedupeNormalized(bookmarks)
  void saveBookmarksToLocalPc(clean, updatedAt, options?.slug)

  if (options?.skipServer) return

  const ctx = getBookmarkContext(options?.slug)
  markPendingDbSync(ctx.pendingKey, true)

  if (dbSyncTimer) clearTimeout(dbSyncTimer)
  dbSyncTimer = setTimeout(() => {
    dbSyncTimer = null
    void saveBookmarksToInstitutionDb(clean, updatedAt, options?.slug)
  }, 150)
}

/**
 * Reconcile bookmarks across Local PC Storage (localStorage + IndexedDB + connected PC Folder)
 * and Institution Database (`GET /api/schools/:slug/bookmarks`).
 */
export async function syncBookmarksWithServerAndLocal(explicitSlug?: string | null): Promise<void> {
  const ctx = getBookmarkContext(explicitSlug)
  const uid = ctx.userId === 'default' ? null : ctx.userId

  // 1. Gather best local snapshot across store, localStorage mirror, IndexedDB, and connected PC folder
  const appState = useAppStore.getState()
  let bestLocalBookmarks = dedupeNormalized(appState.bookmarks || [])
  let bestLocalUpdatedAt = appState.bookmarksUpdatedAt || 0

  try {
    if (typeof localStorage !== 'undefined') {
      const mirrorRaw = localStorage.getItem(ctx.mirrorKey)
      if (mirrorRaw) {
        const parsed = JSON.parse(mirrorRaw)
        const mState = parsed?.state ?? parsed
        const mTs = typeof mState?.updatedAt === 'number' ? mState.updatedAt : 0
        if (Array.isArray(mState?.bookmarks) && (mTs > bestLocalUpdatedAt || bestLocalBookmarks.length === 0)) {
          bestLocalBookmarks = dedupeNormalized(mState.bookmarks)
          bestLocalUpdatedAt = mTs
        }
      }
    }
  } catch {
    /* ignore */
  }

  const idbRecord = getPermanentBookmarksSync(ctx.contextKey)
  if (idbRecord && (idbRecord.updatedAt > bestLocalUpdatedAt || bestLocalBookmarks.length === 0)) {
    bestLocalBookmarks = dedupeNormalized(idbRecord.bookmarks)
    bestLocalUpdatedAt = idbRecord.updatedAt
  }

  const vaultRecord = await readBookmarksFromVaultFolder(ctx.slug, uid).catch(() => null)
  if (vaultRecord && (vaultRecord.updatedAt > bestLocalUpdatedAt || bestLocalBookmarks.length === 0)) {
    bestLocalBookmarks = dedupeNormalized(vaultRecord.bookmarks)
    bestLocalUpdatedAt = vaultRecord.updatedAt
  }

  // Apply best local snapshot immediately to live store if it differs
  if (
    bestLocalUpdatedAt > (appState.bookmarksUpdatedAt || 0) ||
    (appState.bookmarks.length === 0 && bestLocalBookmarks.length > 0)
  ) {
    useAppStore.getState().setBookmarks(bestLocalBookmarks, bestLocalUpdatedAt || Date.now(), {
      skipServerSync: true,
      skipLocalSync: true,
    })
  }

  // Always ensure Local PC layers hold the consolidated local copy
  if (bestLocalBookmarks.length > 0 || bestLocalUpdatedAt > 0) {
    void saveBookmarksToLocalPc(bestLocalBookmarks, bestLocalUpdatedAt, ctx.slug)
  }

  // 2. Reconcile with Institution Database when online
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    emitSyncState('local_only')
    return
  }

  const pendingUpload = hasPendingDbSync(ctx.pendingKey)
  emitSyncState('syncing')
  try {
    const serverRes = await schoolsApi.getBookmarks(ctx.slug)
    const serverBookmarks = dedupeNormalized(Array.isArray(serverRes?.bookmarks) ? serverRes.bookmarks : [])
    const serverUpdatedAt = typeof serverRes?.updatedAt === 'number' ? serverRes.updatedAt : 0

    if (
      (pendingUpload || bestLocalUpdatedAt > serverUpdatedAt) &&
      (bestLocalBookmarks.length > 0 || pendingUpload)
    ) {
      // Local PC changes are newer or queued while offline → push to Institution DB
      await saveBookmarksToInstitutionDb(bestLocalBookmarks, bestLocalUpdatedAt || Date.now(), ctx.slug)
    } else if (
      serverUpdatedAt > bestLocalUpdatedAt ||
      (bestLocalBookmarks.length === 0 && serverBookmarks.length > 0)
    ) {
      // Institution DB is newer → hydrate live store & Local PC storage
      const finalTs = serverUpdatedAt || Date.now()
      useAppStore.getState().setBookmarks(serverBookmarks, finalTs, {
        skipServerSync: true,
        skipLocalSync: true,
      })
      await saveBookmarksToLocalPc(serverBookmarks, finalTs, ctx.slug)
      emitSyncState('synced')
    } else {
      emitSyncState('synced')
    }
  } catch {
    emitSyncState('local_only')
  }
}

/** Flush queued local bookmark edits to Institution DB once online connectivity returns. */
export async function flushPendingBookmarkSync(): Promise<boolean> {
  if (activeFlushInFlight) return activeFlushInFlight
  activeFlushInFlight = (async () => {
    const ctx = getBookmarkContext()
    if (!hasPendingDbSync(ctx.pendingKey)) return true
    const state = useAppStore.getState()
    return saveBookmarksToInstitutionDb(state.bookmarks, state.bookmarksUpdatedAt || Date.now(), ctx.slug)
  })().finally(() => {
    activeFlushInFlight = null
  })
  return activeFlushInFlight
}

registerBookmarkPersistHook(persistBookmarksDual)

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void flushPendingBookmarkSync()
  })
}
