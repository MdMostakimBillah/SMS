const STORAGE_PREFIX = 'edutech'

export function getSlug(): string | null {
  try {
    const s = sessionStorage.getItem('edutech_inst_slug')
    if (s) return s
    const l = localStorage.getItem('edutech_inst_slug')
    if (l) {
      try { sessionStorage.setItem('edutech_inst_slug', l) } catch { /* ignore */ }
      return l
    }
    const viewingId = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_viewing_id') : null
    if (viewingId) return viewingId
    const schoolDomain = typeof sessionStorage !== 'undefined'
      ? (sessionStorage.getItem('edutech_school_domain') || localStorage.getItem('edutech_school_domain'))
      : null
    if (schoolDomain) {
      try { sessionStorage.setItem('edutech_inst_slug', schoolDomain) } catch { /* ignore */ }
      return schoolDomain
    }
    const schoolId = typeof sessionStorage !== 'undefined'
      ? (sessionStorage.getItem('edutech_school_id') || localStorage.getItem('edutech_school_id'))
      : null
    if (schoolId) return schoolId
    if (typeof window !== 'undefined' && window.location?.pathname) {
      const match = window.location.pathname.match(/^\/i\/([^/]+)/)
      if (match && match[1] && match[1] !== 'super-admin') {
        const urlSlug = match[1]
        try {
          sessionStorage.setItem('edutech_inst_slug', urlSlug)
          localStorage.setItem('edutech_inst_slug', urlSlug)
        } catch { /* ignore */ }
        return urlSlug
      }
    }
    if (typeof sessionStorage !== 'undefined') {
      const userRaw = sessionStorage.getItem('edutech_user') || localStorage.getItem('edutech_user')
      if (userRaw) {
        try {
          const u = JSON.parse(userRaw)
          if (u?.role === 'super_admin') {
            const viewingId = sessionStorage.getItem('edutech_viewing_id')
            return viewingId || null
          }
          const slugOrId = u?.subdomain || u?.schoolDomain || u?.schoolId
          if (slugOrId) {
            try { sessionStorage.setItem('edutech_inst_slug', String(slugOrId)) } catch { /* ignore */ }
            return String(slugOrId)
          }
        } catch { /* ignore */ }
      }
    }
    if (typeof window !== 'undefined' && window.location?.pathname?.startsWith('/super-admin')) {
      const viewingId = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_viewing_id') : null
      return viewingId || null
    }
    if (typeof localStorage !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key && (key.startsWith('edutech-classes_') || key.startsWith('edutech-teachers_') || key.startsWith('edutech-admissions_'))) {
          const parts = key.split('_')
          const discovered = parts[1]
          if (discovered && !discovered.includes('_')) {
            try {
              sessionStorage.setItem('edutech_inst_slug', discovered)
              localStorage.setItem('edutech_inst_slug', discovered)
            } catch { /* ignore */ }
            return discovered
          }
        }
      }
    }
    return null
  } catch {
    return null
  }
}

function getUserId(): string | null {
  try {
    const sessUid = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_user_id') : null
    if (sessUid && sessUid !== 'default') return sessUid
    const localUid = typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_user_id') : null
    if (localUid && localUid !== 'default') return localUid
    const offlineRaw = typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_offline_session') : null
    if (offlineRaw) {
      const parsed = JSON.parse(offlineRaw)
      const offlineUid = parsed?.user?.email || parsed?.user?.id
      if (typeof offlineUid === 'string' && offlineUid.trim() && offlineUid !== 'default') {
        return offlineUid.trim()
      }
    }
    return null
  } catch {
    return null
  }
}

export function stageUserId(userId: string): boolean {
  const prev = getUserId()
  if (prev === userId) return false
  flushPendingWrites()
  try {
    sessionStorage.setItem('edutech_user_id', userId)
  } catch { /* ignore */ }
  try {
    localStorage.setItem('edutech_user_id', userId)
  } catch { /* ignore */ }
  return true
}

export function setUserId(userId: string): void {
  const prev = getUserId()
  try {
    sessionStorage.setItem('edutech_user_id', userId)
  } catch { /* ignore */ }
  try {
    localStorage.setItem('edutech_user_id', userId)
  } catch { /* ignore */ }
  if (userId && userId !== prev && getSlug()) {
    loadAllStores()
  }
}

export function clearUserId(): void {
  try {
    sessionStorage.removeItem('edutech_user_id')
  } catch { /* ignore */ }
  try {
    localStorage.removeItem('edutech_user_id')
  } catch { /* ignore */ }
}

export function getStorageKey(base: string): string {
  const slug = getSlug()
  const userId = getUserId()
  if (slug && userId) return `${base}_${slug}_${userId}`
  if (slug) return `${base}_${slug}`
  return base
}

