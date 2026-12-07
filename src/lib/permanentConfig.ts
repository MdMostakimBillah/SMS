import { useAppStore } from '@/store/appStore'
import { useClassStore } from '@/store/classStore'
import { readTextFile, writeTextFile, type VfsDirectoryHandle, hasSavedVaultHandle } from './vault/fsAccess'

export interface PermanentTelegramConfig {
  botToken: string
  chatId: string
  autoBackup: boolean
  lastBackupAt?: string
  lastBackupStatus?: string
}

export interface PermanentBookmarksRecord {
  bookmarks: string[]
  updatedAt: number
}

export interface ScopedStorageConfig {
  storageMode?: 'cloud' | 'local_computer' | 'local_server'
  serverUrl?: string
  folderName?: string
  telegramBackup?: PermanentTelegramConfig
  updatedAt?: number
}

export interface PermanentConfig {
  storageMode?: 'cloud' | 'local_computer' | 'local_server'
  serverUrl?: string
  folderName?: string
  telegramBackup?: PermanentTelegramConfig
  institutionSlug?: string
  storageByInstitution?: Record<string, ScopedStorageConfig>
  bookmarksByContext?: Record<string, PermanentBookmarksRecord>
  updatedAt?: number
}

function resolvePermanentSlug(explicitSlug?: string | null): string | null {
  if (explicitSlug && explicitSlug.trim()) return explicitSlug.trim()
  try {
    const s = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_inst_slug') : null
    if (s && s.trim()) return s.trim()
    const l = typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_inst_slug') : null
    if (l && l.trim()) return l.trim()
  } catch {
    /* ignore */
  }
  return null
}

const DB_NAME = 'edutech-permanent-config'
const STORE_NAME = 'config'
const CONFIG_KEY = 'permanent_settings'
const BACKUP_STORAGE_KEY = 'edutech_perm_vault_config'

// Synchronous in-memory cache to immediately fulfill synchronous checks (e.g. getActiveStorageMode)
let memConfig: PermanentConfig | null = null

export function getPermanentConfigSync(): PermanentConfig | null {
  if (memConfig) return memConfig
  // Fallback to localStorage mirrored key if present
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(BACKUP_STORAGE_KEY)
      if (raw) {
        memConfig = JSON.parse(raw) as PermanentConfig
        return memConfig
      }
    }
  } catch {
    /* ignore */
  }
  return null
}

export function getPermanentStorageEntrySync(explicitSlug?: string | null): ScopedStorageConfig | null {
  const cfg = getPermanentConfigSync()
  if (!cfg) return null
  const slug = resolvePermanentSlug(explicitSlug)
  if (slug) {
    const scoped = cfg.storageByInstitution?.[slug]
    if (scoped) return scoped
    // Legacy single-institution entry only applies if no other institution owns it
    if (!cfg.institutionSlug || cfg.institutionSlug === slug) {
      return {
        ...(cfg.storageMode ? { storageMode: cfg.storageMode } : {}),
        ...(cfg.serverUrl ? { serverUrl: cfg.serverUrl } : {}),
        ...(cfg.folderName ? { folderName: cfg.folderName } : {}),
        ...(cfg.telegramBackup ? { telegramBackup: cfg.telegramBackup } : {}),
      }
    }
    return null
  }
  // No slug active (e.g. standalone unit tests without institution context)
  return {
    ...(cfg.storageMode ? { storageMode: cfg.storageMode } : {}),
    ...(cfg.serverUrl ? { serverUrl: cfg.serverUrl } : {}),
    ...(cfg.folderName ? { folderName: cfg.folderName } : {}),
    ...(cfg.telegramBackup ? { telegramBackup: cfg.telegramBackup } : {}),
  }
}

export function getPermanentStorageModeSync(explicitSlug?: string | null): 'cloud' | 'local_computer' | 'local_server' | null {
  return getPermanentStorageEntrySync(explicitSlug)?.storageMode ?? null
}

export function getPermanentTelegramSync(explicitSlug?: string | null): PermanentTelegramConfig | null {
  return getPermanentStorageEntrySync(explicitSlug)?.telegramBackup ?? null
}

function openConfigDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB not supported in this environment'))
    }
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function loadPermanentConfig(): Promise<PermanentConfig | null> {
  try {
    const db = await openConfigDb()
    try {
      const result = await new Promise<PermanentConfig | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const store = tx.objectStore(STORE_NAME)
        const req = store.get(CONFIG_KEY)
        req.onsuccess = () => resolve((req.result as PermanentConfig) ?? null)
        req.onerror = () => reject(req.error)
      })

      if (result) {
        memConfig = { ...(memConfig || {}), ...result }
        return memConfig
      }
    } finally {
      db.close()
    }
  } catch {
    /* IndexedDB might not be available or empty; fall back to memory/storage */
  }

  return getPermanentConfigSync()
}

