import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Theme, Language } from '@/types'
import {
  createNamespacedStorage,
  registerStoreReset,
  registerStoreLoad,
  withoutPersistWrites,
  getStorageKey,
  getSlug,
} from '@/lib/storage'
import {
  parseLicenseKey,
  licenseStatus,
  isEnforcementReadOnly,
  type LicenseStatus,
  GRACE_PERIOD_MS,
} from '@/lib/license'
import { registerWriteGuard } from '@/lib/writeGuard'
import { markExplicitUserDelete } from '@/lib/vault/bridge'
import {
  notifyBookmarksChanged,
  notifyBookmarkContextReset,
  notifyBookmarkContextLoaded,
} from '@/lib/bookmarkBridge'
import { notifyThemeChanged } from '@/lib/themeBridge'
import { normalizeBookmarkPath } from '@/lib/navCatalog'
import {
  savePermanentTelegramConfig,
  savePermanentStorageMode,
  applyPermanentConfigToStores,
  getPermanentBookmarksSync,
} from '@/lib/permanentConfig'

interface PageVisit {
  path: string
  label: string
  icon: string
  count: number
}

interface SidebarItem {
  key: string
  page: string
}

interface SettingsState {
  timezone: string
  density: 'compact' | 'default' | 'comfortable'
  keyboardShortcuts: boolean
  customShortcuts: Record<string, string[]>
  defaultHomePage: string
  backupEmail: string
  loginAlerts: {
    login: boolean
    failedAttempts: boolean
    passwordChange: boolean
    newDevice: boolean
  }
  loginMethod: 'password' | 'passkey' | '2fa'
  twoFactorEnabled: boolean
  notificationPreferences: {
    email: boolean
    sms: boolean
    push: boolean
    security: boolean
  }
  telegramBackup?: {
    botToken: string
    chatId: string
    autoBackup: boolean
    lastBackupAt?: string
    lastBackupStatus?: string
  }
  storageSettings?: {
    mode: 'cloud' | 'local_computer' | 'local_server'
    serverUrl?: string
    folderName?: string
  }
  licenseKey: string
  licenseStatus: LicenseStatus
  licenseExpiresAt?: string
  graceEndsAt?: string
  lastHeartbeatAt?: string
  heartbeatStatus?: string
  readOnly: boolean
}

interface AppState {
  theme: Theme
  themeUpdatedAt: number
  language: Language
  sidebarOpen: boolean
  sidebarCollapsed: boolean
  sidebarPosition: 'left' | 'right'
  commandPaletteOpen: boolean
  pageVisits: PageVisit[]
  bookmarks: string[]
  bookmarksUpdatedAt: number
  sidebarOrder: SidebarItem[]
  teacherCardsOrder: string[]
  studentCardsOrder: string[]
  feeCardsOrder: string[]
  quickAccessCardsOrder: string[]
  settings: SettingsState
  setTheme: (theme: Theme, options?: { updatedAt?: number; skipServerSync?: boolean }) => void
  setLanguage: (language: Language) => void
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleSidebarPosition: () => void
  setCommandPaletteOpen: (open: boolean) => void
  trackVisit: (path: string, label: string, icon: string) => void
  toggleBookmark: (path: string) => void
  removeBookmark: (path: string) => void
  reorderBookmarks: (fromIndex: number, toIndex: number) => void
  setBookmarks: (
    bookmarks: string[],
    updatedAt?: number,
    options?: { skipServerSync?: boolean; skipLocalSync?: boolean }
  ) => void
  clearBookmarks: () => void
  setSidebarOrder: (order: SidebarItem[]) => void
  setTeacherCardsOrder: (order: string[]) => void
  setStudentCardsOrder: (order: string[]) => void
  setFeeCardsOrder: (order: string[]) => void
  setQuickAccessCardsOrder: (order: string[]) => void
  updateSettings: (partial: Partial<SettingsState>) => void
  setTwoFactorEnabled: (enabled: boolean) => void
  /** Activate a signed license key and recompute enforcement status. */
  setLicenseKey: (key: string) => void
  /** Re-validate the current license key (signature + expiry + grace). */
  validateLicense: () => void
  /** Called by the license heartbeat when a server is reachable. */
  setLicenseHeartbeat: (status: string, payload?: { expiresAt?: string; graceEndsAt?: string }) => void
}

