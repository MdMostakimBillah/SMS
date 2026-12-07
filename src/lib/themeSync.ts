import { authApi } from './api'
import { getSlug } from './storage'
import { registerThemePersistHook } from './themeBridge'
import { applyDocumentTheme, useAppStore } from '@/store/appStore'
import type { Theme } from '@/types'

const PENDING_PREFIX = 'edutech_theme_pending_'

let syncTimer: ReturnType<typeof setTimeout> | null = null
let activeFlushInFlight: Promise<boolean> | null = null
let pendingPayload: { contextKey: string; pendingKey: string; theme: Theme; updatedAt: number } | null = null

function resolveActiveUserId(): string {
  try {
    const direct =
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_user_id') : null) ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_user_id') : null)
    if (direct && direct !== 'default') return direct

    const offlineRaw =
      typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_offline_session') : null
    if (offlineRaw) {
      const parsed = JSON.parse(offlineRaw)
      const ident = parsed?.user?.email || parsed?.user?.id
      if (typeof ident === 'string' && ident.trim() && ident !== 'default') {
        return ident.trim()
      }
    }
  } catch {
    /* ignore */
  }
  return ''
}

function getThemeContext(): { contextKey: string; pendingKey: string; userId: string } {
  const userId = resolveActiveUserId()
  const slug = getSlug() || 'user'
  const contextKey = `${slug}_${userId || 'anon'}`
  return {
    contextKey,
    pendingKey: `${PENDING_PREFIX}${contextKey}`,
    userId,
  }
}

function setPendingFlag(pendingKey: string, pending: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (pending) localStorage.setItem(pendingKey, String(Date.now()))
    else localStorage.removeItem(pendingKey)
  } catch {
    /* ignore */
  }
}

function hasPendingFlag(pendingKey: string): boolean {
  try {
    return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(pendingKey))
  } catch {
    return false
  }
}

async function saveThemeToServer(
  theme: Theme,
  updatedAt: number,
  pendingKey: string,
  expectedContextKey: string
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setPendingFlag(pendingKey, true)
    return false
  }
  if (typeof authApi?.updateTheme !== 'function') {
    return false
  }
  try {
    const res = await authApi.updateTheme({ theme, updatedAt })
    setPendingFlag(pendingKey, false)
    const active = getThemeContext()
    if (active.contextKey !== expectedContextKey) return true
    if (res?.theme && typeof res.updatedAt === 'number' && res.updatedAt > updatedAt) {
      useAppStore.getState().setTheme(res.theme, { updatedAt: res.updatedAt, skipServerSync: true })
    }
    return true
  } catch {
    setPendingFlag(pendingKey, true)
    return false
  }
}

/**
 * Queues a debounced server update for the currently signed-in account's theme.
 */
export function persistThemeToServer(
  theme: Theme,
  updatedAt: number,
  options?: { skipServer?: boolean }
): void {
  if (options?.skipServer) return
  const ctx = getThemeContext()
  if (!ctx.userId || ctx.userId === 'default') return

  setPendingFlag(ctx.pendingKey, true)
  pendingPayload = {
    contextKey: ctx.contextKey,
    pendingKey: ctx.pendingKey,
    theme,
    updatedAt,
  }

  if (syncTimer) clearTimeout(syncTimer)
  syncTimer = setTimeout(() => {
    syncTimer = null
    const queued = pendingPayload
    pendingPayload = null
    if (queued) {
      void saveThemeToServer(queued.theme, queued.updatedAt, queued.pendingKey, queued.contextKey)
    }
  }, 120)
}

/**
 * Flushes any queued theme update immediately (e.g. before logging out).
 */
export async function flushPendingThemeSync(): Promise<boolean> {
  if (syncTimer) {
    clearTimeout(syncTimer)
    syncTimer = null
  }
  if (activeFlushInFlight) return activeFlushInFlight

  const ctx = getThemeContext()
  const queued = pendingPayload
  pendingPayload = null

  const hasPending = Boolean(queued) || hasPendingFlag(ctx.pendingKey)
  if (!hasPending || !ctx.userId || ctx.userId === 'default') {
    return true
  }

  const target = queued || {
    contextKey: ctx.contextKey,
    pendingKey: ctx.pendingKey,
    theme: useAppStore.getState().theme,
    updatedAt: useAppStore.getState().themeUpdatedAt || Date.now(),
  }

  activeFlushInFlight = saveThemeToServer(
    target.theme,
    target.updatedAt,
    target.pendingKey,
    target.contextKey
  ).finally(() => {
    activeFlushInFlight = null
  })

  return activeFlushInFlight
}

/**
 * Reconciles the signed-in account's local theme with the backend account record
 * so switching theme on one device applies across all other devices for that account.
 */
export async function reconcileAccountTheme(
  serverTheme?: Theme | null,
  serverUpdatedAt = 0
): Promise<void> {
  const ctx = getThemeContext()
  if (!ctx.userId || ctx.userId === 'default') return

  const { theme: localTheme, themeUpdatedAt } = useAppStore.getState()
  const localTs = typeof themeUpdatedAt === 'number' ? themeUpdatedAt : 0
  const serverTs = typeof serverUpdatedAt === 'number' ? serverUpdatedAt : 0
  const pendingUpload = hasPendingFlag(ctx.pendingKey)

  if ((pendingUpload || localTs > serverTs) && localTs > 0) {
    await saveThemeToServer(localTheme, localTs, ctx.pendingKey, ctx.contextKey)
    return
  }

  if (
    serverTheme &&
    (serverTheme === 'light' || serverTheme === 'dark' || serverTheme === 'system') &&
    serverTs > localTs
  ) {
    useAppStore.getState().setTheme(serverTheme, { updatedAt: serverTs, skipServerSync: true })
    applyDocumentTheme(serverTheme)
    setPendingFlag(ctx.pendingKey, false)
    return
  }

  // Push initial local preference if no server timestamp exists yet
  if (!serverTheme && serverTs === 0 && localTs > 0) {
    await saveThemeToServer(localTheme, localTs, ctx.pendingKey, ctx.contextKey)
  }
}

/**
 * Fetches the latest theme for the signed-in account and reconciles locally.
 */
export async function refreshAccountThemeFromServer(): Promise<void> {
  const ctx = getThemeContext()
  if (!ctx.userId || ctx.userId === 'default') return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  if (typeof authApi?.getTheme !== 'function') return
  try {
    const res = await authApi.getTheme()
    await reconcileAccountTheme(res?.theme ?? null, res?.updatedAt ?? 0)
  } catch {
    /* keep local preference when offline/unreachable */
  }
}

registerThemePersistHook(persistThemeToServer)
