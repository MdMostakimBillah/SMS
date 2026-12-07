/**
 * Local Data Vault — Obsidian-style sync between localStorage stores and a
 * user-chosen folder of JSON files (one file per store/page) and binary image files.
 *
 * - connect:  user picks a folder once; current institution data and images are exported
 *             into {slug}/*.json and {slug}/images/... files inside it.
 * - startup:  the saved folder is re-hydrated (files win) before use.
 * - live:     every store change is debounced into its JSON file & image files; external
 *             edits or deletions in the files are pulled back into the running app.
 * - delete:   if any file or image is deleted in the local PC folder, the corresponding
 *             data or image is immediately deleted/cleared in the software.
 */

import { onSlugChange, getSlug } from '../storage'
import { isWriteAllowed } from '../writeGuard'
import { useAppStore } from '@/store/appStore'
import {
  savePermanentStorageMode,
  savePermanentTelegramConfig,
  savePermanentConfigToVaultHandle,
  loadPermanentConfigFromVaultHandle,
  applyPermanentConfigToStores,
  getPermanentConfigSync,
  getPermanentStorageModeSync,
} from '../permanentConfig'
import {
  registerVaultHooks,
  clearVaultHooks,
  requestStoreReload,
  isRecentExplicitDelete,
  getPreInitPendingWrites,
  clearPreInitPendingWrite,
} from './bridge'
export {
  registerVaultHooks,
  requestStoreReload,
  isRecentExplicitDelete,
}
import {
  keyToVaultPath,
  vaultPathToKey,
  keyMatchesInstitution,
  prettifyJson,
  compactJson,
  parseVaultImagePath,
  mimeFromExt,
  uint8ArrayToDataUrl,
  dataUrlToUint8Array,
  isBackupBundlePath,
  normalizeVaultJsonForStore,
} from './mapping'
import {
  isVaultSupported,
  pickDirectory,
  hasPermission,
  requestPermission,
  saveVaultHandle,
  loadVaultHandle,
  clearVaultHandle,
  writeTextFile,
  readTextFile,
  deleteTextFile,
  writeBinaryFile,
  readBinaryFile,
  listAllVaultFiles,
  type VaultFileInfo,
  type VfsDirectoryHandle,
} from './fsAccess'

export interface VaultStatus {
  supported: boolean
  connected: boolean
  needsReconnect: boolean
  folderName: string | null
  boundSlug?: string | null
  busy: boolean
  error: string | null
  lastSyncAt: number | null
}

const WRITE_DEBOUNCE_MS = 300
const WATCH_INTERVAL_MS = 2000
const OWN_WRITE_GRACE_MS = 4000
const RECENT_LOCAL_WRITE_PROTECT_MS = 15000

let handle: VfsDirectoryHandle | null = null
let watcherTimer: ReturnType<typeof setInterval> | null = null
let status: VaultStatus = {
  supported: isVaultSupported(),
  connected: false,
  needsReconnect: false,
  folderName: null,
  boundSlug: null,
  busy: false,
  error: null,
  lastSyncAt: null,
}

const listeners = new Set<(s: VaultStatus) => void>()
const pendingWrites = new Map<string, { timer: ReturnType<typeof setTimeout>; content: string }>()
const deferredWrites = new Map<string, string>() // key → json written before handle/hydration ready
const recentLocalWrites = new Map<string, number>() // key → timestamp of latest local store mutation
const inFlightWrites = new Set<Promise<void>>()

function markRecentLocalWrite(key: string): void {
  recentLocalWrites.set(key, Date.now())
}

function hasRecentLocalWrite(key: string, windowMs = OWN_WRITE_GRACE_MS): boolean {
  const ts = recentLocalWrites.get(key)
  if (!ts) return false
  if (Date.now() - ts < windowMs) return true
  recentLocalWrites.delete(key)
  return false
}

function trackInFlight(p: Promise<void>): void {
  inFlightWrites.add(p)
  p.finally(() => inFlightWrites.delete(p))
}
const fileContentCache = new Map<string, string>() // path → compact content we last saw/wrote
const MAX_FILE_CACHE_ENTRIES = 500

function cacheFileContent(path: string, compactContent: string): void {
  if (fileContentCache.size >= MAX_FILE_CACHE_ENTRIES && !fileContentCache.has(path)) {
    const oldestKey = fileContentCache.keys().next().value
    if (oldestKey) fileContentCache.delete(oldestKey)
  }
  fileContentCache.set(path, compactContent)
}
const fileMtimeCache = new Map<string, number>() // path → last known mtime
const ownWriteAt = new Map<string, number>() // path → when we last wrote it
const knownVaultFiles = new Set<string>() // all known paths currently present in the vault

let isVaultHydrated = false

export function isVaultReady(): boolean {
  return isVaultHydrated
}

/**
 * Counts items in a vault payload or file content. Returns -1 if not a domain collection file.
 */
export function getItemCount(content: string): number {
  if (!content || !content.trim()) return 0
  try {
    const parsed = JSON.parse(content)
    const state = parsed?.state ?? parsed

    // 1. Array at top level (e.g. designations.json, departments.json, subjects.json, routines.json, sections.json, students.json, fee_structures.json, payments.json, waivers.json)
    if (Array.isArray(state)) {
      return state.length
    }

    // 2. Object with domain arrays (e.g. teachers.json, classes.json, admissions.json, fees.json, library.json, etc.)
    if (typeof state === 'object' && state !== null) {
      let count = 0
      let hasDomainField = false

      if (Array.isArray(state.teachers)) {
        hasDomainField = true
        count += state.teachers.length
      }
      if (Array.isArray(state.students)) {
        hasDomainField = true
        count += state.students.length
      }
      if (Array.isArray(state.classes)) {
        hasDomainField = true
        count += state.classes.length
      }
      if (state.sessionClasses && typeof state.sessionClasses === 'object') {
        hasDomainField = true
        for (const arr of Object.values(state.sessionClasses)) {
          if (Array.isArray(arr)) count += arr.length
        }
      }
      if (Array.isArray(state.routines)) {
        hasDomainField = true
        count += state.routines.length
      }
      if (state.sessionRoutines && typeof state.sessionRoutines === 'object') {
        hasDomainField = true
        for (const arr of Object.values(state.sessionRoutines)) {
          if (Array.isArray(arr)) count += arr.length
        }
      }
      if (Array.isArray(state.structures)) {
        hasDomainField = true
        count += state.structures.length
      }
      if (Array.isArray(state.payments)) {
        hasDomainField = true
        count += state.payments.length
      }
      if (Array.isArray(state.waiverEntries) || Array.isArray(state.waivers)) {
        hasDomainField = true
        count += (state.waiverEntries || state.waivers).length
      }
      if (Array.isArray(state.designations)) {
        hasDomainField = true
        count += state.designations.length
      }
      if (Array.isArray(state.departments)) {
        hasDomainField = true
        count += state.departments.length
      }
      if (Array.isArray(state.subjects)) {
        hasDomainField = true
        count += state.subjects.length
      }
      if (Array.isArray(state.products)) {
        hasDomainField = true
        count += state.products.length
      }
      if (Array.isArray(state.categories)) {
        hasDomainField = true
        count += state.categories.length
      }
      if (Array.isArray(state.sales)) {
        hasDomainField = true
        count += state.sales.length
      }
      if (Array.isArray(state.vehicles)) {
        hasDomainField = true
        count += state.vehicles.length
      }
      if (Array.isArray(state.routes)) {
        hasDomainField = true
        count += state.routes.length
      }
      if (Array.isArray(state.assignments)) {
        hasDomainField = true
        count += state.assignments.length
      }
      if (Array.isArray(state.rooms)) {
        hasDomainField = true
        count += state.rooms.length
      }
      if (Array.isArray(state.notices)) {
        hasDomainField = true
        count += state.notices.length
      }
      if (Array.isArray(state.expenses)) {
        hasDomainField = true
        count += state.expenses.length
      }
      if (Array.isArray(state.books)) {
        hasDomainField = true
        count += state.books.length
      }
      if (Array.isArray(state.syllabi)) {
        hasDomainField = true
        count += state.syllabi.length
      }
      if (Array.isArray(state.notifications)) {
        hasDomainField = true
        count += state.notifications.length
      }
      if (Array.isArray(state.attendance) || (state.attendance && typeof state.attendance === 'object')) {
        hasDomainField = true
        if (Array.isArray(state.attendance)) {
          count += state.attendance.length
        } else {
          for (const v of Object.values(state.attendance)) {
            if (Array.isArray(v)) count += v.length
            else if (v && typeof v === 'object') {
              for (const sub of Object.values(v)) {
                if (Array.isArray(sub)) count += sub.length
              }
            }
          }
        }
      }
      if (Array.isArray(state.examConfigs) || Array.isArray(state.configs)) {
        hasDomainField = true
        count += (state.examConfigs || state.configs).length
      }
      if (state.studentMarks && typeof state.studentMarks === 'object') {
        hasDomainField = true
        for (const v of Object.values(state.studentMarks)) {
          if (Array.isArray(v)) count += v.length
          else if (v && typeof v === 'object') count += Object.keys(v).length
        }
      }
      if (Array.isArray(state.submissions)) {
        hasDomainField = true
        count += state.submissions.length
      }
      if (Array.isArray(state.todos)) {
        hasDomainField = true
        count += state.todos.length
      }
      if (Array.isArray(state.staffPermissions) || Array.isArray(state.roles)) {
        hasDomainField = true
        count += (Array.isArray(state.staffPermissions) ? state.staffPermissions.length : 0) + (Array.isArray(state.roles) ? state.roles.length : 0)
      }

      // Generic scan for any unmapped store domain arrays
      if (!hasDomainField) {
        for (const [k, v] of Object.entries(state)) {
          if (k === 'version' || k === 'institution' || k === 'settings' || k === 'storageSettings' || k === 'serverSynced' || k === 'lastSyncAt') {
            continue
          }
          if (Array.isArray(v)) {
            hasDomainField = true
            count += v.length
          } else if (v && typeof v === 'object') {
            for (const sub of Object.values(v)) {
              if (Array.isArray(sub)) {
                hasDomainField = true
                count += sub.length
              }
            }
          }
        }
      }

      if (hasDomainField) {
        return count
      }
    }

    return -1
  } catch {
    return -1
  }
}

export interface DomainCounts {
  teachers: number
  students: number
  classes: number
  routines: number
  departments: number
  subjects: number
  designations: number
  structures: number
  payments: number
  waivers: number
  products: number
  categories: number
  sales: number
  vehicles: number
  routes: number
  assignments: number
  rooms: number
  notices: number
  expenses: number
  books: number
  syllabi: number
  notifications: number
  attendance: number
  examConfigs: number
  studentMarks: number
  staffPermissions: number
}

