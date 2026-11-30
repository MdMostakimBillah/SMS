import { backupApi } from './api'
import { telegramGetMe, sendBundleToTelegram } from './vault/telegram'
import { createBackupZip, extractBackupFromZip } from './vault/zipHelper'
import { isLocalComputerMode } from './storageMode'
import { getPermanentConfigSync, savePermanentBookmarks } from './permanentConfig'
import { useAppStore } from '@/store/appStore'

export interface BackupMetadata {
  app: string
  version: string
  slug: string
  institutionName?: string
  exportedAt: string
  counts: {
    classes: number
    teachers: number
    students: number
    exams: number
    departments: number
    subjects: number
    onlineClasses?: number
  }
}

export interface BackupBundle {
  metadata: BackupMetadata
  stores: Record<string, any>
}

export interface BackupSummary {
  classes: number
  teachers: number
  students: number
  exams: number
  onlineClasses?: number
  totalKeys: number
  exportedAt: string
  slug: string
}

const STORE_BASE_KEYS = [
  'edutech-classes',
  'edutech-teachers',
  'edutech-admissions',
  'edutech-exams',
  'edutech-syllabus',
  'edutech-assignments',
  'edutech-online',
  'edutech-fees',
  'edutech-hr',
  'edutech-hostel',
  'edutech-transport',
  'edutech-library',
  'edutech-store',
  'edutech-todos',
  'edutech-expenses',
  'edutech-others-income',
  'edutech-notices',
  'edutech-messages',
  'edutech-message-templates',
  'edutech-staff-permissions',
]

/**
 * Gather all local offline storage data for a specific school or the active school.
 */
export function collectLocalStores(targetSlug?: string): BackupBundle {
  const slug = targetSlug || sessionStorage.getItem('edutech_inst_slug') || 'edutech'
  const stores: Record<string, any> = {}

  let classesCount = 0
  let teachersCount = 0
  let studentsCount = 0
  let examsCount = 0
  let deptsCount = 0
  let subjectsCount = 0
  let onlineClassesCount = 0

  for (const base of STORE_BASE_KEYS) {
    const keyWithSlug = `${base}_${slug}`
    const raw = localStorage.getItem(keyWithSlug) || localStorage.getItem(base)
    if (raw) {
      try {
        const parsed = JSON.parse(raw)
        stores[base] = parsed

        // Inspect counts
        const state = parsed.state || parsed
        if (base === 'edutech-classes') {
          if (Array.isArray(state.classes)) classesCount = state.classes.length
          if (Array.isArray(state.departments)) deptsCount = state.departments.length
          if (Array.isArray(state.subjects)) subjectsCount = state.subjects.length
        } else if (base === 'edutech-teachers' && Array.isArray(state.teachers)) {
          teachersCount = state.teachers.length
        } else if (base === 'edutech-admissions' && Array.isArray(state.students)) {
          studentsCount = state.students.length
        } else if (base === 'edutech-exams' && Array.isArray(state.exams)) {
          examsCount = state.exams.length
        } else if (base === 'edutech-online' && Array.isArray(state.classes)) {
          onlineClassesCount = state.classes.length
        }
      } catch {
        // Skip unparseable keys
      }
    }
  }

  // Collect per-account bookmarks for this institution from Local PC Storage layers
  const bmByUser: Record<string, { bookmarks: string[]; updatedAt: number }> = {}
  const bmPrefix = `edutech-bookmarks_${slug}_`
  let latestBmTs = 0
  if (typeof localStorage !== 'undefined') {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith(bmPrefix)) continue
      const uid = k.slice(bmPrefix.length)
      if (!uid || uid === 'default' || uid === 'anon') continue
      try {
        const parsed = JSON.parse(localStorage.getItem(k) || '{}')
        const inner = parsed?.state ?? parsed
        if (Array.isArray(inner?.bookmarks)) {
          const ts = typeof inner.updatedAt === 'number' ? inner.updatedAt : 0
          bmByUser[uid] = { bookmarks: inner.bookmarks, updatedAt: ts }
          if (ts > latestBmTs) latestBmTs = ts
        }
      } catch {
        // Ignore malformed entry
      }
    }
  }
  const permByContext = getPermanentConfigSync()?.bookmarksByContext || {}
  const ctxPrefix = `${slug}_`
  for (const [ctxKey, rec] of Object.entries(permByContext)) {
    if (!ctxKey.startsWith(ctxPrefix) || !rec || !Array.isArray(rec.bookmarks)) continue
    const uid = ctxKey.slice(ctxPrefix.length)
    if (!uid || uid === 'default' || uid === 'anon') continue
    const ts = typeof rec.updatedAt === 'number' ? rec.updatedAt : 0
    if (!bmByUser[uid] || ts > bmByUser[uid].updatedAt) {
      bmByUser[uid] = { bookmarks: [...rec.bookmarks], updatedAt: ts }
      if (ts > latestBmTs) latestBmTs = ts
    }
  }
  if (Object.keys(bmByUser).length > 0) {
    stores['edutech-bookmarks'] = { state: { byUser: bmByUser, updatedAt: latestBmTs }, version: 1 }
  }

  const metadata: BackupMetadata = {
    app: 'EduTech SMS',
    version: '2.0.0',
    slug,
    exportedAt: new Date().toISOString(),
    counts: {
      classes: classesCount,
      teachers: teachersCount,
      students: studentsCount,
      exams: examsCount,
      departments: deptsCount,
      subjects: subjectsCount,
      onlineClasses: onlineClassesCount,
    },
  }

  return { metadata, stores }
}