export function nsKey(key: string): string {
  const slug = getSlug()
  const userId = getUserId()
  if (slug && userId) return `${STORAGE_PREFIX}_${key}_${slug}_${userId}`
  if (slug) return `${STORAGE_PREFIX}_${key}_${slug}`
  return `${STORAGE_PREFIX}_${key}`
}

export function nsGet(key: string): string | null {
  try {
    return localStorage.getItem(nsKey(key))
  } catch {
    return null
  }
}

export function nsSet(key: string, value: string): void {
  try {
    localStorage.setItem(nsKey(key), value)
  } catch { /* ignore */ }
}

export function nsRemove(key: string): void {
  try {
    localStorage.removeItem(nsKey(key))
  } catch { /* ignore */ }
}

export function migrateOldKeys(slug: string): void {
  const oldKeys = ['edutech_user', 'edutech_institutionId', 'edutech_institutionSubdomain']
  oldKeys.forEach((key) => {
    const oldVal = localStorage.getItem(key)
    if (oldVal) {
      const newKey = `${STORAGE_PREFIX}_${key}_${slug}`
      if (!localStorage.getItem(newKey)) {
        localStorage.setItem(newKey, oldVal)
      }
      localStorage.removeItem(key)
    }
  })
}

const INSTITUTION_STORE_KEYS = [
  'edutech-classes', 'edutech-teachers', 'edutech-exams', 'edutech-syllabus',
  'edutech-online', 'edutech-assignments', 'edutech-admissions', 'edutech-fees',
  'edutech-hr', 'edutech-todos', 'edutech-store',
  'edutech-expenses', 'edutech-others-income', 'edutech-hostel', 'edutech-transport',
]

export function cleanupOrphanedBaseKeys(): void {
  INSTITUTION_STORE_KEYS.forEach((key) => {
    if (localStorage.getItem(key)) {
      localStorage.removeItem(key)
    }
  })
}

import type { PersistStorage, StorageValue } from 'zustand/middleware/persist'
import { isWriteAllowed } from './writeGuard'
import { notifyVaultWrite, notifyVaultRemove, registerReloadRequester } from './vault/bridge'

type SlugChangeCallback = (slug: string | null) => void
const slugListeners: SlugChangeCallback[] = []

export function onSlugChange(cb: SlugChangeCallback): () => void {
  slugListeners.push(cb)
  return () => {
    const idx = slugListeners.indexOf(cb)
    if (idx >= 0) slugListeners.splice(idx, 1)
  }
}

const resetFns: Array<() => void> = []
const loadFns: Array<() => void> = []

let isResettingStores = false

export function isStoreResetInProgress(): boolean {
  return isResettingStores
}

export function registerStoreReset(resetFn: () => void): void {
  if (!resetFns.includes(resetFn)) {
    resetFns.push(resetFn)
  }
}

export function registerStoreLoad(loadFn: () => void): void {
  if (!loadFns.includes(loadFn)) {
    loadFns.push(loadFn)
  }
}

function resetAllStores(): void {
  isResettingStores = true
  try {
    resetFns.forEach((fn) => fn())
  } finally {
    isResettingStores = false
  }
}

export function loadAllStores(): void {
  loadFns.forEach((fn) => fn())
}

// Let the Local Data Vault ask every store to re-read storage after a
// vault JSON file changed on disk (see src/lib/vault/vault.ts).
registerReloadRequester(loadAllStores)

let loadedSlug: string | null = null

export function setSlug(slug: string): void {
  const current = getSlug()
  const needsReload = loadedSlug !== slug
  if (current === slug && !needsReload) return
  flushPendingWrites()
  try {
    sessionStorage.setItem('edutech_inst_slug', slug)
    localStorage.setItem('edutech_inst_slug', slug)
  } catch { /* ignore */ }
  loadedSlug = slug
  if (current !== slug) {
    resetAllStores()
  }
  slugListeners.forEach((cb) => cb(slug))
  loadAllStores()
}

export function clearSlug(): void {
  flushPendingWrites()
  loadedSlug = null
  try {
    sessionStorage.removeItem('edutech_inst_slug')
    sessionStorage.removeItem('edutech_school_domain')
    sessionStorage.removeItem('edutech_school_id')
    localStorage.removeItem('edutech_inst_slug')
    localStorage.removeItem('edutech_school_domain')
    localStorage.removeItem('edutech_school_id')
  } catch { /* ignore */ }
  slugListeners.forEach((cb) => cb(null))
  resetAllStores()
}

/**
 * Completely purge an institution's stored namespace and cached files.
 * Invoked when an institution is deleted by a super admin.
 */