export function extractDomainCounts(text: string, path = ''): DomainCounts {
  const counts: DomainCounts = {
    teachers: -1,
    students: -1,
    classes: -1,
    routines: -1,
    departments: -1,
    subjects: -1,
    designations: -1,
    structures: -1,
    payments: -1,
    waivers: -1,
    products: -1,
    categories: -1,
    sales: -1,
    vehicles: -1,
    routes: -1,
    assignments: -1,
    rooms: -1,
    notices: -1,
    expenses: -1,
    books: -1,
    syllabi: -1,
    notifications: -1,
    attendance: -1,
    examConfigs: -1,
    studentMarks: -1,
    staffPermissions: -1,
  }
  if (!text || !text.trim()) return counts

  try {
    const parsed = JSON.parse(text)
    const state = parsed?.state ?? parsed
    const base = path.split('/').pop()?.toLowerCase() || ''

    if (Array.isArray(state)) {
      if (base.includes('teacher') || base.includes('staff')) counts.teachers = state.length
      else if (base.includes('student') || base.includes('admission')) counts.students = state.length
      else if (base.includes('class')) counts.classes = state.length
      else if (base.includes('routine')) counts.routines = state.length
      else if (base.includes('department')) counts.departments = state.length
      else if (base.includes('subject')) counts.subjects = state.length
      else if (base.includes('designation')) counts.designations = state.length
      else if (base.includes('structure')) counts.structures = state.length
      else if (base.includes('payment')) counts.payments = state.length
      else if (base.includes('waiver')) counts.waivers = state.length
      else if (base.includes('product')) counts.products = state.length
      else if (base.includes('category') || base.includes('categories')) counts.categories = state.length
      else if (base.includes('sale')) counts.sales = state.length
      else if (base.includes('vehicle')) counts.vehicles = state.length
      else if (base.includes('route')) counts.routes = state.length
      else if (base.includes('assignment')) counts.assignments = state.length
      else if (base.includes('room')) counts.rooms = state.length
      else if (base.includes('notice')) counts.notices = state.length
      else if (base.includes('expense')) counts.expenses = state.length
      else if (base.includes('book') || base.includes('library')) counts.books = state.length
      else if (base.includes('syllabus') || base.includes('syllabi')) counts.syllabi = state.length
      else if (base.includes('notification')) counts.notifications = state.length
      else if (base.includes('attendance')) counts.attendance = state.length
      else if (base.includes('exam')) counts.examConfigs = state.length
      return counts
    }

    if (typeof state === 'object' && state !== null) {
      if (Array.isArray(state.teachers)) counts.teachers = state.teachers.length
      if (Array.isArray(state.students)) counts.students = state.students.length
      if (Array.isArray(state.classes) || (state.sessionClasses && typeof state.sessionClasses === 'object')) {
        let total = Array.isArray(state.classes) ? state.classes.length : 0
        if (state.sessionClasses && typeof state.sessionClasses === 'object') {
          for (const arr of Object.values(state.sessionClasses)) {
            if (Array.isArray(arr)) total += arr.length
          }
        }
        counts.classes = total
      }
      if (Array.isArray(state.routines) || (state.sessionRoutines && typeof state.sessionRoutines === 'object')) {
        let total = Array.isArray(state.routines) ? state.routines.length : 0
        if (state.sessionRoutines && typeof state.sessionRoutines === 'object') {
          for (const arr of Object.values(state.sessionRoutines)) {
            if (Array.isArray(arr)) total += arr.length
          }
        }
        counts.routines = total
      }
      if (Array.isArray(state.departments)) counts.departments = state.departments.length
      if (Array.isArray(state.subjects)) counts.subjects = state.subjects.length
      if (Array.isArray(state.designations)) counts.designations = state.designations.length
      if (Array.isArray(state.structures)) counts.structures = state.structures.length
      if (Array.isArray(state.payments)) counts.payments = state.payments.length
      if (Array.isArray(state.waiverEntries) || Array.isArray(state.waivers)) {
        counts.waivers = (state.waiverEntries || state.waivers).length
      }
      if (Array.isArray(state.products)) counts.products = state.products.length
      if (Array.isArray(state.categories)) counts.categories = state.categories.length
      if (Array.isArray(state.sales)) counts.sales = state.sales.length
      if (Array.isArray(state.vehicles)) counts.vehicles = state.vehicles.length
      if (Array.isArray(state.routes)) counts.routes = state.routes.length
      if (Array.isArray(state.assignments)) counts.assignments = state.assignments.length
      if (Array.isArray(state.rooms)) counts.rooms = state.rooms.length
      if (Array.isArray(state.notices)) counts.notices = state.notices.length
      if (Array.isArray(state.expenses)) counts.expenses = state.expenses.length
      if (Array.isArray(state.books)) counts.books = state.books.length
      if (Array.isArray(state.syllabi)) counts.syllabi = state.syllabi.length
      if (Array.isArray(state.notifications)) counts.notifications = state.notifications.length
      if (Array.isArray(state.attendance) || (state.attendance && typeof state.attendance === 'object')) {
        let attCount = Array.isArray(state.attendance) ? state.attendance.length : 0
        if (state.attendance && typeof state.attendance === 'object' && !Array.isArray(state.attendance)) {
          for (const v of Object.values(state.attendance)) {
            if (Array.isArray(v)) attCount += v.length
            else if (v && typeof v === 'object') {
              for (const sub of Object.values(v)) {
                if (Array.isArray(sub)) attCount += sub.length
              }
            }
          }
        }
        counts.attendance = attCount
      }
      if (Array.isArray(state.examConfigs) || Array.isArray(state.configs)) {
        counts.examConfigs = (state.examConfigs || state.configs).length
      }
      if (state.studentMarks && typeof state.studentMarks === 'object') {
        let markCount = 0
        for (const v of Object.values(state.studentMarks)) {
          if (Array.isArray(v)) markCount += v.length
          else if (v && typeof v === 'object') markCount += Object.keys(v).length
        }
        counts.studentMarks = markCount
      }
      if (Array.isArray(state.staffPermissions)) {
        counts.staffPermissions = state.staffPermissions.length
      }
    }
  } catch {
    /* ignore parse error */
  }
  return counts
}

export function shouldBlockDomainOverwrite(subPath: string, incomingText: string, diskText: string): { blocked: boolean; reason?: string } {
  // In multi-session setups, classes, routines and sections can legitimately be empty in a newly selected session
  if (subPath.endsWith('classes.json') || subPath.endsWith('routines.json') || subPath.endsWith('sections.json')) {
    const slug = currentSlug() || 'demo'
    let classStoreRaw = localStorage.getItem(`edutech-classes_${slug}`) || localStorage.getItem('edutech-classes')
    if (!classStoreRaw && typeof localStorage !== 'undefined') {
      const matchingKey = Object.keys(localStorage).find((k) => k.startsWith('edutech-classes'))
      if (matchingKey) classStoreRaw = localStorage.getItem(matchingKey)
    }
    if (classStoreRaw) {
      try {
        const cs = JSON.parse(classStoreRaw)
        const st = cs?.state ?? cs
        let hasAnyClassesAcrossSessions = false
        if (st?.sessionClasses && typeof st.sessionClasses === 'object') {
          hasAnyClassesAcrossSessions = Object.values(st.sessionClasses).some(
            (arr: any) => Array.isArray(arr) && arr.length > 0
          )
        }
        if (Array.isArray(st?.classes) && st.classes.length > 0) {
          hasAnyClassesAcrossSessions = true
        }
        const inCounts = extractDomainCounts(incomingText, subPath)
        const diskCountsPre = extractDomainCounts(diskText, subPath)
        if ((inCounts.classes > 0 || hasAnyClassesAcrossSessions) && !(diskCountsPre.routines > 0 && inCounts.routines === 0)) {
          return { blocked: false }
        }
      } catch { /* ignore */ }
    }
  }

  const inCounts = extractDomainCounts(incomingText, subPath)
  const diskCounts = extractDomainCounts(diskText, subPath)

  if (diskCounts.teachers > 0 && inCounts.teachers === 0) {
    return { blocked: true, reason: `teachers on disk (${diskCounts.teachers}) vs incoming (0)` }
  }
  if (diskCounts.students > 0 && inCounts.students === 0) {
    return { blocked: true, reason: `students on disk (${diskCounts.students}) vs incoming (0)` }
  }
  if (diskCounts.classes > 0 && inCounts.classes === 0) {
    return { blocked: true, reason: `classes on disk (${diskCounts.classes}) vs incoming (0)` }
  }
  if (diskCounts.routines > 0 && inCounts.routines === 0) {
    return { blocked: true, reason: `routines on disk (${diskCounts.routines}) vs incoming (0)` }
  }
  if (diskCounts.departments > 0 && inCounts.departments === 0) {
    return { blocked: true, reason: `departments on disk (${diskCounts.departments}) vs incoming (0)` }
  }
  if (diskCounts.subjects > 0 && inCounts.subjects === 0) {
    return { blocked: true, reason: `subjects on disk (${diskCounts.subjects}) vs incoming (0)` }
  }
  if (diskCounts.designations > 0 && inCounts.designations === 0) {
    return { blocked: true, reason: `designations on disk (${diskCounts.designations}) vs incoming (0)` }
  }
  if (diskCounts.structures > 0 && inCounts.structures === 0) {
    return { blocked: true, reason: `fee structures on disk (${diskCounts.structures}) vs incoming (0)` }
  }
  if (diskCounts.payments > 0 && inCounts.payments === 0) {
    return { blocked: true, reason: `payments on disk (${diskCounts.payments}) vs incoming (0)` }
  }
  if (diskCounts.waivers > 0 && inCounts.waivers === 0) {
    return { blocked: true, reason: `waivers on disk (${diskCounts.waivers}) vs incoming (0)` }
  }
  if (diskCounts.products > 0 && inCounts.products === 0) {
    return { blocked: true, reason: `products on disk (${diskCounts.products}) vs incoming (0)` }
  }
  if (diskCounts.categories > 0 && inCounts.categories === 0) {
    return { blocked: true, reason: `categories on disk (${diskCounts.categories}) vs incoming (0)` }
  }
  if (diskCounts.sales > 0 && inCounts.sales === 0) {
    return { blocked: true, reason: `sales on disk (${diskCounts.sales}) vs incoming (0)` }
  }
  if (diskCounts.vehicles > 0 && inCounts.vehicles === 0) {
    return { blocked: true, reason: `vehicles on disk (${diskCounts.vehicles}) vs incoming (0)` }
  }
  if (diskCounts.routes > 0 && inCounts.routes === 0) {
    return { blocked: true, reason: `routes on disk (${diskCounts.routes}) vs incoming (0)` }
  }
  if (diskCounts.assignments > 0 && inCounts.assignments === 0) {
    return { blocked: true, reason: `assignments on disk (${diskCounts.assignments}) vs incoming (0)` }
  }
  if (diskCounts.rooms > 0 && inCounts.rooms === 0) {
    return { blocked: true, reason: `rooms on disk (${diskCounts.rooms}) vs incoming (0)` }
  }
  if (diskCounts.notices > 0 && inCounts.notices === 0) {
    return { blocked: true, reason: `notices on disk (${diskCounts.notices}) vs incoming (0)` }
  }
  if (diskCounts.expenses > 0 && inCounts.expenses === 0) {
    return { blocked: true, reason: `expenses on disk (${diskCounts.expenses}) vs incoming (0)` }
  }
  if (diskCounts.books > 0 && inCounts.books === 0) {
    return { blocked: true, reason: `books on disk (${diskCounts.books}) vs incoming (0)` }
  }
  if (diskCounts.syllabi > 0 && inCounts.syllabi === 0) {
    return { blocked: true, reason: `syllabi on disk (${diskCounts.syllabi}) vs incoming (0)` }
  }
  if (diskCounts.notifications > 0 && inCounts.notifications === 0) {
    return { blocked: true, reason: `notifications on disk (${diskCounts.notifications}) vs incoming (0)` }
  }
  if (diskCounts.attendance > 0 && inCounts.attendance === 0) {
    return { blocked: true, reason: `attendance on disk (${diskCounts.attendance}) vs incoming (0)` }
  }
  if (diskCounts.examConfigs > 0 && inCounts.examConfigs === 0) {
    return { blocked: true, reason: `exam configs on disk (${diskCounts.examConfigs}) vs incoming (0)` }
  }
  if (diskCounts.studentMarks > 0 && inCounts.studentMarks === 0) {
    return { blocked: true, reason: `student marks on disk (${diskCounts.studentMarks}) vs incoming (0)` }
  }
  if (diskCounts.staffPermissions > 0 && inCounts.staffPermissions === 0) {
    return { blocked: true, reason: `staff permissions on disk (${diskCounts.staffPermissions}) vs incoming (0)` }
  }

  const inItemCount = getItemCount(incomingText)
  const diskItemCount = getItemCount(diskText)
  if (diskItemCount > 0 && inItemCount === 0) {
    return { blocked: true, reason: `total items on disk (${diskItemCount}) vs incoming (0)` }
  }

  return { blocked: false }
}

function emit(patch: Partial<VaultStatus>): void {
  status = { ...status, ...patch }
  listeners.forEach((fn) => fn(status))
}

export function getVaultStatus(): VaultStatus {
  return status
}

export function getActiveVaultHandle(): VfsDirectoryHandle | null {
  return handle
}