/**
 * Download a local computer backup archive (.zip) containing all data & local images.
 */
export async function downloadLocalBackup(slug?: string, institutionName?: string): Promise<void> {
  const bundle = collectLocalStores(slug)
  if (institutionName) {
    bundle.metadata.institutionName = institutionName
  }

  const zipBlob = await createBackupZip(bundle)
  const url = URL.createObjectURL(zipBlob)

  const dateStr = new Date().toISOString().slice(0, 10)
  const a = document.createElement('a')
  a.href = url
  a.download = `edutech_backup_${bundle.metadata.slug}_${dateStr}.zip`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/**
 * Reads and validates a user-uploaded backup file (.zip or .json).
 */
export async function readAndValidateBackupFile(file: File): Promise<{
  valid: boolean
  error?: string
  summary?: BackupSummary
  bundle?: BackupBundle
}> {
  try {
    const isZip = file.name.endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed'
    if (isZip) {
      const jsonText = await extractBackupFromZip(file)
      return parseAndValidateBackup(jsonText)
    }

    const text = await file.text()
    return parseAndValidateBackup(text)
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid backup archive format.',
    }
  }
}

/**
 * Validate a user-uploaded backup file.
 */
export function parseAndValidateBackup(jsonString: string): {
  valid: boolean
  error?: string
  summary?: BackupSummary
  bundle?: BackupBundle
} {
  try {
    const parsed = JSON.parse(jsonString)
    const stores = parsed.stores || (parsed.serverData ? { serverData: parsed.serverData } : null)

    if (!stores || typeof stores !== 'object') {
      return { valid: false, error: 'Invalid backup format: missing stores or data root.' }
    }

    const metadata = parsed.metadata || {}
    const counts = metadata.counts || {}

    const summary: BackupSummary = {
      slug: metadata.slug || 'edutech',
      classes: counts.classes ?? (stores['edutech-classes']?.state?.classes?.length || 0),
      teachers: counts.teachers ?? (stores['edutech-teachers']?.state?.teachers?.length || 0),
      students: counts.students ?? (stores['edutech-admissions']?.state?.students?.length || 0),
      exams: counts.exams ?? (stores['edutech-exams']?.state?.exams?.length || 0),
      onlineClasses: counts.onlineClasses ?? (stores['edutech-online']?.state?.classes?.length || 0),
      totalKeys: Object.keys(stores).length,
      exportedAt: metadata.exportedAt || metadata.timestamp || new Date().toISOString(),
    }

    return {
      valid: true,
      summary,
      bundle: {
        metadata: {
          app: metadata.app || 'EduTech SMS',
          version: metadata.version || '2.0.0',
          slug: summary.slug,
          exportedAt: summary.exportedAt,
          counts: {
            classes: summary.classes,
            teachers: summary.teachers,
            students: summary.students,
            exams: summary.exams,
            departments: counts.departments || 0,
            subjects: counts.subjects || 0,
            onlineClasses: summary.onlineClasses || 0,
          },
        },
        stores,
      },
    }
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid JSON file content.',
    }
  }
}