export async function savePermanentConfig(patch: Partial<PermanentConfig>): Promise<void> {
  const current = memConfig || getPermanentConfigSync() || {}
  const merged: PermanentConfig = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
  }

  // Deep-merge telegram backup so botToken/chatId are never accidentally erased by partial updates
  if (patch.telegramBackup) {
    merged.telegramBackup = {
      ...(current.telegramBackup || { botToken: '', chatId: '', autoBackup: false }),
      ...patch.telegramBackup,
    }
  }

  // Deep-merge per-institution storage map so switching accounts never overwrites another institution's mode
  if (patch.storageByInstitution) {
    const prevMap = current.storageByInstitution || {}
    const nextMap: Record<string, ScopedStorageConfig> = { ...prevMap }
    for (const [k, v] of Object.entries(patch.storageByInstitution)) {
      nextMap[k] = {
        ...(prevMap[k] || {}),
        ...v,
        ...(v.telegramBackup
          ? {
              telegramBackup: {
                ...(prevMap[k]?.telegramBackup || { botToken: '', chatId: '', autoBackup: false }),
                ...v.telegramBackup,
              },
            }
          : {}),
      }
    }
    merged.storageByInstitution = nextMap
  }
  // Deep-merge per-institution/user bookmarks map so other contexts stay intact
  if (patch.bookmarksByContext) {
    merged.bookmarksByContext = {
      ...(current.bookmarksByContext || {}),
      ...patch.bookmarksByContext,
    }
  }

  memConfig = merged

  // 1. Mirror into localStorage backup key
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(merged))
    }
  } catch {
    /* ignore */
  }

  // 2. Persist to IndexedDB
  try {
    const db = await openConfigDb()
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        store.put(merged, CONFIG_KEY)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    } finally {
      db.close()
    }
  } catch {
    /* ignore indexedDB errors */
  }
}

export function getPermanentBookmarksSync(contextKey: string): PermanentBookmarksRecord | null {
  const cfg = getPermanentConfigSync()
  return cfg?.bookmarksByContext?.[contextKey] ?? null
}

export async function savePermanentBookmarks(
  contextKey: string,
  bookmarks: string[],
  updatedAt = Date.now()
): Promise<void> {
  if (!contextKey) return
  await savePermanentConfig({
    bookmarksByContext: {
      [contextKey]: {
        bookmarks: [...bookmarks],
        updatedAt,
      },
    },
  })
}

export async function savePermanentStorageMode(
  mode: 'cloud' | 'local_computer' | 'local_server',
  serverUrl?: string,
  folderName?: string,
  explicitSlug?: string | null
): Promise<void> {
  const slug = resolvePermanentSlug(explicitSlug)
  if (slug) {
    await savePermanentConfig({
      institutionSlug: slug,
      storageByInstitution: {
        [slug]: {
          storageMode: mode,
          ...(serverUrl !== undefined ? { serverUrl } : {}),
          ...(folderName !== undefined ? { folderName } : {}),
          updatedAt: Date.now(),
        },
      },
    })
    return
  }
  await savePermanentConfig({
    storageMode: mode,
    ...(serverUrl !== undefined ? { serverUrl } : {}),
    ...(folderName !== undefined ? { folderName } : {}),
  })
}

export async function savePermanentTelegramConfig(
  tg: Partial<PermanentTelegramConfig>,
  explicitSlug?: string | null
): Promise<void> {
  const slug = resolvePermanentSlug(explicitSlug)
  const current = (slug ? getPermanentTelegramSync(slug) : null) || memConfig?.telegramBackup || getPermanentTelegramSync() || {
    botToken: '',
    chatId: '',
    autoBackup: false,
  }

  const updated: PermanentTelegramConfig = {
    ...current,
    ...tg,
  }

  if (slug) {
    await savePermanentConfig({
      institutionSlug: slug,
      storageByInstitution: {
        [slug]: {
          telegramBackup: updated,
          updatedAt: Date.now(),
        },
      },
    })
    return
  }

  await savePermanentConfig({
    telegramBackup: updated,
  })
}

/**
 * Re-applies the permanent configuration to Zustand stores, localStorage, and sessionStorage.
 * This guarantees that even after localStorage.clear() or a hard refresh, the stores immediately
 * adopt the persistent storageMode and Telegram connection.
 */
