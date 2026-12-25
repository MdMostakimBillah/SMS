import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from 'react'
import { authApi, ApiError, type SessionUser } from '@/lib/api'
import { nsRemove, setUserId, stageUserId, loadAllStores, clearUserId, clearSlug, setSlug, getSlug } from '@/lib/storage'
import { flushPendingBookmarkSync } from '@/lib/bookmarkSync'
import {
  reconcileAccountTheme,
  refreshAccountThemeFromServer,
  flushPendingThemeSync,
} from '@/lib/themeSync'
import { useClassStore, mapSchoolToInstitutionSettings, generateLightColors, generateDarkColors } from '@/store/classStore'
import { useAppStore } from '@/store/appStore'
import { applyThemeColors, clearThemeColors } from '@/hooks/useThemeColors'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { useUserAccountStore } from '@/store/userAccountStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useInstitutionPaymentStore } from '@/store/institutionPaymentStore'
import { useSmsStore } from '@/store/smsStore'
import { isLocalComputerMode, setLocalStorageMode, clearActiveStorageModeKeys } from '@/lib/storageMode'
import {
  saveOfflineSession,
  getOfflineSession,
  clearOfflineSession,
  isOfflineSessionValid,
  type OfflineUser,
} from '@/lib/offlineSession'

export type SessionSource = 'server' | 'offline_cache' | null

export type User = OfflineUser

export interface LoginResult {
  user?: User
  requiresVerification?: boolean
  verificationToken?: string
  verificationCode?: string
  emailSent?: boolean
  emailError?: string
}

interface AuthContextType {
  user: User | null
  loading: boolean
  /** True when the last /me check failed for a non-401 reason (server unreachable) and no offline session exists. */
  restoreFailed: boolean
  sessionSource: SessionSource
  /** Re-runs the server session check (used by the connection-error screen). */
  retryRestore: () => void
  updateCurrentUser: (partial: Partial<User>) => void
  login: (
    email: string,
    password: string,
    securityPin?: string,
    verificationToken?: string,
    institutionSlug?: string
  ) => Promise<LoginResult | User | void>
  register: (email: string, password: string, name: string, role?: string) => Promise<void>
  logout: () => void
  error: string | null
  clearError: () => void
  isLockedOut: boolean
  lockoutRemaining: number
}

export const AuthContext = createContext<AuthContextType | null>(null)

// Client-side throttling hints (UX only — the server rate-limits authoritatively).
// Keys are namespaced "api" to avoid colliding with InstitutionLogin's own counters.
const ATTEMPTS_KEY = 'edutech_api_login_attempts'
const LOCKOUT_KEY = 'edutech_api_lockout_until'
const MAX_ATTEMPTS = 3
const LOCKOUT_DURATION = 5 * 60 * 1000 // 5 minutes
const SERVER_LOCKOUT_DURATION = 60 * 1000 // matches server rate-limit window
const SESSION_CHECK_INTERVAL = 5 * 60 * 1000

function getAttempts(): number {
  return Number(localStorage.getItem(ATTEMPTS_KEY) || '0')
}

function getLockoutUntil(): number {
  return Number(localStorage.getItem(LOCKOUT_KEY) || '0')
}

function isCurrentlyLockedOut(): boolean {
  return Date.now() < getLockoutUntil()
}

function getLockoutRemaining(): number {
  const remaining = getLockoutUntil() - Date.now()
  return remaining > 0 ? remaining : 0
}

function recordFailedAttempt(): void {
  const attempts = getAttempts() + 1
  localStorage.setItem(ATTEMPTS_KEY, String(attempts))
  if (attempts >= MAX_ATTEMPTS) {
    localStorage.setItem(LOCKOUT_KEY, String(Date.now() + LOCKOUT_DURATION))
  }
}

function recordServerLockout(): void {
  localStorage.setItem(LOCKOUT_KEY, String(Date.now() + SERVER_LOCKOUT_DURATION))
}

function clearLoginAttempts(): void {
  localStorage.removeItem(ATTEMPTS_KEY)
  localStorage.removeItem(LOCKOUT_KEY)
}

