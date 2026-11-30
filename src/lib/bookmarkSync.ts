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
import {
  registerBookmarkPersistHook,
  registerBookmarkLifecycleHooks,
} from './bookmarkBridge'
import { useAppStore } from '@/store/appStore'

export type BookmarkSyncState = 'idle' | 'syncing' | 'synced' | 'local_only'

const PENDING_PREFIX = 'edutech_bookmarks_pending_'
const MIRROR_PREFIX = 'edutech-bookmarks'

let syncState: BookmarkSyncState = 'idle'
const listeners = new Set<(state: BookmarkSyncState) => void>()
let dbSyncTimer: ReturnType<typeof setTimeout> | null = null
let activeFlushInFlight: Promise<boolean> | null = null
let activeBookmarkContextKey: string | null = null
let pendingQueuedSync: { ctx: BookmarkContext; bookmarks: string[]; updatedAt: number } | null = null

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

function resolveActiveUserId(): string {
  try {
    const direct =
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_user_id') : null) ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_user_id') : null)
    if (direct && direct !== 'default') return direct
    const rawUser =
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_user') : null) ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_user') : null)
    if (rawUser) {
      const parsed = JSON.parse(rawUser)
      const userIdent = parsed?.email || parsed?.id
      if (typeof userIdent === 'string' && userIdent.trim() && userIdent !== 'default') {
        return userIdent.trim()
      }
    }
    const offlineRaw =
      typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_offline_session') : null
    if (offlineRaw) {
      const parsed = JSON.parse(offlineRaw)
      const offlineIdent = parsed?.user?.email || parsed?.user?.id
      if (typeof offlineIdent === 'string' && offlineIdent.trim() && offlineIdent !== 'default') {
        return offlineIdent.trim()
      }
    }
  } catch {
    /* ignore */
  }
  return ''
}

export function getBookmarkContext(explicitSlug?: string | null): BookmarkContext {
  const userId = resolveActiveUserId()

  const viewingId =
    typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_viewing_id') : null

  const resolvedSlug =
    explicitSlug ||
    viewingId ||
    getSlug() ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_inst_slug') : null) ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_inst_slug') : null) ||
    'edutech'

  const safeUid = userId || 'anon'
  const contextKey = `${resolvedSlug}_${safeUid}`
  const mirrorKey = `${MIRROR_PREFIX}_${resolvedSlug}_${safeUid}`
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
 * Write navigation bookmarks immediately to account-scoped Local PC Storage layers:
 * 1) Namespaced localStorage mirror (`edutech-bookmarks_{slug}_{userId}`)
 * 2) IndexedDB permanent config store (`bookmarksByContext`)
 * 3) Connected Local PC File System Vault folder (`{slug}/users/{userId}/bookmarks.json`)
 */
export async function saveBookmarksToLocalPc(
  bookmarks: string[],
  updatedAt: number,
  explicitSlug?: string | null
): Promise<void> {
  const ctx = getBookmarkContext(explicitSlug)
  if (!ctx.userId || ctx.userId === 'default') return

  const clean = dedupeNormalized(bookmarks)

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        ctx.mirrorKey,
        JSON.stringify({ state: { bookmarks: clean, updatedAt }, version: 1 })
      )
    }
  } catch {
    /* ignore quota error */
  }

  await savePermanentBookmarks(ctx.contextKey, clean, updatedAt).catch(() => {})
  await writeBookmarksToVaultFolder(clean, updatedAt, ctx.slug, ctx.userId).catch(() => false)
}

/**
 * Push current bookmarks to Provider Cloud (`schools.bookmarks_data` / `super_admin_bookmarks`),
 * falling back to an offline pending queue if connectivity is temporarily lost.
 */
export async function saveBookmarksToInstitutionDb(
  bookmarks: string[],
  updatedAt: number,
  explicitSlug?: string | null,
  explicitCtx?: BookmarkContext
): Promise<boolean> {
  const ctx = explicitCtx ?? getBookmarkContext(explicitSlug)
  if (!ctx.userId || ctx.userId === 'default') return false

  const clean = dedupeNormalized(bookmarks)

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    markPendingDbSync(ctx.pendingKey, true)
    emitSyncState('local_only')
    return false
  }

  emitSyncState('syncing')
  try {
    const res = await schoolsApi.saveBookmarks(ctx.slug, clean, updatedAt)
    markPendingDbSync(ctx.pendingKey, false)
    if (
      res &&
      Array.isArray(res.bookmarks) &&
      typeof res.updatedAt === 'number' &&
      res.updatedAt > updatedAt &&
      getBookmarkContext(ctx.slug).contextKey === ctx.contextKey
    ) {
      const serverClean = dedupeNormalized(res.bookmarks)
      useAppStore.getState().setBookmarks(serverClean, res.updatedAt, {
        skipServerSync: true,
        skipLocalSync: true,
      })
      void saveBookmarksToLocalPc(serverClean, res.updatedAt, ctx.slug)
    }
    emitSyncState('synced')
    return true
  } catch {
    markPendingDbSync(ctx.pendingKey, true)
    emitSyncState('local_only')
    return false
  }
}

/**
 * Persist bookmarks to BOTH Local PC Storage and Provider Cloud per account.
 */