export function purgeInstitutionStorage(slugOrId: string): void {
  if (!slugOrId) return
  const current = getSlug()
  if (current === slugOrId) {
    clearSlug()
  }
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k && (k.endsWith(`_${slugOrId}`) || k.includes(`_${slugOrId}_`) || k.includes(`_${slugOrId}`))) {
        localStorage.removeItem(k)
      }
    }
  } catch {
    /* ignore */
  }
}

/**
 * Run `fn` with the storage namespace pointed at `slug`, then put it back.
 *
 * Needed when seeding an institution that has just been created: its data has
 * to be written under its own key, but the person doing the creating — a super
 * admin — must not end up signed in to it. Reads the slug directly rather than
 * going through `setSlug` on purpose, so switching namespaces does not reset
 * and reload every store twice.
 *
 * Safe with the debounced persist: `createNamespacedStorage` resolves the key
 * when the write is scheduled, not when the timer fires, so a pending write
 * still lands under `slug` after this returns.
 */
export function withSlug<T>(slug: string, fn: () => T): T {
  const previous = getSlug()
  try {
    sessionStorage.setItem('edutech_inst_slug', slug)
    return fn()
  } finally {
    if (previous) sessionStorage.setItem('edutech_inst_slug', previous)
    else sessionStorage.removeItem('edutech_inst_slug')
  }
}

export function createNamespacedStorage<T>(base: string, fallback?: string, opts?: { debounce?: boolean; perUser?: boolean }): PersistStorage<T> {
  const isPerUser = !!opts?.perUser

  function resolveKey(slug: string | null): string {
    if (isPerUser) {
      const userId = getUserId()
      if (slug && userId) return `${base}_${slug}_${userId}`
      if (slug) return `${base}_${slug}`
      return (fallback || base)
    }
    return slug ? `${base}_${slug}` : (fallback || base)
  }

  const shouldDebounce = !!opts?.debounce

  return {
    getItem: (_name: string): StorageValue<T> | null => {
      const slug = getSlug()
      const key = resolveKey(slug)
      const pending = pendingWrites.get(key)
      if (pending) return JSON.parse(pending.value) as StorageValue<T>
      try {
        const raw = localStorage.getItem(key)
        if (raw) return JSON.parse(raw) as StorageValue<T>
        // Fallback: try without userId for per-user stores (migration from old format)
        if (isPerUser && slug && getUserId()) {
          const oldKey = `${base}_${slug}`
          const oldRaw = localStorage.getItem(oldKey)
          if (oldRaw) {
            localStorage.setItem(key, oldRaw)
            localStorage.removeItem(oldKey)
            return JSON.parse(oldRaw) as StorageValue<T>
          }
        }
        return null
      } catch { return null }
    },
    setItem: (_name: string, value: StorageValue<T>): void => {
      if (isResettingStores) return
      const slug = getSlug()
      const key = resolveKey(slug)
      if (shouldDebounce) {
        scheduleWrite(key, value)
        return
      }
      if (!isWriteAllowed()) return
      try {
        localStorage.setItem(key, JSON.stringify(value))
        notifyVaultWrite(key, JSON.stringify(value))
      } catch {
        // Quota exceeded — drop the write rather than breaking the UI.
      }
    },
    removeItem: (_name: string): void => {
      if (isResettingStores) return
      const slug = getSlug()
      const key = resolveKey(slug)
      cancelWrite(key)
      if (!isWriteAllowed()) return
      try {
        localStorage.removeItem(key)
      } catch { /* ignore */ }
      notifyVaultRemove(key)
    },
  }
}

const WRITE_DEBOUNCE_MS = 300
const pendingWrites = new Map<string, { timer: ReturnType<typeof setTimeout>; value: string }>()

function scheduleWrite(key: string, value: unknown): void {
  if (isResettingStores) return
  const json = JSON.stringify(value)
  const existing = pendingWrites.get(key)
  if (existing) clearTimeout(existing.timer)
  const timer = setTimeout(() => {
    pendingWrites.delete(key)
    if (isResettingStores || !isWriteAllowed()) return
    try {
      localStorage.setItem(key, json)
      notifyVaultWrite(key, json)
    } catch {
      // Quota exceeded — drop the write rather than breaking the UI.
    }
  }, WRITE_DEBOUNCE_MS)
  pendingWrites.set(key, { timer, value: json })
}

function cancelWrite(key: string): void {
  const existing = pendingWrites.get(key)
  if (existing) {
    clearTimeout(existing.timer)
    pendingWrites.delete(key)
  }
}

export function flushPendingWrites(): void {
  pendingWrites.forEach((entry, key) => {
    clearTimeout(entry.timer)
    if (!isWriteAllowed()) return
    try {
      localStorage.setItem(key, entry.value)
      notifyVaultWrite(key, entry.value)
    } catch {
      // Quota exceeded — drop the write.
    }
  })
  pendingWrites.clear()
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flushPendingWrites())
}