export function applyPermanentConfigToStores(): void {
  const slug = resolvePermanentSlug()
  const config = getPermanentStorageEntrySync(slug) || (!slug ? getPermanentConfigSync() : null)
  if (!config) return

  // 1. Storage Mode preservation (scoped cleanly to active institution slug)
  if (config.storageMode) {
    try {
      if (typeof localStorage !== 'undefined') {
        if (slug) localStorage.setItem(`edutech_storage_mode_${slug}`, config.storageMode)
        localStorage.setItem('edutech_storage_mode', config.storageMode)
        if (config.serverUrl) {
          if (slug) localStorage.setItem(`edutech_server_url_${slug}`, config.serverUrl)
          localStorage.setItem('edutech_server_url', config.serverUrl)
        }
      }
      if (typeof sessionStorage !== 'undefined') {
        if (slug) sessionStorage.setItem(`edutech_storage_mode_${slug}`, config.storageMode)
        sessionStorage.setItem('edutech_storage_mode', config.storageMode)
        if (config.serverUrl) {
          if (slug) sessionStorage.setItem(`edutech_server_url_${slug}`, config.serverUrl)
          sessionStorage.setItem('edutech_server_url', config.serverUrl)
        }
      }
    } catch {
      /* ignore */
    }

    try {
      const currentStorageSettings = useAppStore.getState().settings.storageSettings
      if (
        currentStorageSettings?.mode !== config.storageMode ||
        (config.serverUrl && currentStorageSettings?.serverUrl !== config.serverUrl) ||
        (config.folderName && currentStorageSettings?.folderName !== config.folderName)
      ) {
        useAppStore.getState().updateSettings({
          storageSettings: {
            ...(currentStorageSettings || { serverUrl: '', folderName: '' }),
            mode: config.storageMode,
            ...(config.serverUrl ? { serverUrl: config.serverUrl } : {}),
            ...(config.folderName ? { folderName: config.folderName } : {}),
          },
        })
      }
    } catch {
      /* ignore */
    }

    try {
      const inst = useClassStore.getState().institution
      if (
        inst &&
        (inst.storageMode !== config.storageMode ||
          (config.serverUrl && inst.serverUrl !== config.serverUrl) ||
          (config.folderName && inst.folderName !== config.folderName))
      ) {
        useClassStore.setState({
          institution: {
            ...inst,
            storageMode: config.storageMode,
            ...(config.serverUrl ? { serverUrl: config.serverUrl } : {}),
            ...(config.folderName ? { folderName: config.folderName } : {}),
          },
        })
      }
    } catch {
      /* ignore */
    }
  }

  // 2. Telegram connection preservation
  if (config.telegramBackup && (config.telegramBackup.botToken || config.telegramBackup.chatId)) {
    try {
      const currentTg = useAppStore.getState().settings.telegramBackup
      const mergedTg = {
        ...(currentTg || { botToken: '', chatId: '', autoBackup: false }),
        ...config.telegramBackup,
      }
      const isTgDifferent =
        currentTg?.botToken !== mergedTg.botToken ||
        currentTg?.chatId !== mergedTg.chatId ||
        currentTg?.autoBackup !== mergedTg.autoBackup

      if (isTgDifferent) {
        useAppStore.getState().updateSettings({
          telegramBackup: mergedTg,
        })

        // Also mirror onto institution object if available
        const inst = useClassStore.getState().institution
        if (
          inst &&
          (inst.telegramBackup?.botToken !== mergedTg.botToken ||
            inst.telegramBackup?.chatId !== mergedTg.chatId ||
            inst.telegramBackup?.autoBackup !== mergedTg.autoBackup)
        ) {
          useClassStore.setState({
            institution: {
              ...inst,
              telegramBackup: mergedTg,
            },
          })
        }

        // Re-populate localStorage keys for settings
        if (typeof localStorage !== 'undefined') {
          const targetSlug = slug || getPermanentConfigSync()?.institutionSlug || 'demo'

          const keysToUpdate = [
            'edutech-settings',
            `edutech-settings_${targetSlug}`,
          ]
          const userId =
            (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_user_id') : null) ||
            localStorage.getItem('edutech_user_id')
          if (userId) {
            keysToUpdate.push(`edutech-settings_${targetSlug}_${userId}`)
          }

          for (const k of keysToUpdate) {
            try {
              const raw = localStorage.getItem(k)
              if (raw) {
                const parsed = JSON.parse(raw)
                if (parsed?.state?.settings) {
                  parsed.state.settings.telegramBackup = mergedTg
                  localStorage.setItem(k, JSON.stringify(parsed))
                }
              }
            } catch {
              /* ignore */
            }
          }
        }
      }
    } catch {
      /* ignore */
    }
  }
}

/**
 * Writes persistent config files directly to the local PC folder on disk.
 * This guarantees that even if all browser data and IndexedDB are completely wiped,
 * the local PC files retain the telegram credentials and storage status.
 */
export async function savePermanentConfigToVaultHandle(
  handle: VfsDirectoryHandle,
  patch: Partial<PermanentConfig>,
  slug?: string
): Promise<void> {
  const current = memConfig || getPermanentConfigSync() || {}
  const merged: PermanentConfig = {
    ...current,
    ...patch,
  }

  const tg = merged.telegramBackup || { botToken: '', chatId: '', autoBackup: false }
  const tgJson = JSON.stringify(tg, null, 2)
  const configJson = JSON.stringify(
    {
      storageMode: merged.storageMode || 'local_computer',
      serverUrl: merged.serverUrl || '',
      folderName: merged.folderName || handle.name || '',
      telegramBackup: tg,
      institutionSlug: slug || merged.institutionSlug || 'demo',
      updatedAt: Date.now(),
    },
    null,
    2
  )

  // Write at root
  try {
    await writeTextFile(handle, 'telegram.json', tgJson)
  } catch {
    /* ignore */
  }
  try {
    await writeTextFile(handle, 'config.json', configJson)
  } catch {
    /* ignore */
  }

  // Write inside {slug} if available
  if (slug) {
    try {
      await writeTextFile(handle, `${slug}/telegram.json`, tgJson)
    } catch {
      /* ignore */
    }
    try {
      await writeTextFile(handle, `${slug}/config.json`, configJson)
    } catch {
      /* ignore */
    }
  }
}

/**
 * Reads persistent config files directly from the local PC folder on disk.
 */
export async function loadPermanentConfigFromVaultHandle(
  handle: VfsDirectoryHandle,
  slug?: string
): Promise<Partial<PermanentConfig> | null> {
  const result: Partial<PermanentConfig> = {}

  // 1. Try reading config.json (root or {slug}/config.json)
  const configPaths = ['config.json']
  if (slug) configPaths.unshift(`${slug}/config.json`)

  for (const path of configPaths) {
    try {
      const text = await readTextFile(handle, path)
      if (text) {
        const parsed = JSON.parse(text)
        if (parsed.storageMode) result.storageMode = parsed.storageMode
        if (parsed.serverUrl) result.serverUrl = parsed.serverUrl
        if (parsed.folderName) result.folderName = parsed.folderName
        if (parsed.telegramBackup && (parsed.telegramBackup.botToken || parsed.telegramBackup.chatId)) {
          result.telegramBackup = parsed.telegramBackup
        }
        if (parsed.institutionSlug) result.institutionSlug = parsed.institutionSlug
        break
      }
    } catch {
      /* ignore */
    }
  }

  // 2. Try reading telegram.json (root or {slug}/telegram.json)
  const tgPaths = ['telegram.json']
  if (slug) tgPaths.unshift(`${slug}/telegram.json`)

  for (const path of tgPaths) {
    try {
      const text = await readTextFile(handle, path)
      if (text) {
        const parsed = JSON.parse(text)
        if (parsed.botToken || parsed.chatId) {
          result.telegramBackup = {
            ...(result.telegramBackup || { autoBackup: false }),
            ...parsed,
          }
          break
        }
      }
    } catch {
      /* ignore */
    }
  }

  return Object.keys(result).length > 0 ? result : null
}

/**
 * Initializes the permanent configuration system on app boot.
 * Checks IndexedDB for existing vault handles and saved configs,
 * and restores them into memory, stores, and localStorage.
 */
export async function initPermanentConfig(): Promise<void> {
  // 1. Load from IndexedDB
  await loadPermanentConfig()

  // 2. Restore vault storage mode ONLY for the institution slug that owns the saved vault config
  try {
    const hasHandle = await hasSavedVaultHandle()
    const savedSlug = getPermanentConfigSync()?.institutionSlug
    if (hasHandle && savedSlug) {
      await savePermanentStorageMode('local_computer', undefined, undefined, savedSlug)
    }
  } catch {
    /* ignore */
  }

  // 3. Re-apply to stores and localStorage
  applyPermanentConfigToStores()
}