export function persistBookmarksDual(
  bookmarks: string[],
  updatedAt: number,
  options?: { skipServer?: boolean; slug?: string | null }
): void {
  const ctx = getBookmarkContext(options?.slug)
  if (!ctx.userId || ctx.userId === 'default') return
  activeBookmarkContextKey = ctx.contextKey

  const clean = dedupeNormalized(bookmarks)
  void saveBookmarksToLocalPc(clean, updatedAt, ctx.slug)

  if (options?.skipServer) return

  markPendingDbSync(ctx.pendingKey, true)
  pendingQueuedSync = { ctx, bookmarks: clean, updatedAt }

  if (dbSyncTimer) clearTimeout(dbSyncTimer)
  dbSyncTimer = setTimeout(() => {
    dbSyncTimer = null
    const queued = pendingQueuedSync
    pendingQueuedSync = null
    if (queued) {
      void saveBookmarksToInstitutionDb(queued.bookmarks, queued.updatedAt, queued.ctx.slug, queued.ctx)
    } else {
      void saveBookmarksToInstitutionDb(clean, updatedAt, ctx.slug, ctx)
    }
  }, 150)
}

/**
 * Reconcile bookmarks across account-scoped Local PC Storage and Provider Cloud.
 */
export async function syncBookmarksWithServerAndLocal(explicitSlug?: string | null): Promise<void> {
  const ctx = getBookmarkContext(explicitSlug)
  if (!ctx.userId || ctx.userId === 'default') return
  const uid = ctx.userId

  // Never let stale in-memory bookmarks from a previous account/institution overwrite the active context
  if (activeBookmarkContextKey && activeBookmarkContextKey !== ctx.contextKey) {
    useAppStore.getState().setBookmarks([], 0, { skipServerSync: true, skipLocalSync: true })
  }
  activeBookmarkContextKey = ctx.contextKey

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
        if (
          Array.isArray(mState?.bookmarks) &&
          (mTs > bestLocalUpdatedAt || (bestLocalUpdatedAt === 0 && bestLocalBookmarks.length === 0 && mState.bookmarks.length > 0))
        ) {
          bestLocalBookmarks = dedupeNormalized(mState.bookmarks)
          bestLocalUpdatedAt = mTs
        }
      }
    }
  } catch {
    /* ignore */
  }

  const idbRecord = getPermanentBookmarksSync(ctx.contextKey)
  if (
    idbRecord &&
    (idbRecord.updatedAt > bestLocalUpdatedAt || (bestLocalUpdatedAt === 0 && bestLocalBookmarks.length === 0 && idbRecord.bookmarks.length > 0))
  ) {
    bestLocalBookmarks = dedupeNormalized(idbRecord.bookmarks)
    bestLocalUpdatedAt = idbRecord.updatedAt
  }

  const vaultRecord = await readBookmarksFromVaultFolder(ctx.slug, uid).catch(() => null)
  if (
    vaultRecord &&
    (vaultRecord.updatedAt > bestLocalUpdatedAt || (bestLocalUpdatedAt === 0 && bestLocalBookmarks.length === 0 && vaultRecord.bookmarks.length > 0))
  ) {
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

  // Always ensure all Local PC layers hold the consolidated local copy
  if (bestLocalBookmarks.length > 0 || bestLocalUpdatedAt > 0) {
    void saveBookmarksToLocalPc(bestLocalBookmarks, bestLocalUpdatedAt, ctx.slug)
  }

  // 2. Reconcile with Provider Cloud when online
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
      (bestLocalBookmarks.length > 0 || pendingUpload || bestLocalUpdatedAt > 0)
    ) {
      // Local PC changes are newer or queued while offline → push to Provider Cloud
      await saveBookmarksToInstitutionDb(bestLocalBookmarks, bestLocalUpdatedAt || Date.now(), ctx.slug, ctx)
    } else if (
      serverUpdatedAt > bestLocalUpdatedAt ||
      (bestLocalUpdatedAt === 0 && bestLocalBookmarks.length === 0 && serverBookmarks.length > 0)
    ) {
      // Provider Cloud is newer → hydrate live store & all Local PC Storage layers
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

/** Flush queued local bookmark edits to Provider Cloud once online or before page exit/logout. */
export async function flushPendingBookmarkSync(): Promise<boolean> {
  if (dbSyncTimer && pendingQueuedSync) {
    clearTimeout(dbSyncTimer)
    dbSyncTimer = null
    const queued = pendingQueuedSync
    pendingQueuedSync = null
    return saveBookmarksToInstitutionDb(queued.bookmarks, queued.updatedAt, queued.ctx.slug, queued.ctx)
  }
  if (activeFlushInFlight) return activeFlushInFlight
  const ctx = getBookmarkContext()
  if (!ctx.userId || ctx.userId === 'default' || !hasPendingDbSync(ctx.pendingKey)) return true

  activeFlushInFlight = (async () => {
    const state = useAppStore.getState()
    return saveBookmarksToInstitutionDb(state.bookmarks, state.bookmarksUpdatedAt || Date.now(), ctx.slug, ctx)
  })().finally(() => {
    activeFlushInFlight = null
  })
  return activeFlushInFlight
}

registerBookmarkPersistHook(persistBookmarksDual)
registerBookmarkLifecycleHooks({
  onReset: () => {
    if (dbSyncTimer && pendingQueuedSync) {
      clearTimeout(dbSyncTimer)
      dbSyncTimer = null
      const queued = pendingQueuedSync
      pendingQueuedSync = null
      void saveBookmarksToInstitutionDb(queued.bookmarks, queued.updatedAt, queued.ctx.slug, queued.ctx)
    }
    activeBookmarkContextKey = null
  },
  onLoad: () => {
    const ctx = getBookmarkContext()
    activeBookmarkContextKey = ctx.userId && ctx.userId !== 'default' ? ctx.contextKey : null
  },
})

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void flushPendingBookmarkSync()
  })
  window.addEventListener('pagehide', () => {
    void flushPendingBookmarkSync()
  })
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingBookmarkSync()
      }
    })
  }
}