function applyError(err: unknown, fallback: string, onLockoutState: (locked: boolean, remaining: number) => void): string {
  if (err instanceof ApiError && err.status === 429) {
    recordServerLockout()
    onLockoutState(true, SERVER_LOCKOUT_DURATION)
    return err.message
  }
  // Transient backend/DB outages (5xx) or aborted/network errors must not burn login attempts
  if (
    (err instanceof ApiError && err.status >= 500) ||
    (err instanceof Error && (err.name === 'AbortError' || err instanceof TypeError))
  ) {
    return err instanceof ApiError
      ? err.message
      : 'Unable to reach server. Please check your connection and try again.'
  }
  recordFailedAttempt()
  const attempts = getAttempts()
  if (attempts >= MAX_ATTEMPTS) {
    onLockoutState(true, LOCKOUT_DURATION)
    return 'Too many failed attempts. Locked out for 5 minutes.'
  }
  const base = err instanceof ApiError ? err.message : fallback
  return `${base}. ${MAX_ATTEMPTS - attempts} attempt(s) remaining.`
}

/** Removes every legacy identity key so a logout can never resurrect a session. */
function clearAllIdentityKeys(): void {
  const legacyKeys = ['edutech_current_user', 'edutech_user', 'edutech_superadmin_user']
  for (const key of legacyKeys) {
    localStorage.removeItem(key)
  }
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('edutech_user_') || key.startsWith('edutech_institutionId')) {
      localStorage.removeItem(key)
    }
  }
  sessionStorage.removeItem('edutech_viewing_id')
  sessionStorage.removeItem('edutech_user_id')
  sessionStorage.removeItem('edutech_user_role')
}

function serverUserToUser(u: SessionUser): User {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    schoolId: u.schoolId,
    schoolName: u.schoolName,
    avatar: u.avatar,
    subdomain: u.schoolDomain || null,
    schoolDomain: u.schoolDomain || null,
    staffId: u.staffId || undefined,
    photo: u.avatar,
    theme: u.theme ?? null,
    themeUpdatedAt: u.themeUpdatedAt ?? 0,
    school: u.school || null,
  }
}

function resolveUserSlug(u: User): string {
  return (
    u.schoolDomain ||
    u.subdomain ||
    u.school?.domain ||
    (u.schoolName ? u.schoolName.toLowerCase().replace(/\s+/g, '-') : '') ||
    'default'
  )
}

async function resolveSessionSchoolContext(rawUser: SessionUser, userObj: User): Promise<void> {
  const prevSlug = getSlug()
  const userChanged = stageUserId(userObj.email)

  if (rawUser.role === 'super_admin' && typeof sessionStorage !== 'undefined') {
    const viewingId = sessionStorage.getItem('edutech_viewing_id')
    if (viewingId) {
      try {
        const pubSchool = await authApi.getPublicSchool(viewingId)
        if (pubSchool?.school) {
          syncUserSchool(pubSchool.school, { ...rawUser, schoolDomain: pubSchool.school.domain })
        }
      } catch {
        /* ignore */
      }
    }
  } else if (rawUser.role !== 'super_admin' && rawUser.school) {
    syncUserSchool(rawUser.school, rawUser)
  } else {
    const resolved = resolveUserSlug(userObj)
    if (resolved && resolved !== 'default') {
      setSlug(resolved)
    }
  }

  if (userChanged && getSlug() === prevSlug) {
    loadAllStores()
  }
}

function resolveOfflineSessionContext(offline: { user: User; slug?: string | null }): void {
  const prevSlug = getSlug()
  const userChanged = stageUserId(offline.user.email)
  if (offline.user.school) {
    syncUserSchool(offline.user.school, offline.user)
  } else if (offline.slug) {
    setSlug(offline.slug)
  }
  if (userChanged && getSlug() === prevSlug) {
    loadAllStores()
  }
}