export function subscribeVault(fn: (s: VaultStatus) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function currentSlug(): string | null {
  try {
    const s = sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')
    if (s) return s
    const fromGetSlug = getSlug()
    if (fromGetSlug) return fromGetSlug
    return sessionStorage.getItem('edutech_viewing_id') ||
      sessionStorage.getItem('edutech_school_domain') ||
      sessionStorage.getItem('edutech_school_id') ||
      localStorage.getItem('edutech_school_id') ||
      null
  } catch {
    return null
  }
}

function currentUserId(): string | null {
  try {
    return sessionStorage.getItem('edutech_user_id') || localStorage.getItem('edutech_user_id')
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Image store manipulation helpers
// ---------------------------------------------------------------------------

function clearInstitutionImage(slug: string, field: 'logo' | 'banner'): boolean {
  try {
    const key = `edutech-classes_${slug}`
    const raw = localStorage.getItem(key)
    if (!raw) return false
    const parsed = JSON.parse(raw)
    const inst = parsed?.state?.institution
    if (inst && inst[field]) {
      inst[field] = ''
      localStorage.setItem(key, JSON.stringify(parsed))
      return true
    }
  } catch { /* ignore */ }
  return false
}

function setInstitutionImage(slug: string, field: 'logo' | 'banner', dataUrl: string): boolean {
  try {
    const key = `edutech-classes_${slug}`
    const raw = localStorage.getItem(key)
    if (!raw) return false
    const parsed = JSON.parse(raw)
    const inst = parsed?.state?.institution
    if (inst && inst[field] !== dataUrl) {
      inst[field] = dataUrl
      localStorage.setItem(key, JSON.stringify(parsed))
      return true
    }
  } catch { /* ignore */ }
  return false
}

function clearTeacherImage(slug: string, teacherId: string, field: 'photo' | 'signature'): boolean {
  try {
    const keyCandidates = [slug ? `edutech-teachers_${slug}` : null, 'edutech-teachers'].filter(Boolean) as string[]
    let cleared = false
    for (const key of keyCandidates) {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      const teachers = parsed?.state?.teachers
      if (Array.isArray(teachers)) {
        const t = teachers.find((item: any) => item.id === teacherId)
        if (t && t[field]) {
          t[field] = ''
          localStorage.setItem(key, JSON.stringify(parsed))
          cleared = true
        }
      }
    }
    return cleared
  } catch { /* ignore */ }
  return false
}

function setTeacherImage(slug: string, teacherId: string, field: 'photo' | 'signature', dataUrl: string): boolean {
  try {
    const keyCandidates = [slug ? `edutech-teachers_${slug}` : null, 'edutech-teachers'].filter(Boolean) as string[]
    let updated = false
    for (const key of keyCandidates) {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      const teachers = parsed?.state?.teachers
      if (Array.isArray(teachers)) {
        const t = teachers.find((item: any) => item.id === teacherId)
        if (t && t[field] !== dataUrl) {
          t[field] = dataUrl
          localStorage.setItem(key, JSON.stringify(parsed))
          updated = true
        }
      }
    }
    return updated
  } catch { /* ignore */ }
  return false
}

function clearStudentPhoto(slug: string, studentId: string): boolean {
  try {
    const keyCandidates = [slug ? `edutech-admissions_${slug}` : null, 'edutech-admissions'].filter(Boolean) as string[]
    let cleared = false
    for (const key of keyCandidates) {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      const students = parsed?.state?.students
      if (Array.isArray(students)) {
        const s = students.find((item: any) => item.id === studentId)
        if (s && s.photo) {
          s.photo = ''
          localStorage.setItem(key, JSON.stringify(parsed))
          cleared = true
        }
      }
    }
    return cleared
  } catch { /* ignore */ }
  return false
}

function setStudentPhoto(slug: string, studentId: string, dataUrl: string): boolean {
  try {
    const keyCandidates = [slug ? `edutech-admissions_${slug}` : null, 'edutech-admissions'].filter(Boolean) as string[]
    let updated = false
    for (const key of keyCandidates) {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      const students = parsed?.state?.students
      if (Array.isArray(students)) {
        const s = students.find((item: any) => item.id === studentId)
        if (s && s.photo !== dataUrl) {
          s.photo = dataUrl
          localStorage.setItem(key, JSON.stringify(parsed))
          updated = true
        }
      }
    }
    return updated
  } catch { /* ignore */ }
  return false
}

const exportedImageHashCache = new Map<string, string>()

function getImageSignature(dataUrl: string): string {
  const len = dataUrl.length
  return `${len}:${dataUrl.slice(0, 32)}:${dataUrl.slice(-32)}`
}

export function clearExportedImageCache(): void {
  exportedImageHashCache.clear()
}

async function exportStoreImages(slug: string, keyOrPath: string, json: string): Promise<void> {
  if (!handle) return
  try {
    const parsed = JSON.parse(json)
    const state = parsed?.state ?? parsed
    if (!state) return

    // 1. edutech-classes_{slug} or {slug}/classes.json
    if (keyOrPath.includes('classes')) {
      const inst = state.institution
      if (inst) {
        if (typeof inst.logo === 'string' && inst.logo.startsWith('data:')) {
          const sigKey = `${slug}_logo`
          const sig = getImageSignature(inst.logo)
          if (exportedImageHashCache.get(sigKey) !== sig) {
            const img = dataUrlToUint8Array(inst.logo)
            if (img) {
              const imgPath = `${slug}/images/logo.${img.ext}`
              await writeBinaryFile(handle, imgPath, img.bytes)
              knownVaultFiles.add(imgPath)
              ownWriteAt.set(imgPath, Date.now())

              const rootImgPath = `images/logo.${img.ext}`
              await writeBinaryFile(handle, rootImgPath, img.bytes)
              knownVaultFiles.add(rootImgPath)
              ownWriteAt.set(rootImgPath, Date.now())

              exportedImageHashCache.set(sigKey, sig)
            }
          }
        }
        if (typeof inst.banner === 'string' && inst.banner.startsWith('data:')) {
          const sigKey = `${slug}_banner`
          const sig = getImageSignature(inst.banner)
          if (exportedImageHashCache.get(sigKey) !== sig) {
            const img = dataUrlToUint8Array(inst.banner)
            if (img) {
              const imgPath = `${slug}/images/banner.${img.ext}`
              await writeBinaryFile(handle, imgPath, img.bytes)
              knownVaultFiles.add(imgPath)
              ownWriteAt.set(imgPath, Date.now())

              const rootImgPath = `images/banner.${img.ext}`
              await writeBinaryFile(handle, rootImgPath, img.bytes)
              knownVaultFiles.add(rootImgPath)
              ownWriteAt.set(rootImgPath, Date.now())

              exportedImageHashCache.set(sigKey, sig)
            }
          }
        }
      }
    }

    // 2. edutech-teachers_{slug} or {slug}/teachers.json
    if (keyOrPath.includes('teachers')) {
      const teachers = state.teachers
      if (Array.isArray(teachers)) {
        for (const t of teachers) {
          if (!t.id) continue
          if (typeof t.photo === 'string' && t.photo.startsWith('data:')) {
            const sigKey = `${slug}_tch_${t.id}_photo`
            const sig = getImageSignature(t.photo)
            if (exportedImageHashCache.get(sigKey) !== sig) {
              const img = dataUrlToUint8Array(t.photo)
              if (img) {
                const imgPath = `${slug}/images/teachers/${t.id}_photo.${img.ext}`
                await writeBinaryFile(handle, imgPath, img.bytes)
                knownVaultFiles.add(imgPath)
                ownWriteAt.set(imgPath, Date.now())

                const directPath = `${slug}/images/teachers/${t.id}.${img.ext}`
                await writeBinaryFile(handle, directPath, img.bytes)
                knownVaultFiles.add(directPath)
                ownWriteAt.set(directPath, Date.now())

                const rootImgPath = `images/teachers/${t.id}_photo.${img.ext}`
                await writeBinaryFile(handle, rootImgPath, img.bytes)
                knownVaultFiles.add(rootImgPath)
                ownWriteAt.set(rootImgPath, Date.now())

                const rootDirectPath = `images/teachers/${t.id}.${img.ext}`
                await writeBinaryFile(handle, rootDirectPath, img.bytes)
                knownVaultFiles.add(rootDirectPath)
                ownWriteAt.set(rootDirectPath, Date.now())

                exportedImageHashCache.set(sigKey, sig)
              }
            }
          }
          if (typeof t.signature === 'string' && t.signature.startsWith('data:')) {
            const sigKey = `${slug}_tch_${t.id}_sig`
            const sig = getImageSignature(t.signature)
            if (exportedImageHashCache.get(sigKey) !== sig) {
              const img = dataUrlToUint8Array(t.signature)
              if (img) {
                const imgPath = `${slug}/images/teachers/${t.id}_signature.${img.ext}`
                await writeBinaryFile(handle, imgPath, img.bytes)
                knownVaultFiles.add(imgPath)
                ownWriteAt.set(imgPath, Date.now())

                const rootSigPath = `images/teachers/${t.id}_signature.${img.ext}`
                await writeBinaryFile(handle, rootSigPath, img.bytes)
                knownVaultFiles.add(rootSigPath)
                ownWriteAt.set(rootSigPath, Date.now())

                exportedImageHashCache.set(sigKey, sig)
              }
            }
          }
        }
      }
    }

    // 3. edutech-admissions_{slug} or {slug}/admissions.json or {slug}/students.json
    if (keyOrPath.includes('admissions') || keyOrPath.includes('students')) {
      const students = state.students
      if (Array.isArray(students)) {
        for (const s of students) {
          if (!s.id) continue
          if (typeof s.photo === 'string' && s.photo.startsWith('data:')) {
            const sigKey = `${slug}_stu_${s.id}_photo`
            const sig = getImageSignature(s.photo)
            if (exportedImageHashCache.get(sigKey) !== sig) {
              const img = dataUrlToUint8Array(s.photo)
              if (img) {
                const imgPath = `${slug}/images/students/${s.id}_photo.${img.ext}`
                await writeBinaryFile(handle, imgPath, img.bytes)
                knownVaultFiles.add(imgPath)
                ownWriteAt.set(imgPath, Date.now())

                const directPath = `${slug}/images/students/${s.id}.${img.ext}`
                await writeBinaryFile(handle, directPath, img.bytes)
                knownVaultFiles.add(directPath)
                ownWriteAt.set(directPath, Date.now())

                exportedImageHashCache.set(sigKey, sig)
              }
            }
          }
        }
      }
    }
  } catch {
    /* JSON parse or write error — continue */
  }
}

// ---------------------------------------------------------------------------
// Hydration: folder files → localStorage → live stores
// ---------------------------------------------------------------------------

function getDomainSlot(path: string): string {
  if (path.includes('/users/')) return path
  const baseName = (path.split('/').pop() || path).toLowerCase()
  if (baseName === 'admissions.json') return 'students.json'
  if (baseName === 'staff.json') return 'teachers.json'
  if (baseName === 'expense_categories.json' || baseName === 'expense_entries.json') return 'expenses.json'
  if (baseName === 'submissions.json') return 'assignments.json'
  return baseName
}

function getTwinPaths(path: string, slug: string): string[] {
  const parts = path.split('/')
  const baseName = parts[parts.length - 1]
  const isRoot = parts.length === 1

  const twins: string[] = []
  if (isRoot) {
    twins.push(`${slug}/${baseName}`)
    if (baseName === 'students.json') twins.push(`${slug}/admissions.json`)
  } else if (parts.length === 2 && parts[0] === slug) {
    twins.push(baseName)
    if (baseName === 'admissions.json') {
      twins.push('students.json')
      twins.push(`${slug}/students.json`)
    } else if (baseName === 'students.json') {
      twins.push(`${slug}/admissions.json`)
    }
  }
  return twins.filter((t) => t !== path)
}

async function resolveSlug(files: VaultFileInfo[]): Promise<string> {
  const explicit = currentSlug()
  if (explicit) return explicit

  if (handle) {
    // 1. Look for tenant directory names in files (e.g. "demo/teachers.json")
    for (const file of files) {
      const parts = file.path.split('/')
      if (parts.length >= 2) {
        const top = parts[0]
        if (top && !['images', 'users', 'backups'].includes(top)) {
          try {
            sessionStorage.setItem('edutech_inst_slug', top)
            localStorage.setItem('edutech_inst_slug', top)
          } catch { /* ignore */ }
          return top
        }
      }
    }

    // 2. Look for institution/classes json files to extract slug
    for (const file of files) {
      if (file.path === 'classes.json' || file.path.endsWith('/classes.json') || file.path === 'institution.json' || file.path.endsWith('/institution.json')) {
        try {
          const text = await readTextFile(handle, file.path)
          if (text) {
            const parsed = JSON.parse(text)
            const state = parsed?.state ?? parsed
            const foundSlug = state?.institution?.slug || state?.institution?.subdomain || parsed?.slug || parsed?.subdomain
            if (typeof foundSlug === 'string' && foundSlug.trim()) {
              const trimmed = foundSlug.trim()
              try {
                sessionStorage.setItem('edutech_inst_slug', trimmed)
                localStorage.setItem('edutech_inst_slug', trimmed)
              } catch { /* ignore */ }
              return trimmed
            }
          }
        } catch { /* ignore */ }
      }
    }
  }

  // 3. Fallback to 'demo' default institution
  const fallback = 'demo'
  try {
    sessionStorage.setItem('edutech_inst_slug', fallback)
    localStorage.setItem('edutech_inst_slug', fallback)
  } catch { /* ignore */ }
  return fallback
}

async function hydrateFromVault(): Promise<number> {
  if (!handle) return 0
  const files = await listAllVaultFiles(handle)
  const slug = await resolveSlug(files)

  let applied = 0

  // 1. Check for bundle file first (backup.json or {slug}/backup.json)
  for (const file of files) {
    if (isBackupBundlePath(file.path)) {
      const text = await readTextFile(handle, file.path)
      if (text) {
        try {
          const parsedBundle = JSON.parse(text)
          if (parsedBundle?.stores) {
            for (const [sBase, sVal] of Object.entries(parsedBundle.stores)) {
              const sKey = sBase.endsWith(`_${slug}`) ? sBase : `${sBase}_${slug}`
              if (deferredWrites.has(sKey) || getPreInitPendingWrites().has(sKey) || hasRecentLocalWrite(sKey, RECENT_LOCAL_WRITE_PROTECT_MS)) continue
              const norm = normalizeVaultJsonForStore(sKey, JSON.stringify(sVal), localStorage.getItem(sKey), file.path)
              localStorage.setItem(sKey, norm)
              applied++
            }
          }
        } catch { /* ignore */ }
      }
    }
  }

  // 2. Load all JSON store files, grouped by domain slot so that duplicate twin
  // files (e.g. root teachers.json vs {slug}/teachers.json) are deduplicated safely.
  // Files with non-empty items ALWAYS take priority over empty files, and within
  // the same fullness, the most recently edited file wins.
  const jsonGroups = new Map<string, VaultFileInfo[]>()
  for (const file of files) {
    if (!file.path.endsWith('.json') || isBackupBundlePath(file.path)) continue
    const key = vaultPathToKey(file.path, { slug, userId: currentUserId() })
    if (!key) continue
    const slot = getDomainSlot(file.path)
    const existing = jsonGroups.get(slot) || []
    existing.push(file)
    jsonGroups.set(slot, existing)
  }

  // Load primary store files first so individual slice files cleanly overlay on top
  const PRIMARY_SLOTS = new Set(['teachers.json', 'classes.json', 'students.json', 'admissions.json', 'fees.json', 'store.json', 'transport.json', 'hostel.json', 'others-income.json', 'expenses.json', 'assignments.json', 'notifications.json', 'notices.json'])
  const sortedEntries = Array.from(jsonGroups.entries()).sort(([slotA], [slotB]) => {
    const isPriA = PRIMARY_SLOTS.has(slotA) ? 0 : 1
    const isPriB = PRIMARY_SLOTS.has(slotB) ? 0 : 1
    return isPriA - isPriB
  })

  for (const [, group] of sortedEntries) {
    // Read text and item counts for each candidate in group
    const details = await Promise.all(
      group.map(async (file) => {
        const text = await readTextFile(handle!, file.path)
        let count = -1
        let valid = false
        if (text !== null) {
          try {
            JSON.parse(text) // validate — never load a hand-broken file
            valid = true
            count = getItemCount(text)
          } catch {
            valid = false
          }
        }
        return { file, text, count, valid }
      })
    )

    const validFiles = details.filter((d) => d.valid && d.text !== null)
    if (validFiles.length === 0) continue

    // Non-empty files (count > 0) ALWAYS beat empty files (count === 0).
    // Among files with the same fullness, most recently edited file wins.
    validFiles.sort((a, b) => {
      const aHas = a.count > 0 ? 1 : 0
      const bHas = b.count > 0 ? 1 : 0
      if (aHas !== bHas) return bHas - aHas
      return (b.file.lastModified || 0) - (a.file.lastModified || 0)
    })

    const winner = validFiles[0]
    const key = vaultPathToKey(winner.file.path, { slug, userId: currentUserId() })
    if (!key) continue

    const targetPath = keyToVaultPath(key, slug)
    const hasUnsyncedLocalWrite =
      deferredWrites.has(key) ||
      getPreInitPendingWrites().has(key) ||
      hasRecentLocalWrite(key, RECENT_LOCAL_WRITE_PROTECT_MS) ||
      Boolean(targetPath && pendingWrites.has(targetPath))

    if (hasUnsyncedLocalWrite) {
      fileMtimeCache.set(winner.file.path, winner.file.lastModified)
      knownVaultFiles.add(winner.file.path)
      continue
    }

    const normalized = normalizeVaultJsonForStore(key, winner.text!, localStorage.getItem(key), winner.file.path)
    localStorage.setItem(key, normalized)
    cacheFileContent(winner.file.path, compactJson(winner.text!))
    fileMtimeCache.set(winner.file.path, winner.file.lastModified)
    knownVaultFiles.add(winner.file.path)
    applied++

    // Sync winner's text to older twin files in the group so they don't stay stale on disk.
    // Safeguard: An empty winner must NEVER overwrite a non-empty loser.
    for (let i = 1; i < validFiles.length; i++) {
      const loser = validFiles[i]
      if (winner.count === 0 && loser.count > 0) continue
      try {
        await writeTextFile(handle!, loser.file.path, winner.text!)
        cacheFileContent(loser.file.path, compactJson(winner.text!))
        fileMtimeCache.delete(loser.file.path)
        ownWriteAt.set(loser.file.path, Date.now())
        knownVaultFiles.add(loser.file.path)
      } catch {
        /* ignore */
      }
    }
  }

  // 3. Load any standalone image files found in the vault
  for (const file of files) {
    const imgTarget = parseVaultImagePath(file.path, slug)
    if (!imgTarget) continue
    const bytes = await readBinaryFile(handle, file.path)
    if (!bytes || bytes.byteLength === 0) continue
    const mime = mimeFromExt(imgTarget.ext)
    const dataUrl = uint8ArrayToDataUrl(bytes, mime)
    fileMtimeCache.set(file.path, file.lastModified)
    knownVaultFiles.add(file.path)

    if (imgTarget.type === 'logo') {
      if (setInstitutionImage(slug, 'logo', dataUrl)) applied++
    } else if (imgTarget.type === 'banner') {
      if (setInstitutionImage(slug, 'banner', dataUrl)) applied++
    } else if (imgTarget.type === 'teacher_photo') {
      if (setTeacherImage(slug, imgTarget.id, 'photo', dataUrl)) applied++
    } else if (imgTarget.type === 'teacher_signature') {
      if (setTeacherImage(slug, imgTarget.id, 'signature', dataUrl)) applied++
    } else if (imgTarget.type === 'student_photo') {
      if (setStudentPhoto(slug, imgTarget.id, dataUrl)) applied++
    }
  }

  // 4. Restore permanent config & Telegram connection from disk files
  try {
    const diskConfig = await loadPermanentConfigFromVaultHandle(handle, slug)
    if (diskConfig) {
      if (diskConfig.telegramBackup && (diskConfig.telegramBackup.botToken || diskConfig.telegramBackup.chatId)) {
        await savePermanentTelegramConfig(diskConfig.telegramBackup)
      }
      if (diskConfig.storageMode) {
        await savePermanentStorageMode(diskConfig.storageMode, diskConfig.serverUrl, diskConfig.folderName)
      }
      applyPermanentConfigToStores()
      applied++
    }
  } catch {
    /* ignore */
  }

  isVaultHydrated = true
  if (applied > 0) requestStoreReload()
  const preInit = getPreInitPendingWrites()
  if (preInit.size > 0) {
    const entries = Array.from(preInit.entries())
    preInit.clear()
    for (const [pKey, pVal] of entries) {
      const latestJson = localStorage.getItem(pKey) || pVal.json
      handleStoreWrite(pKey, latestJson)
    }
  }
  if (deferredWrites.size > 0) {
    const pendingEntries = Array.from(deferredWrites.entries())
    deferredWrites.clear()
    for (const [dKey, dJson] of pendingEntries) {
      const latestJson = localStorage.getItem(dKey) || dJson
      handleStoreWrite(dKey, latestJson)
    }
  }
  return applied
}

// ---------------------------------------------------------------------------
// Seeding & Writing individual clean JSON files
// ---------------------------------------------------------------------------

async function writeVaultFile(subPath: string, content: string): Promise<void> {
  if (!handle) return

  // Skip redundant writes if the file content is already identical
  const compact = compactJson(content)
  if (fileContentCache.get(subPath) === compact) return

  // Safeguard: Never overwrite a non-empty file on disk with an empty domain payload
  // unless this was preceded by an explicit user deletion in the UI within the grace window.
  // This guarantees that hard refresh, page reload, or localStorage clearing CANNOT wipe disk files!
  if (!isRecentExplicitDelete()) {
    const slug = currentSlug() || 'demo'
    const candidatePaths = [subPath, ...getTwinPaths(subPath, slug)]
    for (const candPath of candidatePaths) {
      try {
        const diskText = await readTextFile(handle, candPath)
        if (diskText !== null) {
          const check = shouldBlockDomainOverwrite(subPath, content, diskText)
          if (check.blocked) {
            console.warn(`[vault] Refusing to overwrite non-empty ${candPath} (${check.reason}) with empty state on startup/refresh. Restoring store from disk.`)
            const key = vaultPathToKey(candPath, { slug, userId: currentUserId() }) || vaultPathToKey(subPath, { slug, userId: currentUserId() })
            if (key) {
              const normalized = normalizeVaultJsonForStore(key, diskText, localStorage.getItem(key), candPath)
              localStorage.setItem(key, normalized)
              requestStoreReload()
            }
            return
          }
        }
      } catch {
        /* ignore read check */
      }
    }
  }

  await writeTextFile(handle, subPath, content)
  cacheFileContent(subPath, compactJson(content))
  fileMtimeCache.delete(subPath)
  ownWriteAt.set(subPath, Date.now())
  knownVaultFiles.add(subPath)
}

async function syncIndividualDomainFiles(slug: string, path: string, rawJson: string): Promise<void> {
  const isTeachers = (slug && path === `${slug}/teachers.json`) || path === 'teachers.json' || path.endsWith('/teachers.json')
  if (isTeachers) {
    await writeVaultFile('teachers.json', prettifyJson(rawJson))
    if (slug && path !== `${slug}/teachers.json`) {
      await writeVaultFile(`${slug}/teachers.json`, prettifyJson(rawJson))
    }
    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed

      const teachers = state.teachers ?? []
      if (teachers.length > 0 || isRecentExplicitDelete()) {
        const teachersPretty = JSON.stringify(teachers, null, 2)
        if (slug) await writeVaultFile(`${slug}/staff.json`, teachersPretty)
        await writeVaultFile('staff.json', teachersPretty)
      }

      const departments = state.departments ?? []
      if (departments.length > 0 || isRecentExplicitDelete()) {
        const deptsPretty = JSON.stringify(departments, null, 2)
        if (slug) await writeVaultFile(`${slug}/departments.json`, deptsPretty)
        await writeVaultFile('departments.json', deptsPretty)
      }

      const subjects = state.subjects ?? []
      if (subjects.length > 0 || isRecentExplicitDelete()) {
        const subjectsPretty = JSON.stringify(subjects, null, 2)
        if (slug) await writeVaultFile(`${slug}/subjects.json`, subjectsPretty)
        await writeVaultFile('subjects.json', subjectsPretty)
      }

      const designations = state.designations ?? []
      if (designations.length > 0 || isRecentExplicitDelete()) {
        const designationsPretty = JSON.stringify(designations, null, 2)
        if (slug) await writeVaultFile(`${slug}/designations.json`, designationsPretty)
        await writeVaultFile('designations.json', designationsPretty)
      }
    } catch { /* ignore */ }
  }

  const isAdmissions = (slug && path === `${slug}/admissions.json`) || path === 'admissions.json' || path.endsWith('/admissions.json')
  if (isAdmissions) {
    if (path !== 'admissions.json') {
      await writeVaultFile('admissions.json', prettifyJson(rawJson))
    }
    if (slug && path !== `${slug}/admissions.json`) {
      await writeVaultFile(`${slug}/admissions.json`, prettifyJson(rawJson))
    }
    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed
      const students = state.students ?? []
      if (students.length > 0 || isRecentExplicitDelete()) {
        const studentsPretty = JSON.stringify(students, null, 2)
        if (slug) await writeVaultFile(`${slug}/students.json`, studentsPretty)
        await writeVaultFile('students.json', studentsPretty)
      }
    } catch {
      if (slug) await writeVaultFile(`${slug}/students.json`, prettifyJson(rawJson))
      await writeVaultFile('students.json', prettifyJson(rawJson))
    }
  }

  if (path === `${slug}/classes.json` || path === 'classes.json' || path.endsWith('/classes.json')) {
    await writeVaultFile('classes.json', prettifyJson(rawJson))
    if (slug && path !== `${slug}/classes.json`) {
      await writeVaultFile(`${slug}/classes.json`, prettifyJson(rawJson))
    }

    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed

      // 1. routines.json
      const routines = state.routines ?? []
      if (routines.length > 0 || isRecentExplicitDelete()) {
        const routinesPretty = JSON.stringify(routines, null, 2)
        if (slug) await writeVaultFile(`${slug}/routines.json`, routinesPretty)
        await writeVaultFile('routines.json', routinesPretty)
      }

      // 2. sections.json
      const classes = state.classes ?? []
      const sections = classes.flatMap((c: any) =>
        (c.sections || []).map((s: any) => ({
          classId: c.id,
          className: c.name,
          ...s,
          subjectIds: Array.isArray(s.subjectIds) ? s.subjectIds : (Array.isArray(s.subjects) ? s.subjects : []),
        }))
      )
      if (sections.length > 0 || isRecentExplicitDelete()) {
        const sectionsPretty = JSON.stringify(sections, null, 2)
        if (slug) await writeVaultFile(`${slug}/sections.json`, sectionsPretty)
        await writeVaultFile('sections.json', sectionsPretty)
      }

      // 3. institution.json
      if (state.institution) {
        const instPretty = JSON.stringify(state.institution, null, 2)
        if (slug) await writeVaultFile(`${slug}/institution.json`, instPretty)
        await writeVaultFile('institution.json', instPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/fees.json`) {
    await writeVaultFile('fees.json', prettifyJson(rawJson))

    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed

      // 1. fee_structures.json
      const structures = state.structures ?? []
      if (structures.length > 0 || isRecentExplicitDelete()) {
        const structPretty = JSON.stringify(structures, null, 2)
        await writeVaultFile(`${slug}/fee_structures.json`, structPretty)
        await writeVaultFile('fee_structures.json', structPretty)
      }

      // 2. payments.json
      const payments = state.payments ?? []
      if (payments.length > 0 || isRecentExplicitDelete()) {
        const paymentsPretty = JSON.stringify(payments, null, 2)
        await writeVaultFile(`${slug}/payments.json`, paymentsPretty)
        await writeVaultFile('payments.json', paymentsPretty)
      }

      // 3. waivers.json
      const waivers = state.waiverEntries ?? state.waivers ?? []
      if (waivers.length > 0 || isRecentExplicitDelete()) {
        const waiversPretty = JSON.stringify(waivers, null, 2)
        await writeVaultFile(`${slug}/waivers.json`, waiversPretty)
        await writeVaultFile('waivers.json', waiversPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/store.json`) {
    await writeVaultFile('store.json', prettifyJson(rawJson))

    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed

      // 1. products.json
      const products = state.products ?? []
      if (products.length > 0 || isRecentExplicitDelete()) {
        const prodPretty = JSON.stringify(products, null, 2)
        await writeVaultFile(`${slug}/products.json`, prodPretty)
        await writeVaultFile('products.json', prodPretty)
      }

      // 2. categories.json
      const categories = state.categories ?? []
      if (categories.length > 0 || isRecentExplicitDelete()) {
        const catPretty = JSON.stringify(categories, null, 2)
        await writeVaultFile(`${slug}/categories.json`, catPretty)
        await writeVaultFile('categories.json', catPretty)
      }

      // 3. sales.json
      const sales = state.sales ?? []
      if (sales.length > 0 || isRecentExplicitDelete()) {
        const salesPretty = JSON.stringify(sales, null, 2)
        await writeVaultFile(`${slug}/sales.json`, salesPretty)
        await writeVaultFile('sales.json', salesPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/transport.json`) {
    await writeVaultFile('transport.json', prettifyJson(rawJson))

    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed

      // 1. vehicles.json
      const vehicles = state.vehicles ?? []
      if (vehicles.length > 0 || isRecentExplicitDelete()) {
        const vPretty = JSON.stringify(vehicles, null, 2)
        await writeVaultFile(`${slug}/vehicles.json`, vPretty)
        await writeVaultFile('vehicles.json', vPretty)
      }

      // 2. routes.json
      const routes = state.routes ?? []
      if (routes.length > 0 || isRecentExplicitDelete()) {
        const rPretty = JSON.stringify(routes, null, 2)
        await writeVaultFile(`${slug}/routes.json`, rPretty)
        await writeVaultFile('routes.json', rPretty)
      }

      // 3. transport_assignments.json
      const assignments = state.assignments ?? []
      if (assignments.length > 0 || isRecentExplicitDelete()) {
        const aPretty = JSON.stringify(assignments, null, 2)
        await writeVaultFile(`${slug}/transport_assignments.json`, aPretty)
        await writeVaultFile('transport_assignments.json', aPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/hostel.json`) {
    await writeVaultFile('hostel.json', prettifyJson(rawJson))

    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed

      // 1. rooms.json
      const rooms = state.rooms ?? []
      if (rooms.length > 0 || isRecentExplicitDelete()) {
        const rPretty = JSON.stringify(rooms, null, 2)
        await writeVaultFile(`${slug}/rooms.json`, rPretty)
        await writeVaultFile('rooms.json', rPretty)
      }

      // 2. hostel_assignments.json
      const assignments = state.assignments ?? []
      if (assignments.length > 0 || isRecentExplicitDelete()) {
        const aPretty = JSON.stringify(assignments, null, 2)
        await writeVaultFile(`${slug}/hostel_assignments.json`, aPretty)
        await writeVaultFile('hostel_assignments.json', aPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/others-income.json`) {
    await writeVaultFile('others-income.json', prettifyJson(rawJson))

    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed

      // 1. others_income_categories.json
      const categories = state.categories ?? []
      if (categories.length > 0 || isRecentExplicitDelete()) {
        const cPretty = JSON.stringify(categories, null, 2)
        await writeVaultFile(`${slug}/others_income_categories.json`, cPretty)
        await writeVaultFile('others_income_categories.json', cPretty)
      }

      // 2. others_income_assignments.json
      const assignments = state.assignments ?? []
      if (assignments.length > 0 || isRecentExplicitDelete()) {
        const aPretty = JSON.stringify(assignments, null, 2)
        await writeVaultFile(`${slug}/others_income_assignments.json`, aPretty)
        await writeVaultFile('others_income_assignments.json', aPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/expenses.json`) {
    await writeVaultFile('expenses.json', prettifyJson(rawJson))

    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed

      // 1. expense_categories.json
      const categories = state.categories ?? []
      if (categories.length > 0 || isRecentExplicitDelete()) {
        const cPretty = JSON.stringify(categories, null, 2)
        await writeVaultFile(`${slug}/expense_categories.json`, cPretty)
        await writeVaultFile('expense_categories.json', cPretty)
      }

      // 2. expense_entries.json
      const expenses = state.expenses ?? []
      if (expenses.length > 0 || isRecentExplicitDelete()) {
        const ePretty = JSON.stringify(expenses, null, 2)
        await writeVaultFile(`${slug}/expense_entries.json`, ePretty)
        await writeVaultFile('expense_entries.json', ePretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/notifications.json`) {
    await writeVaultFile('notifications.json', prettifyJson(rawJson))

    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed
      const notifications = state.notifications ?? []
      if (notifications.length > 0 || isRecentExplicitDelete()) {
        const nPretty = JSON.stringify(notifications, null, 2)
        await writeVaultFile(`${slug}/notifications.json`, nPretty)
        await writeVaultFile('notifications.json', nPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/hr.json`) {
    await writeVaultFile('hr.json', prettifyJson(rawJson))

    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed

      // 1. hr_facilities.json / facilities.json
      const facilities = state.facilities ?? []
      if (facilities.length > 0 || isRecentExplicitDelete()) {
        const fPretty = JSON.stringify(facilities, null, 2)
        await writeVaultFile(`${slug}/hr_facilities.json`, fPretty)
        await writeVaultFile('hr_facilities.json', fPretty)
        await writeVaultFile(`${slug}/facilities.json`, fPretty)
        await writeVaultFile('facilities.json', fPretty)
      }

      // 2. hr_increments.json / increments.json
      const increments = state.increments ?? []
      if (increments.length > 0 || isRecentExplicitDelete()) {
        const iPretty = JSON.stringify(increments, null, 2)
        await writeVaultFile(`${slug}/hr_increments.json`, iPretty)
        await writeVaultFile('hr_increments.json', iPretty)
        await writeVaultFile(`${slug}/increments.json`, iPretty)
        await writeVaultFile('increments.json', iPretty)
      }

      // 3. hr_bonuses.json / bonuses.json
      const bonuses = state.bonuses ?? []
      if (bonuses.length > 0 || isRecentExplicitDelete()) {
        const bPretty = JSON.stringify(bonuses, null, 2)
        await writeVaultFile(`${slug}/hr_bonuses.json`, bPretty)
        await writeVaultFile('hr_bonuses.json', bPretty)
        await writeVaultFile(`${slug}/bonuses.json`, bPretty)
        await writeVaultFile('bonuses.json', bPretty)
      }

      // 4. hr_promotions.json / promotions.json
      const promotions = state.promotions ?? []
      if (promotions.length > 0 || isRecentExplicitDelete()) {
        const pPretty = JSON.stringify(promotions, null, 2)
        await writeVaultFile(`${slug}/hr_promotions.json`, pPretty)
        await writeVaultFile('hr_promotions.json', pPretty)
        await writeVaultFile(`${slug}/promotions.json`, pPretty)
        await writeVaultFile('promotions.json', pPretty)
      }

      // 5. hr_funds.json / funds.json
      const funds = state.funds ?? []
      if (funds.length > 0 || isRecentExplicitDelete()) {
        const fPretty = JSON.stringify(funds, null, 2)
        await writeVaultFile(`${slug}/hr_funds.json`, fPretty)
        await writeVaultFile('hr_funds.json', fPretty)
        await writeVaultFile(`${slug}/funds.json`, fPretty)
        await writeVaultFile('funds.json', fPretty)
      }

      // 6. hr_teacher_facilities.json / teacher_facilities.json
      const teacherFacilities = state.teacherFacilities ?? []
      if (teacherFacilities.length > 0 || isRecentExplicitDelete()) {
        const tfPretty = JSON.stringify(teacherFacilities, null, 2)
        await writeVaultFile(`${slug}/hr_teacher_facilities.json`, tfPretty)
        await writeVaultFile('hr_teacher_facilities.json', tfPretty)
        await writeVaultFile(`${slug}/teacher_facilities.json`, tfPretty)
        await writeVaultFile('teacher_facilities.json', tfPretty)
      }

      // 7. hr_salary_configs.json / monthly_salary_configs.json / salary_configs.json / payroll.json
      const monthlySalaryConfigs = state.monthlySalaryConfigs ?? []
      if (monthlySalaryConfigs.length > 0 || isRecentExplicitDelete()) {
        const scPretty = JSON.stringify(monthlySalaryConfigs, null, 2)
        await writeVaultFile(`${slug}/hr_salary_configs.json`, scPretty)
        await writeVaultFile('hr_salary_configs.json', scPretty)
        await writeVaultFile(`${slug}/monthly_salary_configs.json`, scPretty)
        await writeVaultFile('monthly_salary_configs.json', scPretty)
        await writeVaultFile(`${slug}/salary_configs.json`, scPretty)
        await writeVaultFile('salary_configs.json', scPretty)
        await writeVaultFile(`${slug}/payroll.json`, scPretty)
        await writeVaultFile('payroll.json', scPretty)
      }

      // 8. hr_recommendations.json / recommendations.json
      const recommendations = state.recommendations ?? []
      if (recommendations.length > 0 || isRecentExplicitDelete()) {
        const rPretty = JSON.stringify(recommendations, null, 2)
        await writeVaultFile(`${slug}/hr_recommendations.json`, rPretty)
        await writeVaultFile('hr_recommendations.json', rPretty)
        await writeVaultFile(`${slug}/recommendations.json`, rPretty)
        await writeVaultFile('recommendations.json', rPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/exams.json`) {
    await writeVaultFile('exams.json', prettifyJson(rawJson))

    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed

      // 1. exam_configs.json
      const configs = state.examConfigs ?? []
      if (configs.length > 0 || isRecentExplicitDelete()) {
        const cPretty = JSON.stringify(configs, null, 2)
        await writeVaultFile(`${slug}/exam_configs.json`, cPretty)
        await writeVaultFile('exam_configs.json', cPretty)
      }

      // 2. student_marks.json
      const marks = state.studentMarks ?? []
      if (marks.length > 0 || isRecentExplicitDelete()) {
        const mPretty = JSON.stringify(marks, null, 2)
        await writeVaultFile(`${slug}/student_marks.json`, mPretty)
        await writeVaultFile('student_marks.json', mPretty)
      }

      // 3. exam_routines.json
      const routines = state.routines ?? []
      if (routines.length > 0 || isRecentExplicitDelete()) {
        const rPretty = JSON.stringify(routines, null, 2)
        await writeVaultFile(`${slug}/exam_routines.json`, rPretty)
        await writeVaultFile('exam_routines.json', rPretty)
      }

      // 4. subject_mark_configs.json
      const subMarkConfigs = state.subjectMarkConfigs ?? []
      if (subMarkConfigs.length > 0 || isRecentExplicitDelete()) {
        const smcPretty = JSON.stringify(subMarkConfigs, null, 2)
        await writeVaultFile(`${slug}/subject_mark_configs.json`, smcPretty)
        await writeVaultFile('subject_mark_configs.json', smcPretty)
      }

      // 5. exam_rooms.json
      const rooms = state.rooms ?? []
      if (rooms.length > 0 || isRecentExplicitDelete()) {
        const rmPretty = JSON.stringify(rooms, null, 2)
        await writeVaultFile(`${slug}/exam_rooms.json`, rmPretty)
        await writeVaultFile('exam_rooms.json', rmPretty)
      }

      // 6. exam_seat_plans.json
      const seatPlans = state.seatPlans ?? []
      if (seatPlans.length > 0 || isRecentExplicitDelete()) {
        const spPretty = JSON.stringify(seatPlans, null, 2)
        await writeVaultFile(`${slug}/exam_seat_plans.json`, spPretty)
        await writeVaultFile('exam_seat_plans.json', spPretty)
      }

      // 7. exam_invigilators.json
      const invigilators = state.invigilators ?? []
      if (invigilators.length > 0 || isRecentExplicitDelete()) {
        const invPretty = JSON.stringify(invigilators, null, 2)
        await writeVaultFile(`${slug}/exam_invigilators.json`, invPretty)
        await writeVaultFile('exam_invigilators.json', invPretty)
      }

      // 8. exam_attendances.json
      const attendances = state.attendances ?? []
      if (attendances.length > 0 || isRecentExplicitDelete()) {
        const attPretty = JSON.stringify(attendances, null, 2)
        await writeVaultFile(`${slug}/exam_attendances.json`, attPretty)
        await writeVaultFile('exam_attendances.json', attPretty)
      }

      // 9. marksheet_configs.json
      const marksheetConfigs = state.marksheetConfigs ?? []
      if (marksheetConfigs.length > 0 || isRecentExplicitDelete()) {
        const mcPretty = JSON.stringify(marksheetConfigs, null, 2)
        await writeVaultFile(`${slug}/marksheet_configs.json`, mcPretty)
        await writeVaultFile('marksheet_configs.json', mcPretty)
      }

      // 10. grade_scales.json
      const gradeScales = state.gradeScales ?? []
      if (gradeScales.length > 0 || isRecentExplicitDelete()) {
        const gsPretty = JSON.stringify(gradeScales, null, 2)
        await writeVaultFile(`${slug}/grade_scales.json`, gsPretty)
        await writeVaultFile('grade_scales.json', gsPretty)
      }

      // 11. student_promotions.json
      const promotions = state.promotions ?? []
      if (promotions.length > 0 || isRecentExplicitDelete()) {
        const pPretty = JSON.stringify(promotions, null, 2)
        await writeVaultFile(`${slug}/student_promotions.json`, pPretty)
        await writeVaultFile('student_promotions.json', pPretty)
      }

      // 12. cumulative_sheets.json
      const cumulativeSheets = state.cumulativeSheets ?? []
      if (cumulativeSheets.length > 0 || isRecentExplicitDelete()) {
        const csPretty = JSON.stringify(cumulativeSheets, null, 2)
        await writeVaultFile(`${slug}/cumulative_sheets.json`, csPretty)
        await writeVaultFile('cumulative_sheets.json', csPretty)
      }

      // 13. mark_adjustments.json
      const markAdjustments = state.markAdjustments ?? []
      if (markAdjustments.length > 0 || isRecentExplicitDelete()) {
        const maPretty = JSON.stringify(markAdjustments, null, 2)
        await writeVaultFile(`${slug}/mark_adjustments.json`, maPretty)
        await writeVaultFile('mark_adjustments.json', maPretty)
      }

      // 14. omr_templates.json
      const omrTemplates = state.omrTemplates ?? []
      if (omrTemplates.length > 0 || isRecentExplicitDelete()) {
        const otPretty = JSON.stringify(omrTemplates, null, 2)
        await writeVaultFile(`${slug}/omr_templates.json`, otPretty)
        await writeVaultFile('omr_templates.json', otPretty)
      }

      // 15. omr_configs.json
      const omrConfigs = state.omrConfigs ?? []
      if (omrConfigs.length > 0 || isRecentExplicitDelete()) {
        const ocPretty = JSON.stringify(omrConfigs, null, 2)
        await writeVaultFile(`${slug}/omr_configs.json`, ocPretty)
        await writeVaultFile('omr_configs.json', ocPretty)
      }

      // 16. extra_marks.json
      const extraMarks = state.extraMarks ?? []
      if (extraMarks.length > 0 || isRecentExplicitDelete()) {
        const emPretty = JSON.stringify(extraMarks, null, 2)
        await writeVaultFile(`${slug}/extra_marks.json`, emPretty)
        await writeVaultFile('extra_marks.json', emPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/syllabus.json`) {
    await writeVaultFile('syllabus.json', prettifyJson(rawJson))
    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed
      const syllabi = state.syllabi ?? (Array.isArray(state) ? state : [])
      if (syllabi.length > 0 || isRecentExplicitDelete()) {
        const sylPretty = JSON.stringify(syllabi, null, 2)
        await writeVaultFile(`${slug}/syllabi.json`, sylPretty)
        await writeVaultFile('syllabi.json', sylPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/assignments.json`) {
    await writeVaultFile('assignments.json', prettifyJson(rawJson))
    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed
      const assignments = state.assignments ?? (Array.isArray(state) ? state : [])
      if (assignments.length > 0 || isRecentExplicitDelete()) {
        const asgPretty = JSON.stringify(assignments, null, 2)
        await writeVaultFile(`${slug}/assignments.json`, asgPretty)
        await writeVaultFile('assignments.json', asgPretty)
      }
      const submissions = state.submissions ?? []
      if (submissions.length > 0 || isRecentExplicitDelete()) {
        const subPretty = JSON.stringify(submissions, null, 2)
        await writeVaultFile(`${slug}/submissions.json`, subPretty)
        await writeVaultFile('submissions.json', subPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/online.json`) {
    await writeVaultFile('online.json', prettifyJson(rawJson))
    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed
      const classes = state.classes ?? (Array.isArray(state) ? state : [])
      if (classes.length > 0 || isRecentExplicitDelete()) {
        const oPretty = JSON.stringify(classes, null, 2)
        await writeVaultFile(`${slug}/online.json`, oPretty)
        await writeVaultFile('online.json', oPretty)
      }
    } catch { /* ignore */ }
  }

  if (path === `${slug}/notices.json` || path === 'notices.json' || path.endsWith('/notices.json')) {
    await writeVaultFile('notices.json', prettifyJson(rawJson))
    if (slug && path !== `${slug}/notices.json`) {
      await writeVaultFile(`${slug}/notices.json`, prettifyJson(rawJson))
    }
  }

  if (path === `${slug}/staff-permissions.json` || path === 'staff-permissions.json') {
    await writeVaultFile('staff-permissions.json', prettifyJson(rawJson))
    if (slug && path !== `${slug}/staff-permissions.json`) {
      await writeVaultFile(`${slug}/staff-permissions.json`, prettifyJson(rawJson))
    }
  }

  if (path.endsWith('/settings.json') || path === 'settings.json') {
    try {
      const parsed = JSON.parse(rawJson)
      const state = parsed?.state ?? parsed
      if (Array.isArray(state?.bookmarks)) {
        const payload = JSON.stringify(
          {
            bookmarks: state.bookmarks,
            updatedAt: typeof state.bookmarksUpdatedAt === 'number' ? state.bookmarksUpdatedAt : Date.now(),
          },
          null,
          2
        )
        const userId = currentUserId()
        if (slug && userId) {
          await writeVaultFile(`${slug}/users/${userId}/bookmarks.json`, payload)
        }
      }
    } catch { /* ignore */ }
  }
}

async function seedVaultFromStorage(): Promise<number> {
  if (!handle) return 0
  if (!isWriteAllowed()) return 0
  const slug = currentSlug()
  if (!slug) return 0

  const userId = currentUserId()
  let seeded = 0
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key || !keyMatchesInstitution(key, slug, userId)) continue
    const path = keyToVaultPath(key, currentSlug())
    const raw = localStorage.getItem(key)
    if (!path || raw === null) continue
    const pretty = prettifyJson(raw)
    await writeVaultFile(path, pretty)
    await syncIndividualDomainFiles(slug, path, raw)
    await exportStoreImages(slug, path, raw)
    seeded++
  }

  // Ensure teacher management domain files are seeded if present in store
  const teacherKey = slug ? `edutech-teachers_${slug}` : 'edutech-teachers'
  if (!localStorage.getItem(teacherKey)) {
    try {
      const { useTeacherStore } = await import('@/store/teacherStore')
      const tState = useTeacherStore.getState()
      if (
        tState &&
        (tState.teachers?.length > 0 ||
          tState.departments?.length > 0 ||
          tState.subjects?.length > 0 ||
          tState.designations?.length > 0)
      ) {
        const raw = JSON.stringify({
          state: {
            teachers: tState.teachers,
            departments: tState.departments,
            subjects: tState.subjects,
            designations: tState.designations,
            attendance: tState.attendance,
            serverSynced: tState.serverSynced,
          },
          version: 3,
        })
        localStorage.setItem(teacherKey, raw)
        const path = keyToVaultPath(teacherKey, slug)
        if (path) {
          await writeVaultFile(path, prettifyJson(raw))
          await syncIndividualDomainFiles(slug, path, raw)
          await exportStoreImages(slug, path, raw)
          seeded++
        }
      }
    } catch {
      /* ignore */
    }
  }

  // Ensure notice domain files are seeded if present in store
  const noticeKey = slug ? `edutech-notices_${slug}` : 'edutech-notices'
  if (!localStorage.getItem(noticeKey)) {
    try {
      const { useNoticeStore } = await import('@/store/noticeStore')
      const nState = useNoticeStore.getState()
      if (nState && nState.notices?.length > 0) {
        const raw = JSON.stringify({
          state: {
            notices: nState.notices,
            categories: nState.categories,
          },
          version: 4,
        })
        localStorage.setItem(noticeKey, raw)
        const path = keyToVaultPath(noticeKey, slug)
        if (path) {
          await writeVaultFile(path, prettifyJson(raw))
          await syncIndividualDomainFiles(slug, path, raw)
          seeded++
        }
      }
    } catch {
      /* ignore */
    }
  }

  // Seed account-scoped navigation bookmarks to disk
  try {
    const appState = useAppStore.getState()
    if (userId && userId !== 'default' && Array.isArray(appState.bookmarks) && appState.bookmarks.length > 0) {
      await writeBookmarksToVaultFolder(
        appState.bookmarks,
        appState.bookmarksUpdatedAt || Date.now(),
        slug,
        userId
      )
    }
    const bmPrefix = `edutech-bookmarks_${slug}_`
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith(bmPrefix)) continue
      const targetUid = k.slice(bmPrefix.length)
      if (!targetUid || targetUid === 'default' || targetUid === 'anon') continue
      const parsed = JSON.parse(localStorage.getItem(k) || '{}')
      const inner = parsed?.state ?? parsed
      if (Array.isArray(inner?.bookmarks)) {
        const payload = JSON.stringify(
          {
            bookmarks: inner.bookmarks,
            updatedAt: typeof inner.updatedAt === 'number' ? inner.updatedAt : Date.now(),
          },
          null,
          2
        )
        await writeVaultFile(`${slug}/users/${targetUid}/bookmarks.json`, payload)
      }
    }
  } catch {
    /* ignore */
  }

  // Seed permanent config and Telegram settings to disk
  try {
    const tgSettings = useAppStore.getState().settings.telegramBackup
    await savePermanentConfigToVaultHandle(
      handle,
      {
        storageMode: 'local_computer',
        folderName: handle.name,
        telegramBackup: tgSettings,
      },
      slug
    )
  } catch {
    /* ignore */
  }

  emit({ lastSyncAt: Date.now() })
  return seeded
}

// ---------------------------------------------------------------------------
// Write-through: store changes → files
// ---------------------------------------------------------------------------

let activatingFromWrite: Promise<void> | null = null

function handleStoreWrite(key: string, json: string): void {
  markRecentLocalWrite(key)
  if (!handle || !isVaultHydrated) {
    deferredWrites.set(key, json)
    if (!handle && !activatingFromWrite) {
      activatingFromWrite = (async () => {
        try {
          const saved = await loadVaultHandle()
          if (saved && (await hasPermission(saved))) {
            await activate(saved, false)
          }
        } catch {
          /* ignore */
        } finally {
          activatingFromWrite = null
        }
      })()
    }
    return
  }
  deferredWrites.delete(key)
  const slug = currentSlug()
  if (!slug || !keyMatchesInstitution(key, slug, currentUserId())) return
  const path = keyToVaultPath(key, slug)
  if (!path || fileContentCache.get(path) === json) return // no-op change

  const existing = pendingWrites.get(path)
  if (existing) clearTimeout(existing.timer)
  const timer = setTimeout(() => {
    pendingWrites.delete(path)
    trackInFlight(writePath(path, json))
  }, WRITE_DEBOUNCE_MS)
  pendingWrites.set(path, { timer, content: json })
}

async function writePath(path: string, json: string): Promise<void> {
  if (!handle) {
    try {
      const saved = await loadVaultHandle()
      if (saved && (await hasPermission(saved))) {
        await activate(saved, false)
      }
    } catch {
      /* ignore */
    }
  }
  if (!handle || !isVaultHydrated) return
  const slug = currentSlug()
  try {
    await writeVaultFile(path, prettifyJson(json))
    await syncIndividualDomainFiles(slug || '', path, json)
    if (slug) {
      void exportStoreImages(slug, path, json)
    }
    emit({ lastSyncAt: Date.now(), error: null })
  } catch {
    emit({ error: `Failed to write ${path}` })
  }
}

async function handleStoreRemove(key: string): Promise<void> {
  deferredWrites.delete(key)
  recentLocalWrites.delete(key)
  clearPreInitPendingWrite(key)
  if (!handle) return
  // Only remove files from disk if this was preceded by an explicit user delete in UI!
  if (!isRecentExplicitDelete()) return

  const path = keyToVaultPath(key, currentSlug())
  if (!path) return
  const existing = pendingWrites.get(path)
  if (existing) {
    clearTimeout(existing.timer)
    pendingWrites.delete(path)
  }
  fileContentCache.delete(path)
  fileMtimeCache.delete(path)
  knownVaultFiles.delete(path)
  await deleteTextFile(handle, path)
}

/**
 * Delete a file or directory from the vault permanently (e.g. when an institution is removed).
 */
export async function deleteVaultPath(path: string): Promise<void> {
  const activeHandle = handle || (await loadVaultHandle())
  if (!activeHandle || !path) return
  const cleanPath = path.replace(/^\/+|\/+$/g, '')
  for (const k of Array.from(knownVaultFiles)) {
    if (k === cleanPath || k.startsWith(`${cleanPath}/`)) {
      knownVaultFiles.delete(k)
      fileContentCache.delete(k)
      fileMtimeCache.delete(k)
    }
  }
  await deleteTextFile(activeHandle, cleanPath)
}

let activeFlushPromise: Promise<void> | null = null

/** Write all debounced changes immediately (call on page hide). */
export async function flushVaultWrites(): Promise<void> {
  if (activeFlushPromise) {
    try {
      await activeFlushPromise
    } catch {
      /* ignore */
    }
  }
  if (!isWriteAllowed() || !isVaultHydrated) return
  if (deferredWrites.size > 0) {
    const deferredEntries = Array.from(deferredWrites.entries())
    deferredWrites.clear()
    for (const [dKey, dJson] of deferredEntries) {
      const latestJson = localStorage.getItem(dKey) || dJson
      handleStoreWrite(dKey, latestJson)
    }
  }
  if (pendingWrites.size === 0 && inFlightWrites.size === 0) return

  const doFlush = async () => {
    if (!handle) {
      try {
        const saved = await loadVaultHandle()
        if (saved && (await hasPermission(saved))) {
          await activate(saved, false)
        }
      } catch {
        /* ignore */
      }
    }
    if (!handle || !isVaultHydrated) return
    const entries = Array.from(pendingWrites.entries())
    pendingWrites.clear()
    for (const [path, entry] of entries) {
      clearTimeout(entry.timer)
      trackInFlight(writePath(path, entry.content))
    }
    if (inFlightWrites.size > 0) {
      await Promise.all(Array.from(inFlightWrites))
    }
  }

  activeFlushPromise = doFlush()
  try {
    await activeFlushPromise
  } finally {
    activeFlushPromise = null
  }
}

// ---------------------------------------------------------------------------
// External-change watcher: files edited/deleted by hand → live stores
// ---------------------------------------------------------------------------

let watchTickRunning = false

export async function watchTick(): Promise<void> {
  if (watchTickRunning) return
  if (!handle || typeof document === 'undefined' || document.visibilityState !== 'visible') return
  const slug = currentSlug()
  if (!slug) return
  const userId = currentUserId()

  watchTickRunning = true
  try {
    let changed = false
    const currentFiles = await listAllVaultFiles(handle)
    const currentPathSet = new Set(currentFiles.map((f) => f.path))
    const deletedKeys = new Set<string>()

  // -------------------------------------------------------------------------
  // 1. Detect DELETED files from local disk (Obsidian-style deletion)
  // -------------------------------------------------------------------------
  for (const knownPath of Array.from(knownVaultFiles)) {
    const isRootJson = !knownPath.includes('/') && knownPath.endsWith('.json')
    if (!knownPath.startsWith(`${slug}/`) && !isRootJson) continue
    if (currentPathSet.has(knownPath)) continue

    // File is not present at this specific path
    knownVaultFiles.delete(knownPath)
    fileContentCache.delete(knownPath)
    fileMtimeCache.delete(knownPath)
    ownWriteAt.delete(knownPath)

    // A) Is it a JSON file?
    if (knownPath.endsWith('.json')) {
      const jsonKey = vaultPathToKey(knownPath, { slug, userId })
      if (!jsonKey) continue

      // Parent store files on disk check: if parent file exists, domain slice files must never be wiped!
      const hasTeachersOnDisk = currentPathSet.has('teachers.json') || currentPathSet.has(`${slug}/teachers.json`)
      const hasClassesOnDisk = currentPathSet.has('classes.json') || currentPathSet.has(`${slug}/classes.json`)
      const hasFeesOnDisk = currentPathSet.has('fees.json') || currentPathSet.has(`${slug}/fees.json`)
      const hasOthersIncomeOnDisk = currentPathSet.has('others-income.json') || currentPathSet.has(`${slug}/others-income.json`)
      const hasExpensesOnDisk = currentPathSet.has('expenses.json') || currentPathSet.has(`${slug}/expenses.json`)
      const hasAssignmentsOnDisk = currentPathSet.has('assignments.json') || currentPathSet.has(`${slug}/assignments.json`)

      // Check if twin slice path exists on disk
      const twins = getTwinPaths(knownPath, slug)
      const hasTwinSliceOnDisk = twins.some((t) => currentPathSet.has(t))

      if (knownPath.includes('departments')) {
        if (!hasTeachersOnDisk && !hasTwinSliceOnDisk) {
          const raw = localStorage.getItem(jsonKey)
          if (raw) {
            try {
              const p = JSON.parse(raw)
              if (p?.state) {
                p.state.departments = []
                localStorage.setItem(jsonKey, JSON.stringify(p))
                changed = true
              }
            } catch { /* ignore */ }
          }
        }
      } else if (knownPath.includes('subjects')) {
        if (!hasTeachersOnDisk && !hasTwinSliceOnDisk) {
          const raw = localStorage.getItem(jsonKey)
          if (raw) {
            try {
              const p = JSON.parse(raw)
              if (p?.state) {
                p.state.subjects = []
                localStorage.setItem(jsonKey, JSON.stringify(p))
                changed = true
              }
            } catch { /* ignore */ }
          }
        }
      } else if (knownPath.includes('designations')) {
        if (!hasTeachersOnDisk && !hasTwinSliceOnDisk) {
          const raw = localStorage.getItem(jsonKey)
          if (raw) {
            try {
              const p = JSON.parse(raw)
              if (p?.state) {
                p.state.designations = []
                localStorage.setItem(jsonKey, JSON.stringify(p))
                changed = true
              }
            } catch { /* ignore */ }
          }
        }
      } else if (knownPath.includes('routines')) {
        if (!hasClassesOnDisk && !hasTwinSliceOnDisk) {
          const raw = localStorage.getItem(jsonKey)
          if (raw) {
            try {
              const p = JSON.parse(raw)
              if (p?.state) {
                p.state.routines = []
                const curSession = p.state.institution?.currentSession || '2025-26'
                if (p.state.sessionRoutines) p.state.sessionRoutines[curSession] = []
                localStorage.setItem(jsonKey, JSON.stringify(p))
                changed = true
              }
            } catch { /* ignore */ }
          }
        }
      } else if (knownPath.includes('sections')) {
        if (!hasClassesOnDisk && !hasTwinSliceOnDisk) {
          const raw = localStorage.getItem(jsonKey)
          if (raw) {
            try {
              const p = JSON.parse(raw)
              if (p?.state?.classes) {
                p.state.classes = p.state.classes.map((c: any) => ({ ...c, sections: [] }))
                const curSession = p.state.institution?.currentSession || '2025-26'
                if (p.state.sessionClasses?.[curSession]) {
                  p.state.sessionClasses[curSession] = p.state.sessionClasses[curSession].map((c: any) => ({ ...c, sections: [] }))
                }
                localStorage.setItem(jsonKey, JSON.stringify(p))
                changed = true
              }
            } catch { /* ignore */ }
          }
        }
      } else if (knownPath.includes('fee_structures') || knownPath.includes('payments') || knownPath.includes('waivers')) {
        if (!hasFeesOnDisk && !hasTwinSliceOnDisk) {
          // Keep fee slices intact unless fees.json is also deleted
        }
      } else if (knownPath.includes('others_income_categories') || knownPath.includes('others_income_assignments')) {
        if (!hasOthersIncomeOnDisk && !hasTwinSliceOnDisk) {
          // Keep others income slices intact unless others-income.json is also deleted
        }
      } else if (knownPath.includes('expense_categories') || knownPath.includes('expense_entries')) {
        if (!hasExpensesOnDisk && !hasTwinSliceOnDisk) {
          // Keep expense slices intact unless expenses.json is also deleted
        }
      } else if (knownPath.includes('submissions')) {
        if (!hasAssignmentsOnDisk && !hasTwinSliceOnDisk) {
          // Keep submissions slice intact unless assignments.json is also deleted
        }
      } else {
        // Protect only if there is an unsynced pending/deferred write for this key
        const pendingPath = keyToVaultPath(jsonKey, slug)
        if (deferredWrites.has(jsonKey) || Boolean(pendingPath && pendingWrites.has(pendingPath))) {
          continue
        }
        // Main domain file genuinely deleted by user from file manager
        localStorage.removeItem(jsonKey)
        deletedKeys.add(jsonKey)
        for (const twin of twins) {
          if (currentPathSet.has(twin)) {
            await deleteTextFile(handle, twin)
            knownVaultFiles.delete(twin)
            fileContentCache.delete(twin)
            fileMtimeCache.delete(twin)
          }
        }
        changed = true
      }
      continue
    }

    // B) Is it an image file?
    const imgTarget = parseVaultImagePath(knownPath, slug)
    if (imgTarget) {
      const isRootImg = knownPath.startsWith('images/')
      const twinImgPath = isRootImg ? `${slug}/${knownPath}` : knownPath.replace(`${slug}/`, '')
      if (currentPathSet.has(twinImgPath)) {
        await deleteTextFile(handle, twinImgPath)
        knownVaultFiles.delete(twinImgPath)
        fileContentCache.delete(twinImgPath)
        fileMtimeCache.delete(twinImgPath)
      }
      if (imgTarget.type === 'logo') {
        if (clearInstitutionImage(slug, 'logo')) changed = true
      } else if (imgTarget.type === 'banner') {
        if (clearInstitutionImage(slug, 'banner')) changed = true
      } else if (imgTarget.type === 'teacher_photo') {
        if (clearTeacherImage(slug, imgTarget.id, 'photo')) changed = true
      } else if (imgTarget.type === 'teacher_signature') {
        if (clearTeacherImage(slug, imgTarget.id, 'signature')) changed = true
      } else if (imgTarget.type === 'student_photo') {
        if (clearStudentPhoto(slug, imgTarget.id)) changed = true
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. Detect ADDED or MODIFIED files from local disk
  // -------------------------------------------------------------------------
  for (const file of currentFiles) {
    knownVaultFiles.add(file.path)
    const knownMtime = fileMtimeCache.get(file.path)
    if (knownMtime === file.lastModified) continue

    // Skip our own recent writes within the grace window
    if (Date.now() - (ownWriteAt.get(file.path) ?? 0) < OWN_WRITE_GRACE_MS) {
      continue
    }

    // A) Handle JSON file changes
    if (file.path.endsWith('.json')) {
      if (isBackupBundlePath(file.path)) {
        const text = await readTextFile(handle, file.path)
        if (text === null) continue
        fileMtimeCache.set(file.path, file.lastModified)
        const fileCompact = compactJson(text)
        if (fileContentCache.get(file.path) === fileCompact) continue
        cacheFileContent(file.path, fileCompact)
        try {
          const parsedBundle = JSON.parse(text)
          if (parsedBundle?.stores) {
            for (const [sBase, sVal] of Object.entries(parsedBundle.stores)) {
              if (sBase === 'edutech-bookmarks' && sVal && typeof sVal === 'object') {
                const bmInner = (sVal as { state?: Record<string, unknown> }).state ?? (sVal as Record<string, unknown>)
                const byUser = bmInner?.byUser as Record<string, { bookmarks?: string[]; updatedAt?: number }> | undefined
                if (byUser) {
                  for (const [targetUid, entry] of Object.entries(byUser)) {
                    if (!targetUid || targetUid === 'default' || targetUid === 'anon' || !entry || !Array.isArray(entry.bookmarks)) continue
                    const uKey = `edutech-bookmarks_${slug}_${targetUid}`
                    const norm = normalizeVaultJsonForStore(uKey, JSON.stringify({ state: entry, version: 1 }), localStorage.getItem(uKey), file.path)
                    localStorage.setItem(uKey, norm)
                    changed = true
                  }
                }
                continue
              }
              const sKey = sBase.endsWith(`_${slug}`) ? sBase : `${sBase}_${slug}`
              const norm = normalizeVaultJsonForStore(sKey, JSON.stringify(sVal), localStorage.getItem(sKey), file.path)
              localStorage.setItem(sKey, norm)
              changed = true
            }
          }
        } catch {
          continue // mid-edit
        }
        continue
      }

      const key = vaultPathToKey(file.path, { slug, userId })
      if (!key || deletedKeys.has(key)) continue
      if (pendingWrites.has(file.path) || deferredWrites.has(key) || hasRecentLocalWrite(key, OWN_WRITE_GRACE_MS)) continue
      const text = await readTextFile(handle, file.path)
      if (text === null) continue
      fileMtimeCache.set(file.path, file.lastModified)
      const fileCompact = compactJson(text)
      const isMissingInStore = !localStorage.getItem(key)
      if (!isMissingInStore && fileContentCache.get(file.path) === fileCompact) continue

      try {
        JSON.parse(text)
      } catch {
        continue // user is mid-edit — try again next tick
      }
      const normalized = normalizeVaultJsonForStore(key, text, localStorage.getItem(key), file.path)
      localStorage.setItem(key, normalized)
      cacheFileContent(file.path, fileCompact)
      changed = true

      // Immediately sync this external edit to twin files so disk files stay in sync
      const twins = getTwinPaths(file.path, slug)
      for (const twin of twins) {
        try {
          await writeTextFile(handle, twin, text)
          cacheFileContent(twin, fileCompact)
          fileMtimeCache.delete(twin)
          ownWriteAt.set(twin, Date.now())
          knownVaultFiles.add(twin)
        } catch {
          /* ignore */
        }
      }
      continue
    }

    // B) Handle image file changes / additions
    const imgTarget = parseVaultImagePath(file.path, slug)
    if (imgTarget) {
      const bytes = await readBinaryFile(handle, file.path)
      fileMtimeCache.set(file.path, file.lastModified)
      if (!bytes || bytes.byteLength === 0) continue
      const mime = mimeFromExt(imgTarget.ext)
      const dataUrl = uint8ArrayToDataUrl(bytes, mime)

      if (imgTarget.type === 'logo') {
        if (setInstitutionImage(slug, 'logo', dataUrl)) changed = true
      } else if (imgTarget.type === 'banner') {
        if (setInstitutionImage(slug, 'banner', dataUrl)) changed = true
      } else if (imgTarget.type === 'teacher_photo') {
        if (setTeacherImage(slug, imgTarget.id, 'photo', dataUrl)) changed = true
      } else if (imgTarget.type === 'teacher_signature') {
        if (setTeacherImage(slug, imgTarget.id, 'signature', dataUrl)) changed = true
      } else if (imgTarget.type === 'student_photo') {
        if (setStudentPhoto(slug, imgTarget.id, dataUrl)) changed = true
      }
    }
  }

    if (changed) {
      requestStoreReload()
      emit({ lastSyncAt: Date.now() })
    }
  } finally {
    watchTickRunning = false
  }
}

function startWatcher(): void {
  if (watcherTimer) return
  watcherTimer = setInterval(() => void watchTick(), WATCH_INTERVAL_MS)
}

function stopWatcher(): void {
  if (watcherTimer) {
    clearInterval(watcherTimer)
    watcherTimer = null
  }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

async function activate(savedHandle: VfsDirectoryHandle, seedIfEmpty: boolean): Promise<void> {
  const activeSlug = currentSlug()
  const diskCfg = await loadPermanentConfigFromVaultHandle(savedHandle, activeSlug || undefined).catch(() => null)
  const resolvedBoundSlug = diskCfg?.institutionSlug || getPermanentConfigSync()?.institutionSlug || activeSlug || null

  // If the user is currently signed in to a DIFFERENT institution (e.g. Cloud school),
  // do NOT attach this folder's vault hooks or force local_computer mode onto that session.
  if (activeSlug && resolvedBoundSlug && activeSlug !== resolvedBoundSlug) {
    emit({
      connected: false,
      needsReconnect: true,
      folderName: savedHandle.name,
      boundSlug: resolvedBoundSlug,
      error: null,
    })
    return
  }

  handle = savedHandle
  exportedImageHashCache.clear()
  if (resolvedBoundSlug) {
    void savePermanentStorageMode('local_computer', undefined, savedHandle.name, resolvedBoundSlug)
  } else {
    void savePermanentStorageMode('local_computer', undefined, savedHandle.name)
  }
  registerVaultHooks({ onWrite: handleStoreWrite, onRemove: (k) => void handleStoreRemove(k) })
  const applied = await hydrateFromVault()
  if (seedIfEmpty && applied === 0) await seedVaultFromStorage()
  startWatcher()
  applyPermanentConfigToStores()
  emit({
    connected: true,
    needsReconnect: false,
    folderName: savedHandle.name,
    boundSlug: resolvedBoundSlug,
    error: null,
    lastSyncAt: Date.now(),
  })
}

/** Call once at app startup. Never blocks rendering. */
export async function vaultInit(): Promise<void> {
  if (!isVaultSupported()) {
    emit({ supported: false })
    return
  }
  const saved = await loadVaultHandle()
  if (!saved) return

  const activeSlug = currentSlug()
  const diskCfg = await loadPermanentConfigFromVaultHandle(saved, activeSlug || undefined).catch(() => null)
  const resolvedBoundSlug = diskCfg?.institutionSlug || getPermanentConfigSync()?.institutionSlug || null

  // Only register local_computer mode for the specific institution that owns this vault handle
  if (resolvedBoundSlug) {
    try {
      void savePermanentStorageMode('local_computer', undefined, saved.name, resolvedBoundSlug)
    } catch { /* ignore */ }
  }

  // If another institution is currently active (e.g. Cloud), keep the vault suspended until switching back
  if (activeSlug && resolvedBoundSlug && activeSlug !== resolvedBoundSlug) {
    emit({ connected: false, needsReconnect: true, folderName: saved.name, boundSlug: resolvedBoundSlug })
    return
  }

  const hasWrite = await hasPermission(saved, 'readwrite')
  if (hasWrite) {
    await activate(saved, false)
    return
  }

  // If readwrite is not granted yet, check if read access is granted
  const hasRead = await hasPermission(saved, 'read')
  if (hasRead) {
    handle = saved
    registerVaultHooks({ onWrite: handleStoreWrite, onRemove: (k) => void handleStoreRemove(k) })
    await hydrateFromVault()
    startWatcher()
    emit({
      connected: true,
      needsReconnect: true,
      folderName: saved.name,
      boundSlug: resolvedBoundSlug,
      error: null,
      lastSyncAt: Date.now(),
    })
    return
  }

  emit({ needsReconnect: true, folderName: saved.name, boundSlug: resolvedBoundSlug })
}

/** User gesture required. Pick a folder and start syncing into it. */
export async function vaultConnectFolder(): Promise<void> {
  emit({ busy: true, error: null })
  try {
    const picked = await pickDirectory()
    if (!(await requestPermission(picked))) {
      emit({ busy: false, error: 'Read/write permission was not granted.' })
      return
    }
    await saveVaultHandle(picked)
    await activate(picked, true)
    emit({ busy: false })
  } catch (err) {
    emit({
      busy: false,
      error: err instanceof Error ? err.message : 'Failed to connect the folder.',
    })
  }
}

/** Re-grant permission on the previously connected folder (user gesture required). */
export async function vaultReconnect(): Promise<void> {
  emit({ busy: true, error: null })
  try {
    const saved = await loadVaultHandle()
    if (!saved) {
      emit({ busy: false, needsReconnect: false, connected: false, folderName: null })
      return
    }
    if (!(await requestPermission(saved))) {
      emit({ busy: false, error: 'Permission was not granted.' })
      return
    }
    await activate(saved, false)
    emit({ busy: false })
  } catch (err) {
    emit({ busy: false, error: err instanceof Error ? err.message : 'Reconnect failed.' })
  }
}

/** Force-write pending changes and re-export current storage into the folder. */
export async function vaultSyncNow(): Promise<void> {
  await flushVaultWrites()
  exportedImageHashCache.clear()
  await seedVaultFromStorage()
}

/** Stop syncing and forget the folder (data already in files stays untouched). */
export async function vaultDisconnect(): Promise<void> {
  await flushVaultWrites()
  stopWatcher()
  handle = null
  isVaultHydrated = false
  fileContentCache.clear()
  fileMtimeCache.clear()
  ownWriteAt.clear()
  knownVaultFiles.clear()
  deferredWrites.clear()
  recentLocalWrites.clear()
  exportedImageHashCache.clear()
  clearVaultHooks()
  await clearVaultHandle()
  emit({ connected: false, needsReconnect: false, folderName: null, boundSlug: null, lastSyncAt: null })
}

/**
 * Explicitly write navigation bookmarks JSON to the connected Local PC Vault folder
 * (writes user-scoped and institution-scoped bookmark JSON files when permission is granted).
 */
export async function writeBookmarksToVaultFolder(
  bookmarks: string[],
  updatedAt: number,
  slug?: string | null,
  userId?: string | null
): Promise<boolean> {
  let targetHandle = handle
  if (!targetHandle) {
    try {
      const saved = await loadVaultHandle()
      if (saved && (await hasPermission(saved, 'readwrite'))) {
        targetHandle = saved
      }
    } catch {
      return false
    }
  }
  if (!targetHandle || !isWriteAllowed()) return false

  const effSlug = slug || currentSlug()
  const effUserId = userId || currentUserId()
  if (!effSlug || !effUserId || effUserId === 'default') return false

  const payload = JSON.stringify({ bookmarks, updatedAt }, null, 2)
  const targetPath = `${effSlug}/users/${effUserId}/bookmarks.json`
  try {
    await writeTextFile(targetHandle, targetPath, payload)
    ownWriteAt.set(targetPath, Date.now())
    cacheFileContent(targetPath, compactJson(payload))
    knownVaultFiles.add(targetPath)
    return true
  } catch {
    return false
  }
}

/**
 * Read account-scoped navigation bookmarks from the connected Local PC Vault folder if present.
 */
export async function readBookmarksFromVaultFolder(
  slug?: string | null,
  userId?: string | null
): Promise<{ bookmarks: string[]; updatedAt: number } | null> {
  let targetHandle = handle
  if (!targetHandle) {
    try {
      const saved = await loadVaultHandle()
      if (saved && (await hasPermission(saved, 'read'))) {
        targetHandle = saved
      }
    } catch {
      return null
    }
  }
  if (!targetHandle) return null

  const effSlug = slug || currentSlug()
  const effUserId = userId || currentUserId()
  if (!effSlug || !effUserId || effUserId === 'default') return null

  const candidates: string[] = [
    `${effSlug}/users/${effUserId}/bookmarks.json`,
    `${effSlug}/users/${effUserId}/settings.json`,
  ]

  for (const p of candidates) {
    try {
      const text = await readTextFile(targetHandle, p)
      if (!text) continue
      const parsed = JSON.parse(text)
      const inner = parsed?.state ?? parsed
      if (Array.isArray(inner?.bookmarks)) {
        const updatedAt =
          typeof inner.updatedAt === 'number'
            ? inner.updatedAt
            : typeof inner.bookmarksUpdatedAt === 'number'
              ? inner.bookmarksUpdatedAt
              : 0
        return {
          bookmarks: inner.bookmarks.filter((v: unknown): v is string => typeof v === 'string'),
          updatedAt,
        }
      }
    } catch {
      /* try next candidate */
    }
  }
  return null
}

// Re-hydrate ONLY when switching to the institution that owns this vault;
// suspend vault hooks cleanly if switching to another institution (e.g. Cloud) or logging out.
let lastHydratedSlug: string | null = null
onSlugChange((newSlug) => {
  if (!newSlug) {
    stopWatcher()
    clearVaultHooks()
    handle = null
    isVaultHydrated = false
    lastHydratedSlug = null
    emit({ connected: false })
    return
  }

  const bound = status.boundSlug
  const permMode = getPermanentStorageModeSync(newSlug)
  if ((bound && bound !== newSlug) || permMode === 'cloud') {
    stopWatcher()
    clearVaultHooks()
    handle = null
    isVaultHydrated = false
    emit({ connected: false })
    return
  }

  if (handle && newSlug !== lastHydratedSlug) {
    lastHydratedSlug = newSlug
    void hydrateFromVault()
  }
})

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushVaultWrites())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushVaultWrites()
    else if (document.visibilityState === 'visible') void watchTick()
  })
  window.addEventListener('focus', () => void watchTick())
}