/**
 * Restore stores into local storage under the active or given slug.
 */
export function restoreLocalStores(bundle: BackupBundle, targetSlug?: string): void {
  const slug = targetSlug || sessionStorage.getItem('edutech_inst_slug') || bundle.metadata.slug || 'edutech'

  for (const [baseKey, storeValue] of Object.entries(bundle.stores)) {
    if (baseKey === 'edutech-bookmarks' && storeValue && typeof storeValue === 'object') {
      const bmState = (storeValue as { state?: Record<string, unknown> }).state ?? (storeValue as Record<string, unknown>)
      const byUser = bmState?.byUser as Record<string, { bookmarks?: string[]; updatedAt?: number }> | undefined
      if (byUser) {
        for (const [targetUid, entry] of Object.entries(byUser)) {
          if (!targetUid || targetUid === 'default' || targetUid === 'anon' || !entry || !Array.isArray(entry.bookmarks)) {
            continue
          }
          const ts = typeof entry.updatedAt === 'number' ? entry.updatedAt : 0
          localStorage.setItem(
            `edutech-bookmarks_${slug}_${targetUid}`,
            JSON.stringify({ state: { bookmarks: entry.bookmarks, updatedAt: ts }, version: 1 })
          )
          void savePermanentBookmarks(`${slug}_${targetUid}`, entry.bookmarks, ts)
        }
      }
      continue
    }
    const keyWithSlug = `${baseKey}_${slug}`
    const serialized = typeof storeValue === 'string' ? storeValue : JSON.stringify(storeValue)
    localStorage.setItem(keyWithSlug, serialized)
  }
}

/** Transport used for Telegram calls: through the API server, or browser → Telegram directly. */
export type TelegramTransport = 'server' | 'browser'

/**
 * Test Telegram bot connection.
 * - 'server': via the EduTech API (default)
 * - 'browser': direct Bot API call — required when running fully local
 */
export async function testTelegram(botToken?: string, chatId?: string, via: TelegramTransport = 'server') {
  if (via === 'browser') return telegramGetMe(botToken || '')
  return backupApi.testTelegram({ botToken, chatId })
}

/**
 * Trigger sending backup snapshot to Telegram.
 */
export async function sendTelegramBackupNow(opts: {
  botToken?: string
  chatId?: string
  schoolSlug?: string
  schoolName?: string
  schoolId?: string
  includeLocalStores?: boolean
  via?: TelegramTransport
}) {
  const localStores = opts.includeLocalStores !== false ? collectLocalStores(opts.schoolSlug) : undefined
  const isLocal = isLocalComputerMode()
  const appSettings = useAppStore.getState().settings?.telegramBackup
  const botToken = opts.botToken || appSettings?.botToken
  const chatId = opts.chatId || appSettings?.chatId

  // When running in local computer mode:
  // "when the local PC data backeup into the telegram, must be store from the local PC files, not one json file backup in the telegram. all the file and image folder becom zip then backup into telegram"
  // We send the local computer files as a multi-file ZIP directly from the browser to Telegram,
  // completely bypassing the website server database!
  if (isLocal || opts.via === 'browser') {
    if (!localStores) {
      return { success: false as const, error: 'Local data bundle is required for browser-direct backup.' }
    }
    return sendBundleToTelegram({
      botToken,
      chatId,
      bundle: localStores,
      institutionName: opts.schoolName,
    })
  }

  return backupApi.sendTelegramBackup({
    botToken,
    chatId,
    schoolId: opts.schoolId,
    schoolSlug: opts.schoolSlug,
    schoolName: opts.schoolName,
    clientData: localStores,
  })
}