export function syncUserSchool(school: any, u: SessionUser | User): void {
  if (!school) return

  const targetSlug =
    u.schoolDomain ||
    school.domain ||
    school.slug ||
    (u.schoolName ? u.schoolName.toLowerCase().replace(/\s+/g, '-') : '')

  const syncSubscriptionToStores = () => {
    const classUpdates: Record<string, any> = {}
    if (school.expiresAt !== undefined) classUpdates.expiresAt = school.expiresAt || null
    if (school.status) classUpdates.status = school.status
    if (Object.keys(classUpdates).length > 0) {
      useClassStore.getState().updateInstitution(classUpdates)
    }

    if (targetSlug) {
      const instId = school.id || `INST-${targetSlug}`
      const existing = useSuperAdminStore
        .getState()
        .institutions.find((i) => i.id === instId || i.slug === targetSlug || i.subdomain === targetSlug)
      if (existing) {
        useSuperAdminStore.getState().updateInstitution(existing.id, {
          ...(school.expiresAt !== undefined ? { expiresAt: school.expiresAt || null } : {}),
          ...(school.status ? { status: school.status } : {}),
        })
      }
    }
  }

  if (targetSlug) {
    setSlug(targetSlug)
  }

  const mapped = mapSchoolToInstitutionSettings(school, useClassStore.getState().institution)
  setLocalStorageMode(mapped.storageMode || 'cloud', mapped.serverUrl || '', targetSlug)

  if (mapped.storageMode === 'local_computer' || isLocalComputerMode()) {
    useClassStore.getState().updateInstitution(mapped)
    const brandColor = school.brandColor || '#6366f1'
    const currentTheme = useAppStore.getState().theme
    const isDark =
      currentTheme === 'dark' ||
      (currentTheme === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    applyThemeColors(isDark ? generateDarkColors(brandColor) : generateLightColors(brandColor))
    syncSubscriptionToStores()
    return
  }

  useClassStore.getState().updateInstitution(mapped)

  const brandColor = school.brandColor || '#6366f1'
  const currentTheme = useAppStore.getState().theme
  const isDark =
    currentTheme === 'dark' ||
    (currentTheme === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  applyThemeColors(isDark ? generateDarkColors(brandColor) : generateLightColors(brandColor))

  if (targetSlug) {
    const instId = school.id || `INST-${targetSlug}`
    const existing = useSuperAdminStore
      .getState()
      .institutions.find((i) => i.id === instId || i.slug === targetSlug || i.subdomain === targetSlug)
    if (existing) {
      useSuperAdminStore.getState().updateInstitution(existing.id, {
        name: school.name,
        nameBn: school.nameBn || school.name,
        brandName: school.brandName || school.name,
        brandColor,
        logo: school.logo || '',
        banner: school.banner || '',
        slug: targetSlug,
        subdomain: targetSlug,
        ...(school.expiresAt !== undefined ? { expiresAt: school.expiresAt || null } : {}),
        ...(school.status ? { status: school.status } : {}),
      })
    }
  }
}

function resolveRouteInstitutionSlug(): string | undefined {
  if (typeof window !== 'undefined' && window.location?.pathname) {
    const match = window.location.pathname.match(/^\/i\/([^/]+)/)
    if (match?.[1] && match[1] !== 'super-admin') {
      return match[1]
    }
  }
  return undefined
}

export function doesLoginUserMatchSlug(
  user: {
    role?: string | null
    schoolId?: string | null
    subdomain?: string | null
    schoolDomain?: string | null
    school?: { id?: string | null; domain?: string | null } | null
  },
  activeSlug?: string,
  matchedInstId?: string
): boolean {
  const cleanSlug = activeSlug?.trim().toLowerCase()
  if (!cleanSlug) return true
  if (user.role === 'super_admin') return false

  const userDomain = (user.schoolDomain || user.subdomain || user.school?.domain || '').trim().toLowerCase()
  const userSchoolId = (user.school?.id || user.schoolId || '').trim().toLowerCase()
  if (userDomain) return userDomain === cleanSlug
  if (userSchoolId) {
    return userSchoolId === cleanSlug || (!!matchedInstId && userSchoolId === matchedInstId.trim().toLowerCase())
  }
  return false
}

function hydrateLocalAccountStores(activeSlug?: string): void {
  if (activeSlug) {
    setSlug(activeSlug)
  }

  if (typeof localStorage === 'undefined') return

  const instMatch = activeSlug
    ? useSuperAdminStore
        .getState()
        .institutions.find((i) => i.slug === activeSlug || i.subdomain === activeSlug || i.id === activeSlug)
    : undefined

  // Fallback recovery if userAccounts or teachers were saved under schoolId, slug, or base key
  if (useUserAccountStore.getState().accounts.length === 0) {
    const accKeys = [
      activeSlug ? `edutech-user-accounts_${activeSlug}` : null,
      instMatch?.id ? `edutech-user-accounts_${instMatch.id}` : null,
      !activeSlug ? 'edutech-user-accounts' : null,
    ].filter(Boolean) as string[]
    for (const k of accKeys) {
      try {
        const raw = localStorage.getItem(k)
        if (!raw) continue
        const parsed = JSON.parse(raw)
        const st = parsed?.state || parsed
        if (Array.isArray(st?.accounts) && st.accounts.length > 0) {
          useUserAccountStore.setState({
            accounts: st.accounts,
            ...(typeof st.defaultEmployeePassword === 'string' && st.defaultEmployeePassword
              ? { defaultEmployeePassword: st.defaultEmployeePassword }
              : {}),
          })
          break
        }
      } catch { /* ignore */ }
    }
  }

  if (useTeacherStore.getState().teachers.length === 0) {
    const teacherKeys = [
      activeSlug ? `edutech-teachers_${activeSlug}` : null,
      instMatch?.id ? `edutech-teachers_${instMatch.id}` : null,
      !activeSlug ? 'edutech-teachers' : null,
    ].filter(Boolean) as string[]
    for (const k of teacherKeys) {
      try {
        const raw = localStorage.getItem(k)
        if (!raw) continue
        const parsed = JSON.parse(raw)
        const st = parsed?.state || parsed
        if (Array.isArray(st?.teachers) && st.teachers.length > 0) {
          useTeacherStore.setState({
            teachers: st.teachers,
            ...(Array.isArray(st.departments) ? { departments: st.departments } : {}),
            ...(Array.isArray(st.subjects) ? { subjects: st.subjects } : {}),
            ...(Array.isArray(st.designations) ? { designations: st.designations } : {}),
          })
          break
        }
      } catch { /* ignore */ }
    }
  }

  const teacherState = useTeacherStore.getState()
  const inst = useClassStore.getState().institution
  if (teacherState.teachers.length > 0) {
    useUserAccountStore.getState().syncFromTeachers(
      teacherState.teachers,
      {
        id: activeSlug || instMatch?.id || inst?.eiin || 'default',
        name: instMatch?.name || inst?.name || 'Institution',
        slug: activeSlug,
      },
      teacherState.departments
    )
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isLockedOut, setIsLockedOut] = useState(isCurrentlyLockedOut)
  const [lockoutRemaining, setLockoutRemaining] = useState(getLockoutRemaining)
  const [sessionSource, setSessionSource] = useState<SessionSource>(null)
  const [restoreFailed, setRestoreFailed] = useState(false)
  const loginTimestampRef = useRef<number | null>(null)

  // Lockout countdown timer
  useEffect(() => {
    if (!isLockedOut) return

    const interval = setInterval(() => {
      const remaining = getLockoutRemaining()
      if (remaining <= 0) {
        setIsLockedOut(false)
        setLockoutRemaining(0)
        clearInterval(interval)
      } else {
        setLockoutRemaining(remaining)
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [isLockedOut])

  const logout = useCallback(() => {
    // Flush any queued account bookmark & theme changes to Provider Cloud BEFORE revoking session
    void Promise.allSettled([flushPendingBookmarkSync(), flushPendingThemeSync()])
      .finally(() => {
        authApi.logout().catch(() => { /* already gone */ })
      })
    setUser(null)
    loginTimestampRef.current = null
    setSessionSource(null)
    setRestoreFailed(false)
    nsRemove('user')
    nsRemove('institutionId')
    nsRemove('institutionSubdomain')
    clearAllIdentityKeys()
    clearOfflineSession()
    clearActiveStorageModeKeys()
    clearThemeColors()
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('edutech_viewing_id')
      sessionStorage.removeItem('edutech_user_role')
    }
    clearUserId()
    clearSlug() // resets all institution stores via storage.ts listeners
    useInstitutionPaymentStore.setState({ payments: [], serverSynced: false, error: null })
    useSmsStore.setState({ institutionBalances: {}, dispatchLogs: [], purchases: [] })
    try {
      localStorage.removeItem('edutech_institution_payments')
      localStorage.removeItem('edutech_sms_store')
    } catch { /* ignore */ }
  }, [])

  /**
   * Phase 7 & Offline-First:
   * - Attempts to restore from server session (/api/auth/me) when online.
   * - When offline or if network/server is unreachable, restores seamlessly
   *   from the validated offline session snapshot saved during online login.
   * - A 401 explicitly clears offline snapshot and logs out.
   */
  const runRestore = useCallback(async () => {
    setLoading(true)
    setRestoreFailed(false)

    // Immediate offline check
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine
    if (isOffline) {
      const offline = getOfflineSession()
      if (offline && isOfflineSessionValid(offline)) {
        resolveOfflineSessionContext(offline)
        setUser(offline.user)
        setSessionSource('offline_cache')
        loginTimestampRef.current = offline.savedAt
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem('edutech_user_role', offline.user.role)
        }
        setRestoreFailed(false)
        setLoading(false)
        return
      }
    }

    try {
      const res = await authApi.me()
      const userObj = serverUserToUser(res.user)
      await resolveSessionSchoolContext(res.user, userObj)
      void reconcileAccountTheme(res.user.theme, res.user.themeUpdatedAt)
      setUser(userObj)
      setSessionSource('server')
      loginTimestampRef.current = Date.now()
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('edutech_user_role', res.user.role)
      }
      saveOfflineSession({
        user: userObj,
        savedAt: Date.now(),
        slug: resolveUserSlug(userObj),
        role: userObj.role,
      })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        const offline = getOfflineSession()
        if (offline && offline.accountSource === 'local_account' && isOfflineSessionValid(offline)) {
          const acc = useUserAccountStore
            .getState()
            .findAccount(offline.user.staffId || offline.user.studentId || offline.user.email)
          if (!acc || acc.status !== 'locked') {
            resolveOfflineSessionContext(offline)
            setUser(offline.user)
            setSessionSource('offline_cache')
            loginTimestampRef.current = offline.savedAt
            if (typeof sessionStorage !== 'undefined') {
              sessionStorage.setItem('edutech_user_role', offline.user.role)
            }
            setRestoreFailed(false)
            return
          }
        }
        clearOfflineSession()
        if (typeof window !== 'undefined') {
          setUser(null)
          setSessionSource(null)
          setRestoreFailed(false)
        }
      } else {
        // Network failure, fetch failed, or server unreachable
        const offline = getOfflineSession()
        if (offline && isOfflineSessionValid(offline)) {
          resolveOfflineSessionContext(offline)
          setUser(offline.user)
          setSessionSource('offline_cache')
          loginTimestampRef.current = offline.savedAt
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem('edutech_user_role', offline.user.role)
          }
          setRestoreFailed(false)
        } else {
          if (typeof window !== 'undefined') {
            setUser(null)
            setSessionSource(null)
            setRestoreFailed(true)
          }
        }
      }
    } finally {
      if (typeof window !== 'undefined') {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    void runRestore()
  }, [runRestore])

  const retryRestore = useCallback(() => {
    void runRestore()
  }, [runRestore])

  // Server sessions: validate periodically when online
  useEffect(() => {
    if (sessionSource !== 'server') return

    const id = setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      if (typeof document !== 'undefined' && document.hidden) return
      authApi
        .me()
        .then((res) => {
          const userObj = serverUserToUser(res.user)
          setUser(userObj)
          saveOfflineSession({
            user: userObj,
            savedAt: Date.now(),
            slug: resolveUserSlug(userObj),
            role: userObj.role,
          })
          if (res.user.role !== 'super_admin' && res.user.school) {
            syncUserSchool(res.user.school, res.user)
          }
          void reconcileAccountTheme(res.user.theme, res.user.themeUpdatedAt)
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            clearOfflineSession()
            logout()
          }
        })
    }, SESSION_CHECK_INTERVAL)

    return () => clearInterval(id)
  }, [sessionSource, logout])

  // Background re-verification when device reconnects online
  useEffect(() => {
    const handleOnline = () => {
      if (getOfflineSession()?.accountSource === 'local_account') return
      authApi
        .me()
        .then((res) => {
          const userObj = serverUserToUser(res.user)
          setUser(userObj)
          setSessionSource('server')
          saveOfflineSession({
            user: userObj,
            savedAt: Date.now(),
            slug: resolveUserSlug(userObj),
            role: userObj.role,
          })
          if (res.user.role !== 'super_admin' && res.user.school) {
            syncUserSchool(res.user.school, res.user)
          }
          void reconcileAccountTheme(res.user.theme, res.user.themeUpdatedAt)
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            clearOfflineSession()
            logout()
          }
        })
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline)
      return () => window.removeEventListener('online', handleOnline)
    }
  }, [logout])

  // Keep signed-in account theme synchronized when switching back from another device (e.g. mobile -> desktop)
  useEffect(() => {
    if (sessionSource !== 'server' || typeof window === 'undefined') return
    let lastCheckedAt = 0
    const syncOnFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - lastCheckedAt < 5000) return
      lastCheckedAt = now
      void refreshAccountThemeFromServer()
    }
    window.addEventListener('focus', syncOnFocus)
    document.addEventListener('visibilitychange', syncOnFocus)
    return () => {
      window.removeEventListener('focus', syncOnFocus)
      document.removeEventListener('visibilitychange', syncOnFocus)
    }
  }, [sessionSource])

  const setLockoutState = useCallback((locked: boolean, remaining: number) => {
    setIsLockedOut(locked)
    setLockoutRemaining(remaining)
  }, [])

  const login = useCallback(async (email: string, password: string, securityPin?: string, verificationToken?: string, institutionSlug?: string) => {
    setError(null)
    const activeSlug = institutionSlug?.trim() || resolveRouteInstitutionSlug()
    const instMatchForSlug = activeSlug
      ? useSuperAdminStore
          .getState()
          .institutions.find((i) => i.slug === activeSlug || i.subdomain === activeSlug || i.id === activeSlug)
      : undefined

    if (isCurrentlyLockedOut()) {
      const rem = getLockoutRemaining()
      setIsLockedOut(true)
      setLockoutRemaining(rem)
      const lockMsg = `Too many failed attempts. Try again in ${Math.ceil(rem / 60000)} minutes.`
      setError(lockMsg)
      throw new Error(lockMsg)
    }

    try {
      const res = await authApi.login(email, password, securityPin, verificationToken, activeSlug)

      if (res.requiresVerification) {
        if (activeSlug) {
          throw new ApiError('Invalid credentials', 401)
        }
        return {
          requiresVerification: true,
          verificationToken: res.verificationToken,
          verificationCode: res.verificationCode || res.code,
          emailSent: res.emailSent,
          emailError: res.emailError,
        }
      }

      if (!res.user) {
        throw new Error('Authentication response did not contain user data')
      }

      if (activeSlug && !doesLoginUserMatchSlug(res.user, activeSlug, instMatchForSlug?.id)) {
        void authApi.logout().catch(() => {})
        throw new ApiError('Invalid credentials', 401)
      }

      const userObj = serverUserToUser(res.user)
      await resolveSessionSchoolContext(res.user, userObj)
      void reconcileAccountTheme(res.user.theme, res.user.themeUpdatedAt)
      setUser(userObj)
      setSessionSource('server')
      loginTimestampRef.current = Date.now()
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('edutech_user_role', res.user.role)
      }
      clearLoginAttempts()
      saveOfflineSession({
        user: userObj,
        savedAt: Date.now(),
        slug: resolveUserSlug(userObj),
        role: userObj.role,
      })
      return userObj
    } catch (err) {
      // Local/offline credential fallback strictly scoped to activeSlug when on an institution login page
      if (activeSlug) {
        hydrateLocalAccountStores(activeSlug)
      }
      const inst = useClassStore.getState().institution
      const allowedSchoolIds = activeSlug
        ? ([activeSlug, instMatchForSlug?.id].filter(Boolean) as string[])
        : undefined

      const matchedAccount = allowedSchoolIds
        ? useUserAccountStore.getState().findAccount(email, allowedSchoolIds)
        : (!activeSlug ? useUserAccountStore.getState().findAccount(email) : undefined)
      if (matchedAccount && matchedAccount.password === password) {
        if (matchedAccount.status === 'locked') {
          const lockMsg = 'This account has been locked. Please contact your institution.'
          setError(lockMsg)
          throw new Error(lockMsg)
        }
        const resolvedSlug = activeSlug || matchedAccount.schoolId || 'default'
        useUserAccountStore.getState().recordAccountLogin(matchedAccount.id)
        const isBnLang = useAppStore.getState().language === 'bn'
        const matchedTeacher = useTeacherStore.getState().teachers.find(
          (t) =>
            (matchedAccount.staffId && t.id === matchedAccount.staffId) ||
            (matchedAccount.studentId && t.id === matchedAccount.studentId) ||
            t.id === matchedAccount.username ||
            (matchedAccount.email && t.email && t.email.toLowerCase() === matchedAccount.email.toLowerCase())
        )
        const resolvedPhoto = matchedTeacher?.photo || null
        const resolvedName =
          matchedAccount.role === 'parent'
            ? matchedAccount.guardianName || 'Guardian'
            : matchedTeacher
              ? isBnLang
                ? matchedTeacher.nameBn || matchedTeacher.nameEn
                : matchedTeacher.nameEn || matchedTeacher.nameBn
              : isBnLang
                ? matchedAccount.studentNameBn || matchedAccount.studentNameEn
                : matchedAccount.studentNameEn || matchedAccount.studentNameBn
        const userObj: User = {
          id: matchedAccount.id,
          email: matchedAccount.email || `${matchedAccount.username}@portal.local`,
          name: resolvedName,
          role: matchedAccount.role,
          schoolId: matchedAccount.schoolId,
          schoolName: matchedAccount.schoolName || inst?.name || null,
          avatar: resolvedPhoto,
          subdomain: resolvedSlug,
          schoolDomain: resolvedSlug,
          staffId: matchedAccount.staffId || (matchedAccount.role === 'teacher' ? matchedAccount.studentId : undefined),
          photo: resolvedPhoto,
          studentId: matchedAccount.studentId,
        }
        setUser(userObj)
        setSessionSource('offline_cache')
        loginTimestampRef.current = Date.now()
        setUserId(userObj.email)
        if (resolvedSlug) {
          setSlug(resolvedSlug)
        }
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem('edutech_user_role', userObj.role)
        }
        clearLoginAttempts()
        setIsLockedOut(false)
        setLockoutRemaining(0)
        saveOfflineSession({
          user: userObj,
          savedAt: Date.now(),
          slug: resolvedSlug,
          role: userObj.role,
          accountSource: 'local_account',
        })
        return userObj
      }

      const msg = applyError(err, 'Invalid credentials', setLockoutState)
      setError(msg)
      throw err
    }
  }, [setLockoutState])

  const register = useCallback(async (email: string, password: string, name: string, role?: string) => {
    setError(null)
    try {
      const res = await authApi.register(email, password, name, role)
      const userObj = serverUserToUser(res.user)
      setUser(userObj)
      setSessionSource('server')
      loginTimestampRef.current = Date.now()
      clearLoginAttempts()
      saveOfflineSession({
        user: userObj,
        savedAt: Date.now(),
        slug: resolveUserSlug(userObj),
        role: userObj.role,
      })
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Registration failed'
      setError(msg)
      throw err
    }
  }, [])

  const clearError = useCallback(() => setError(null), [])

  const updateCurrentUser = useCallback((partial: Partial<User>) => {
    setUser((prev) => {
      if (!prev) return null
      const updated = { ...prev, ...partial }
      saveOfflineSession({
        user: updated,
        savedAt: Date.now(),
        slug: resolveUserSlug(updated),
        role: updated.role,
      })
      if (partial.email) {
        setUserId(partial.email)
      }
      return updated
    })
  }, [])

  const ctxValue = useMemo(() => ({
    user, loading, restoreFailed, sessionSource, retryRestore, updateCurrentUser, login, register, logout, error, clearError, isLockedOut, lockoutRemaining
  }), [user, loading, restoreFailed, sessionSource, retryRestore, updateCurrentUser, login, register, logout, error, clearError, isLockedOut, lockoutRemaining])

  return (
    <AuthContext.Provider value={ctxValue}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