const DEFAULT_SETTINGS: SettingsState = {
  timezone: 'UTC+06:00',
  density: 'default',
  keyboardShortcuts: true,
  customShortcuts: {},
  defaultHomePage: 'dashboard',
  backupEmail: '',
  loginAlerts: {
    login: true,
    failedAttempts: true,
    passwordChange: true,
    newDevice: true,
  },
  loginMethod: 'password',
  twoFactorEnabled: false,
  notificationPreferences: {
    email: true,
    sms: false,
    push: true,
    security: true,
  },
  telegramBackup: {
    botToken: '',
    chatId: '',
    autoBackup: false,
  },
  storageSettings: {
    mode: 'cloud',
    serverUrl: '',
    folderName: '',
  },
  licenseKey: '',
  licenseStatus: 'unlicensed',
  readOnly: false,
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: 'dark',
      themeUpdatedAt: 0,
      language: 'en',
      sidebarOpen: false,
      sidebarCollapsed: false,
      sidebarPosition: 'left',
      commandPaletteOpen: false,
      pageVisits: [],
      bookmarks: [],
      bookmarksUpdatedAt: 0,
      sidebarOrder: [],
      teacherCardsOrder: [],
      studentCardsOrder: [],
      feeCardsOrder: [],
      quickAccessCardsOrder: [],
      settings: { ...DEFAULT_SETTINGS },

      setTheme: (theme, options) => {
        const ts = options?.updatedAt ?? Date.now()
        set({ theme, themeUpdatedAt: ts })
        applyDocumentTheme(theme)
        notifyThemeChanged(theme, ts, { skipServer: options?.skipServerSync })
      },

      setLanguage: (language) => set({ language }),

      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

      toggleSidebarPosition: () => set((state) => ({ sidebarPosition: state.sidebarPosition === 'left' ? 'right' : 'left' })),

      setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

      trackVisit: (path, label, icon) =>
        set((state) => {
          const existing = state.pageVisits.find((v) => v.path === path)
          if (existing) {
            return {
              pageVisits: state.pageVisits.map((v) =>
                v.path === path ? { ...v, count: v.count + 1, label, icon } : v
              ),
            }
          }
          return { pageVisits: [...state.pageVisits, { path, label, icon, count: 1 }] }
        }),

      toggleBookmark: (path) => {
        const clean = normalizeBookmarkPath(path)
        if (!clean) return
        const now = Date.now()
        let nextBookmarks: string[] = []
        set((state) => {
          const exists = state.bookmarks.includes(clean)
          if (exists) {
            markExplicitUserDelete()
            nextBookmarks = state.bookmarks.filter((p) => p !== clean)
          } else {
            nextBookmarks = [...state.bookmarks, clean]
          }
          return { bookmarks: nextBookmarks, bookmarksUpdatedAt: now }
        })
        notifyBookmarksChanged(nextBookmarks, now)
      },

      removeBookmark: (path) => {
        const clean = normalizeBookmarkPath(path)
        const now = Date.now()
        markExplicitUserDelete()
        let nextBookmarks: string[] = []
        set((state) => {
          nextBookmarks = state.bookmarks.filter((p) => p !== clean && p !== path)
          return {
            bookmarks: nextBookmarks,
            bookmarksUpdatedAt: now,
            pageVisits: state.pageVisits.filter((v) => v.path !== clean && v.path !== path),
          }
        })
        notifyBookmarksChanged(nextBookmarks, now)
      },

      reorderBookmarks: (fromIndex: number, toIndex: number) => {
        const now = Date.now()
        let nextBookmarks: string[] = []
        set((state) => {
          const newBookmarks = [...state.bookmarks]
          if (
            fromIndex < 0 ||
            fromIndex >= newBookmarks.length ||
            toIndex < 0 ||
            toIndex >= newBookmarks.length
          ) {
            nextBookmarks = state.bookmarks
            return state
          }
          const [removed] = newBookmarks.splice(fromIndex, 1)
          newBookmarks.splice(toIndex, 0, removed)
          nextBookmarks = newBookmarks
          return { bookmarks: nextBookmarks, bookmarksUpdatedAt: now }
        })
        notifyBookmarksChanged(nextBookmarks, now)
      },

      setBookmarks: (bookmarks, updatedAt, options) => {
        const ts = updatedAt ?? Date.now()
        const normalized = Array.from(
          new Set(bookmarks.map((p) => normalizeBookmarkPath(p)).filter(Boolean))
        )
        set({ bookmarks: normalized, bookmarksUpdatedAt: ts })
        if (!options?.skipLocalSync) {
          notifyBookmarksChanged(normalized, ts, { skipServer: options?.skipServerSync })
        }
      },

      clearBookmarks: () => {
        const now = Date.now()
        markExplicitUserDelete()
        set({ bookmarks: [], bookmarksUpdatedAt: now })
        notifyBookmarksChanged([], now)
      },

      setSidebarOrder: (order) => set({ sidebarOrder: order }),

      setTeacherCardsOrder: (order) => set({ teacherCardsOrder: order }),

      setStudentCardsOrder: (order) => set({ studentCardsOrder: order }),

      setFeeCardsOrder: (order) => set({ feeCardsOrder: order }),

      setQuickAccessCardsOrder: (order) => set({ quickAccessCardsOrder: order }),

      updateSettings: (partial) => {
        if (partial.telegramBackup) {
          void savePermanentTelegramConfig(partial.telegramBackup)
        }
        if (partial.storageSettings?.mode) {
          void savePermanentStorageMode(
            partial.storageSettings.mode,
            partial.storageSettings.serverUrl,
            partial.storageSettings.folderName
          )
        }
        set((state) => ({ settings: { ...state.settings, ...partial } }))
      },

      setTwoFactorEnabled: (enabled) =>
        set((state) => ({ settings: { ...state.settings, twoFactorEnabled: enabled } })),

      /** Activate a signed license key and recompute enforcement status. */
      setLicenseKey: (key: string) => {
        set((state) => ({
          settings: { ...state.settings, licenseKey: key, readOnly: false },
        }))
        void validateLicenseState(key)
      },

      /** Re-validate the current license key (signature + expiry + grace). */
      validateLicense: () => void validateLicenseState(useAppStore.getState().settings.licenseKey),

      /** Called by the license heartbeat when a server is reachable. */
      setLicenseHeartbeat: (status: string, payload?: { expiresAt?: string; graceEndsAt?: string }) =>
        set((state) => {
          const s = state.settings
          const next: LicenseStatus =
            status === 'valid' || status === 'grace' || status === 'expired'
              ? status
              : s.licenseStatus
          return {
            settings: {
              ...s,
              licenseStatus: next,
              lastHeartbeatAt: new Date().toISOString(),
              heartbeatStatus: status,
              ...(payload?.expiresAt ? { licenseExpiresAt: payload.expiresAt } : {}),
              ...(payload?.graceEndsAt ? { graceEndsAt: payload.graceEndsAt } : {}),
              readOnly: isEnforcementReadOnly(next),
            },
          }
        }),
    }),
    {
      name: 'edutech-settings',
      storage: createNamespacedStorage('edutech-settings', 'edutech-settings', { perUser: true }),
      version: 1,
      onRehydrateStorage: () => (state) => {
        if (state?.theme && hasActiveUserSession()) applyDocumentTheme(state.theme)
      },
      partialize: (state) => ({
        theme: state.theme,
        themeUpdatedAt: state.themeUpdatedAt,
        language: state.language,
        sidebarCollapsed: state.sidebarCollapsed,
        sidebarPosition: state.sidebarPosition,
        pageVisits: state.pageVisits,
        bookmarks: state.bookmarks,
        bookmarksUpdatedAt: state.bookmarksUpdatedAt,
        sidebarOrder: state.sidebarOrder,
        teacherCardsOrder: state.teacherCardsOrder,
        studentCardsOrder: state.studentCardsOrder,
        feeCardsOrder: state.feeCardsOrder,
        quickAccessCardsOrder: state.quickAccessCardsOrder,
        settings: state.settings,
      }),
    }
  )
)

/**
 * Validate the active license key and persist enforcement status.
 * Runs on activation and on every app start so an expired license enforces
 * read-only even without a server heartbeat.
 */
function validateLicenseState(key: string): void {
  const { settings } = useAppStore.getState()
  if (!key || !key.trim()) {
    useAppStore.setState({
      settings: {
        ...settings,
        licenseStatus: 'unlicensed',
        licenseExpiresAt: undefined,
        graceEndsAt: undefined,
        readOnly: false,
      },
    })
    return
  }
  const { signatureValid, payload } = parseLicenseKey(key)
  if (!signatureValid || !payload) {
    useAppStore.setState({
      settings: {
        ...settings,
        licenseStatus: 'expired',
        readOnly: true,
      },
    })
    return
  }
  const status = licenseStatus(payload)
  useAppStore.setState({
    settings: {
      ...settings,
      licenseStatus: status,
      licenseExpiresAt: new Date(payload.expiresAt).toISOString(),
      graceEndsAt: new Date(payload.expiresAt + GRACE_PERIOD_MS).toISOString(),
      readOnly: isEnforcementReadOnly(status),
    },
  })
}

function hasActiveUserSession(): boolean {
  try {
    return Boolean(
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('edutech_user_id')) ||
        (typeof localStorage !== 'undefined' &&
          (localStorage.getItem('edutech_user_id') || localStorage.getItem('edutech_offline_session')))
    )
  } catch {
    return false
  }
}

export function applyDocumentTheme(theme: Theme): void {
  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light')
  document.documentElement.classList.toggle('dark', isDark)
}

const RESET_APP_DEFAULTS = {
  theme: 'dark' as Theme,
  themeUpdatedAt: 0,
  pageVisits: [] as PageVisit[],
  bookmarks: [] as string[],
  bookmarksUpdatedAt: 0,
  sidebarOrder: [] as SidebarItem[],
  teacherCardsOrder: [] as string[],
  studentCardsOrder: [] as string[],
  feeCardsOrder: [] as string[],
  quickAccessCardsOrder: [] as string[],
}

registerStoreReset(() => {
  useAppStore.setState({
    ...RESET_APP_DEFAULTS,
    sidebarOpen: false,
    settings: { ...DEFAULT_SETTINGS },
  })
  applyPermanentConfigToStores()
  notifyBookmarkContextReset()
})

registerStoreLoad(() => {
  const key = getStorageKey('edutech-settings', { perUser: true })
  try {
    let raw = localStorage.getItem(key)
    // Migration: try old key without userId if new key has no data (strip bookmarks so accounts stay isolated)
    if (!raw) {
      const slug = getSlug()
      if (slug) {
        const oldKey = `edutech-settings_${slug}`
        const legacyRaw = localStorage.getItem(oldKey)
        if (legacyRaw) {
          try {
            const legacyParsed = JSON.parse(legacyRaw)
            if (legacyParsed?.state) {
              delete legacyParsed.state.bookmarks
              delete legacyParsed.state.bookmarksUpdatedAt
            }
            raw = JSON.stringify(legacyParsed)
            localStorage.setItem(key, raw)
            localStorage.removeItem(oldKey)
          } catch {
            raw = null
          }
        }
      }
    }

    const parsed = raw ? JSON.parse(raw) : null
    const loadedState = parsed?.state
      ? {
          ...RESET_APP_DEFAULTS,
          settings: { ...DEFAULT_SETTINGS },
          ...parsed.state,
        }
      : {
          ...RESET_APP_DEFAULTS,
          settings: { ...DEFAULT_SETTINGS },
        }

    // Hydrate without triggering Zustand persist writes back over storage on load.
    withoutPersistWrites(() => {
      useAppStore.setState(loadedState)
    })

    // Reconcile account-scoped Local PC bookmark layers (localStorage mirror + IndexedDB)
    const bmKey = getStorageKey('edutech-bookmarks')
    const slug = getSlug()
    if (slug && bmKey !== 'edutech-bookmarks' && bmKey !== `edutech-bookmarks_${slug}`) {
      const uid = bmKey.slice(`edutech-bookmarks_${slug}_`.length)
      if (uid && uid !== 'default') {
        const curState = useAppStore.getState()
        let bestBookmarks = curState.bookmarks || []
        let bestTs = curState.bookmarksUpdatedAt || 0

        const mirrorRaw = localStorage.getItem(bmKey)
        if (mirrorRaw) {
          try {
            const mParsed = JSON.parse(mirrorRaw)
            const mState = mParsed?.state ?? mParsed
            const mTs = typeof mState?.updatedAt === 'number' ? mState.updatedAt : 0
            if (
              Array.isArray(mState?.bookmarks) &&
              (mTs > bestTs || (bestTs === 0 && bestBookmarks.length === 0 && mState.bookmarks.length > 0))
            ) {
              bestBookmarks = mState.bookmarks
              bestTs = mTs
            }
          } catch { /* ignore */ }
        }

        const perm = getPermanentBookmarksSync(`${slug}_${uid}`)
        if (
          perm &&
          Array.isArray(perm.bookmarks) &&
          (perm.updatedAt > bestTs || (bestTs === 0 && bestBookmarks.length === 0 && perm.bookmarks.length > 0))
        ) {
          bestBookmarks = perm.bookmarks
          bestTs = perm.updatedAt
        }

        if (bestTs !== (curState.bookmarksUpdatedAt || 0) || bestBookmarks !== curState.bookmarks) {
          useAppStore.setState({ bookmarks: bestBookmarks, bookmarksUpdatedAt: bestTs })
        }
      }
    }

    applyPermanentConfigToStores()
  } catch { /* ignore */ }
  if (hasActiveUserSession()) {
    applyDocumentTheme(useAppStore.getState().theme)
  }
  notifyBookmarkContextLoaded()
})

// Block localStorage writes once the license expires past its grace period.
registerWriteGuard(() => !useAppStore.getState().settings.readOnly)

// Re-validate any persisted license on startup so read-only enforcement works
// even for institutions that never reach a heartbeat server.
const initialLicenseKey = useAppStore.getState().settings.licenseKey
if (initialLicenseKey) validateLicenseState(initialLicenseKey)
