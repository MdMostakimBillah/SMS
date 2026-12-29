import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createNamespacedStorage, registerStoreReset, registerStoreLoad, flushPendingWrites, getSlug } from '@/lib/storage'
import { flushVaultWrites } from '@/lib/vault/vault'
import { markExplicitUserDelete, isRecentExplicitDelete } from '@/lib/vault/bridge'
import { classesApi } from '@/lib/api'
import { isLocalComputerMode } from '@/lib/storageMode'
import { getPermanentStorageModeSync, getPermanentTelegramSync } from '@/lib/permanentConfig'
import { cacheLocalMedia, getCachedLocalMedia } from '@/lib/mediaCache'
import { useSuperAdminStore } from '@/store/superAdminStore'

export interface BreakTime {
  id: string
  label: string
  start: string
  end: string
}

export interface ThemeColors {
  brand: string
  brand2: string
  brandLight: string
  teal: string
  tealLight: string
  green: string
  greenLight: string
  red: string
  redLight: string
  amber: string
  amberLight: string
  purple: string
  purpleLight: string
  bgPrimary: string
  bgSecondary: string
  bgTertiary: string
  surface: string
  surface2: string
  textPrimary: string
  textSecondary: string
  textMuted: string
  border: string
  border2: string
  cardBlue: string
  cardYellow: string
  cardGreen: string
  cardPurple: string
}

export const defaultThemeColors: ThemeColors = {
  brand: '#6366f1',
  brand2: '#818cf8',
  brandLight: '#eef2ff',
  teal: '#14b8a6',
  tealLight: '#e6faf7',
  green: '#22c55e',
  greenLight: '#eafbf1',
  red: '#ef4444',
  redLight: '#fef2f2',
  amber: '#f59e0b',
  amberLight: '#fef9ec',
  purple: '#a855f7',
  purpleLight: '#f5f0ff',
  bgPrimary: '#ffffff',
  bgSecondary: '#f8f9fc',
  bgTertiary: '#f0f2f8',
  surface: '#ffffff',
  surface2: '#f8f9fc',
  textPrimary: '#1a1d2e',
  textSecondary: '#6b7280',
  textMuted: '#9ca3af',
  border: '#e8ecf4',
  border2: '#d5dbe8',
  cardBlue: '#e8f4ff',
  cardYellow: '#fef6d9',
  cardGreen: '#e0f9e8',
  cardPurple: '#f3e8ff',
}

export const defaultThemeColorsDark: ThemeColors = {
  brand: '#818cf8',
  brand2: '#a5b4fc',
  brandLight: 'rgba(129,140,248,0.1)',
  teal: '#2dd4bf',
  tealLight: 'rgba(45,212,191,0.1)',
  green: '#4ade80',
  greenLight: 'rgba(74,222,128,0.1)',
  red: '#f87171',
  redLight: 'rgba(248,113,113,0.1)',
  amber: '#fbbf24',
  amberLight: 'rgba(251,191,36,0.1)',
  purple: '#c084fc',
  purpleLight: 'rgba(192,132,252,0.1)',
  bgPrimary: '#0f0f0f',
  bgSecondary: '#1a1a1a',
  bgTertiary: '#0a0a0a',
  surface: '#1a1a1a',
  surface2: '#242424',
  textPrimary: '#f0f0f0',
  textSecondary: '#a0a0a0',
  textMuted: '#606060',
  border: '#2a2a2a',
  border2: '#3a3a3a',
  cardBlue: 'rgba(129,140,248,0.08)',
  cardYellow: 'rgba(251,191,36,0.08)',
  cardGreen: 'rgba(74,222,128,0.08)',
  cardPurple: 'rgba(192,132,252,0.08)',
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '')
  return {
    r: parseInt(clean.substring(0, 2), 16) || 0,
    g: parseInt(clean.substring(2, 4), 16) || 0,
    b: parseInt(clean.substring(4, 6), 16) || 0,
  }
}

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')
}

function lighten(hex: string, amt: number): string {
  const { r, g, b } = hexToRgb(hex)
  const factor = amt / 100
  return rgbToHex(r + (255 - r) * factor, g + (255 - g) * factor, b + (255 - b) * factor)
}

function withAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r},${g},${b},${alpha})`
}

export function generateLightColors(brandHex: string): ThemeColors {
  return {
    ...defaultThemeColors,
    brand: brandHex,
    brand2: lighten(brandHex, 20),
    brandLight: withAlpha(brandHex, 0.08),
  }
}

export function generateDarkColors(brandHex: string): ThemeColors {
  const dark = lighten(brandHex, 15)
  return {
    ...defaultThemeColorsDark,
    brand: dark,
    brand2: lighten(brandHex, 30),
    brandLight: withAlpha(dark, 0.12),
  }
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined || raw === '') return fallback
  if (typeof raw !== 'string') return raw as T
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function mapSchoolToInstitutionSettings(school: any, current?: InstitutionSettings): InstitutionSettings {
  const targetSlug = (school.domain || school.slug || '').trim().toLowerCase()
  const currentSlug = (current?.slug || current?.domain || '').trim().toLowerCase()
  const activeSlug = (getSlug() || '').trim().toLowerCase()
  const isSameInstitution =
    Boolean(targetSlug && currentSlug && targetSlug === currentSlug) ||
    (!currentSlug && Boolean(current) && (!targetSlug || !activeSlug || activeSlug === targetSlug)) ||
    (!targetSlug && Boolean(current))
  const safePrev = isSameInstitution ? current : undefined
  const brand = school.brandColor || safePrev?.lightColors?.brand || '#6366f1'

  const scopedLocalMode =
    targetSlug && typeof localStorage !== 'undefined' ? localStorage.getItem(`edutech_storage_mode_${targetSlug}`) : null
  const scopedSessMode =
    targetSlug && typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(`edutech_storage_mode_${targetSlug}`) : null

  const serverExplicitMode =
    school.storageMode === 'cloud' || school.storageMode === 'local_computer' || school.storageMode === 'local_server'
      ? (school.storageMode as 'cloud' | 'local_computer' | 'local_server')
      : null

  // Trust explicit institution storageMode from DB; only check scoped cache for this exact school if server omits it
  const scopedMode = scopedSessMode || scopedLocalMode || safePrev?.storageMode || null
  const effectiveStorageMode: 'cloud' | 'local_computer' | 'local_server' =
    serverExplicitMode ||
    (scopedMode === 'cloud' || scopedMode === 'local_computer' || scopedMode === 'local_server' ? scopedMode : 'cloud')
  const isLocalComp = effectiveStorageMode === 'local_computer'

  let schoolSessions: string[] | null = null
  if (school.sessions) {
    try {
      const parsed = typeof school.sessions === 'string' ? JSON.parse(school.sessions) : school.sessions
      if (Array.isArray(parsed) && parsed.length > 0) {
        schoolSessions = parsed.filter(Boolean)
      }
    } catch {
      schoolSessions = null
    }
  }

  let resolvedSessions: string[]
  if (isRecentExplicitDelete()) {
    resolvedSessions = current?.sessions && current.sessions.length > 0
      ? current.sessions
      : (schoolSessions && schoolSessions.length > 0 ? schoolSessions : ['2025-26'])
  } else if (schoolSessions && schoolSessions.length > 0) {
    resolvedSessions = schoolSessions
  } else if (current?.sessions && current.sessions.length > 0) {
    resolvedSessions = current.sessions
  } else {
    resolvedSessions = ['2025-26']
  }

  const hasExplicitCurrent = Boolean(
    safePrev &&
      (safePrev.name || safePrev.slug) &&
      current?.currentSession &&
      resolvedSessions.includes(current.currentSession)
  )
  const resolvedCurrentSession = hasExplicitCurrent
    ? current!.currentSession
    : (school?.currentSession && resolvedSessions.includes(school.currentSession))
      ? school.currentSession
      : (resolvedSessions[0] || '2025-26')

  const mediaSlug = targetSlug || activeSlug
  if (school.logo && safePrev?.logo?.startsWith('data:image/')) {
    cacheLocalMedia(mediaSlug, 'logo', safePrev.logo)
  }
  if (school.banner && safePrev?.banner?.startsWith('data:image/')) {
    cacheLocalMedia(mediaSlug, 'banner', safePrev.banner)
  }

  return {
    ...(targetSlug ? { slug: targetSlug, domain: targetSlug } : safePrev?.slug ? { slug: safePrev.slug, domain: safePrev.domain } : {}),
    name: school.name || safePrev?.name || '',
    nameBn: school.nameBn || safePrev?.nameBn || school.name || '',
    logo: school.logo
      ? school.logo
      : (isLocalComp
          ? (safePrev?.logo || getCachedLocalMedia(mediaSlug, 'logo') || '')
          : (school.logo !== undefined ? '' : (safePrev?.logo || ''))),
    banner: school.banner
      ? school.banner
      : (isLocalComp
          ? (safePrev?.banner || getCachedLocalMedia(mediaSlug, 'banner') || '')
          : (school.banner !== undefined ? '' : (safePrev?.banner || ''))),
    bannerPosition: safeJsonParse(school.bannerPosition, safePrev?.bannerPosition || { x: 0, y: 0 }),
    brandName: school.brandName || safePrev?.brandName || school.name || 'SOMONNOY',
    motto: school.motto !== undefined ? (school.motto || '') : (safePrev?.motto || ''),
    mottoBn: school.mottoBn !== undefined ? (school.mottoBn || '') : (safePrev?.mottoBn || ''),
    eiin: school.eiin !== undefined ? (school.eiin || '') : (safePrev?.eiin || ''),
    phone: school.phone !== undefined ? (school.phone || '') : (safePrev?.phone || ''),
    email: school.email !== undefined ? (school.email || '') : (safePrev?.email || ''),
    address: school.address !== undefined ? (school.address || '') : (safePrev?.address || ''),
    addressBn: school.addressBn !== undefined ? (school.addressBn || '') : (safePrev?.addressBn || ''),
    website: school.website !== undefined ? (school.website || '') : (safePrev?.website || ''),
    subjects: Array.isArray(school.subjects)
      ? school.subjects.map((s: any) => (typeof s === 'string' ? s : s.name))
      : (safePrev?.subjects || []),
    startTime: school.startTime || safePrev?.startTime || '07:30',
    endTime: school.endTime || safePrev?.endTime || '14:30',
    breaks: school.breaks
      ? safeJsonParse(school.breaks, safePrev?.breaks?.length ? safePrev.breaks : [{ id: 'BRK-1', label: 'Tiffin', start: '11:00', end: '11:30' }])
      : safePrev?.breaks?.length ? safePrev.breaks : [{ id: 'BRK-1', label: 'Tiffin', start: '11:00', end: '11:30' }],
    currentSession: resolvedCurrentSession,
    sessions: resolvedSessions,
    storageMode: effectiveStorageMode,
    serverUrl: school.serverUrl || safePrev?.serverUrl || '',
    folderName: school.folderName || safePrev?.folderName || '',
    storageBytes: (school as any)?.storageBytes ?? (safePrev as any)?.storageBytes ?? 0,
    mediaCount: (school as any)?.mediaCount ?? (safePrev as any)?.mediaCount ?? 0,
    expiresAt: school.expiresAt !== undefined ? (school.expiresAt || null) : (safePrev?.expiresAt ?? null),
    status: school.status || safePrev?.status,
    lightColors: generateLightColors(brand),
    darkColors: generateDarkColors(brand),
  }
}

export interface InstitutionSettings {
  slug?: string
  domain?: string
  name: string
  nameBn: string
  logo: string
  banner: string
  bannerPosition: { x: number; y: number }
  brandName: string
  motto: string
  mottoBn: string
  eiin: string
  phone: string
  email: string
  address: string
  addressBn?: string
  website: string
  subjects: string[]
  startTime: string
  endTime: string
  breaks: BreakTime[]
  currentSession: string
  sessions: string[]
  storageMode?: string
  serverUrl?: string
  folderName?: string
  telegramBackup?: {
    botToken: string
    chatId: string
    autoBackup: boolean
    lastBackupAt?: string
    lastBackupStatus?: string
  }
  storageBytes?: number
  mediaCount?: number
  expiresAt?: string | null
  status?: string
  lightColors: ThemeColors
  darkColors: ThemeColors
}

export interface RoutineSlot {
  subjectId: string
  teacherId: string
  sectionId?: string
}

export interface ClassRoutine {
  classId: string
  sectionId: string
  periodDuration: number
  periodDurations?: number[]
  weekendDays: number[]
  periods: RoutineSlot[][]
}

export interface ClassSection {
  id: string
  name: string
  seatQuantity: number
  classTeacherId: string
  subjectIds: string[]
}

export interface ClassInfo {
  id: string
  name: string
  nameBn: string
  sections: ClassSection[]
  subjectIds: string[]
  startTime: string
  endTime: string
  createdAt: string
  updatedAt: string
}

/** Extract class number from name like "Class 1" → "1" */
export function extractClassNumber(className: string): string {
  const match = className.match(/\d+/)
  return match ? match[0] : className
}

export function getClassOptions(classes: ClassInfo[]): string[] {
  return classes.map((cls) => extractClassNumber(cls.name))
}

export function buildSectionsMap(classes: ClassInfo[]): Record<string, string[]> {
  const map: Record<string, string[]> = {}
  classes.forEach((cls) => {
    const classNum = extractClassNumber(cls.name)
    map[classNum] = cls.sections.map((s) => s.name)
  })
  return map
}

/** Builds a lookup map from extracted class identifier to localized English/Bengali names. */
export function buildClassNameMap(classes: ClassInfo[]): Record<string, { en: string; bn: string }> {
  const map: Record<string, { en: string; bn: string }> = {}
  classes.forEach((cls) => {
    const classNum = extractClassNumber(cls.name)
    map[classNum] = { en: cls.name, bn: cls.nameBn || cls.name }
  })
  return map
}

export function getAllSections(classes: ClassInfo[]): string[] {
  const sectionSet = new Set<string>()
  classes.forEach((cls) => cls.sections.forEach((s) => sectionSet.add(s.name)))
  return Array.from(sectionSet).sort()
}

export const STANDARD_CLASSES_SEED: Array<{ name: string; nameBn: string }> = [
  { name: 'Class 1', nameBn: 'শ্রেণি ১' },
  { name: 'Class 2', nameBn: 'শ্রেণি ২' },
  { name: 'Class 3', nameBn: 'শ্রেণি ৩' },
  { name: 'Class 4', nameBn: 'শ্রেণি ৪' },
  { name: 'Class 5', nameBn: 'শ্রেণি ৫' },
  { name: 'Class 6', nameBn: 'শ্রেণি ৬' },
  { name: 'Class 7', nameBn: 'শ্রেণি ৭' },
  { name: 'Class 8', nameBn: 'শ্রেণি ৮' },
  { name: 'Class 9', nameBn: 'শ্রেণি ৯' },
  { name: 'Class 10', nameBn: 'শ্রেণি ১০' },
]

export function generateStandardClasses(startTime = '07:30', endTime = '14:30'): ClassInfo[] {
  const today = new Date().toISOString().split('T')[0]
  return STANDARD_CLASSES_SEED.map((sc, index) => {
    const id = `CLS-${String(index + 1).padStart(2, '0')}`
    return {
      id,
      name: sc.name,
      nameBn: sc.nameBn,
      startTime,
      endTime,
      sections: [
        {
          id: `SEC-${id}-A`,
          name: 'A',
          seatQuantity: 40,
          classTeacherId: '',
          subjectIds: [],
        },
      ],
      subjectIds: [],
      createdAt: today,
      updatedAt: today,
    }
  })
}

export function populateClassesFromStudents(
  students: Array<{ class?: string; section?: string }>,
  startTime = '07:30',
  endTime = '14:30'
): ClassInfo[] {
  if (!students || students.length === 0) return []
  const classMap = new Map<string, Set<string>>()
  for (const s of students) {
    const rawClass = (s.class || '').trim()
    if (!rawClass) continue
    const rawSec = (s.section || '').trim() || 'A'
    if (!classMap.has(rawClass)) {
      classMap.set(rawClass, new Set<string>())
    }
    classMap.get(rawClass)!.add(rawSec)
  }
  if (classMap.size === 0) return []

  const today = new Date().toISOString().split('T')[0]
  const result: ClassInfo[] = []
  let idx = 1
  for (const [className, sectionsSet] of classMap.entries()) {
    const classId = `CLS-${String(idx).padStart(2, '0')}`
    const sections: ClassSection[] = Array.from(sectionsSet).sort().map((secName) => ({
      id: `SEC-${classId}-${secName}`,
      name: secName,
      seatQuantity: 40,
      classTeacherId: '',
      subjectIds: [],
    }))
    result.push({
      id: classId,
      name: className,
      nameBn: className,
      startTime,
      endTime,
      sections: sections.length > 0 ? sections : [{ id: `SEC-${classId}-A`, name: 'A', seatQuantity: 40, classTeacherId: '', subjectIds: [] }],
      subjectIds: [],
      createdAt: today,
      updatedAt: today,
    })
    idx++
  }
  return result
}

interface ClassState {
  institution: InstitutionSettings
  classes: ClassInfo[]
  routines: ClassRoutine[]
  sessionClasses: Record<string, ClassInfo[]>
  sessionRoutines: Record<string, ClassRoutine[]>
  serverSynced: boolean
  syncing: boolean
  updateInstitution: (data: Partial<InstitutionSettings>) => void
  addClass: (cls: ClassInfo) => void
  updateClass: (id: string, data: Partial<ClassInfo>) => void
  deleteClass: (id: string) => void
  addSection: (classId: string, section: ClassSection) => void
  updateSection: (classId: string, sectionId: string, data: Partial<ClassSection>) => void
  deleteSection: (classId: string, sectionId: string) => void
  updateRoutine: (classId: string, routine: Partial<ClassRoutine>) => void
  setRoutineSlot: (classId: string, day: number, period: number, slot: RoutineSlot) => void
  clearRoutineSlot: (classId: string, day: number, period: number, sectionId?: string) => void
  switchSession: (session: string) => void
  addSession: (session: string) => void
  removeSession: (session: string) => void
  importFromSession: (fromSession: string) => void
  syncFromServer: (slugOrId?: string) => Promise<void>
  syncToServer: () => Promise<void>
}

let serverSyncTimer: any = null
let pendingServerSyncGet: (() => ClassState) | null = null

const PENDING_CLASS_SYNC_PREFIX = 'edutech_pending_class_sync_'

function markPendingClassSync(slug?: string | null) {
  if (!slug || typeof localStorage === 'undefined') return
  try { localStorage.setItem(`${PENDING_CLASS_SYNC_PREFIX}${slug}`, '1') } catch { /* ignore */ }
}

function clearPendingClassSync(slug?: string | null) {
  if (!slug || typeof localStorage === 'undefined') return
  try { localStorage.removeItem(`${PENDING_CLASS_SYNC_PREFIX}${slug}`) } catch { /* ignore */ }
}

function hasPendingClassSync(slug?: string | null): boolean {
  if (!slug || typeof localStorage === 'undefined') return false
  try { return localStorage.getItem(`${PENDING_CLASS_SYNC_PREFIX}${slug}`) === '1' } catch { return false }
}

async function executeClassServerSync(get: () => ClassState) {
  const effectiveSlug = getSlug() || (typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem('edutech_viewing_id') || sessionStorage.getItem('edutech_school_id')) : undefined) || undefined
  try {
    const s = get()
    const anyClasses = s.classes.length > 0 || Object.values(s.sessionClasses || {}).some((c) => c && c.length > 0)
    const anyRoutines = s.routines.length > 0 || Object.values(s.sessionRoutines || {}).some((r) => r && r.length > 0)
    // Double check: if classes and routines are empty across all sessions, and not an explicit user delete, and not yet synced, abort
    if (!anyClasses && !anyRoutines && !isRecentExplicitDelete() && !s.serverSynced) {
      return
    }
    await classesApi.update({
      classes: s.classes,
      routines: s.routines,
      sessionClasses: s.sessionClasses,
      sessionRoutines: s.sessionRoutines,
      sessions: s.institution.sessions,
      currentSession: s.institution.currentSession,
      schoolId: effectiveSlug,
    })
    clearPendingClassSync(effectiveSlug)
  } catch {
    markPendingClassSync(effectiveSlug)
  }
}

export function flushClassServerSync(): void {
  if (!serverSyncTimer || !pendingServerSyncGet) return
  clearTimeout(serverSyncTimer)
  serverSyncTimer = null
  const get = pendingServerSyncGet
  pendingServerSyncGet = null
  void executeClassServerSync(get)
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pagehide', flushClassServerSync)
}

function queueServerSync(get: () => ClassState) {
  try {
    const state = get()
    const hasAnyClasses = state.classes.length > 0 || Object.values(state.sessionClasses || {}).some((c) => c && c.length > 0)
    const hasAnyRoutines = state.routines.length > 0 || Object.values(state.sessionRoutines || {}).some((r) => r && r.length > 0)
    // Guard: Never push empty classes/routines to the database during startup or unhydrated state
    if (!state.serverSynced && !hasAnyClasses && !hasAnyRoutines) {
      return
    }
    pendingServerSyncGet = get
    if (serverSyncTimer) clearTimeout(serverSyncTimer)
    serverSyncTimer = setTimeout(() => {
      serverSyncTimer = null
      pendingServerSyncGet = null
      void executeClassServerSync(get)
    }, 400)
  } catch {
    /* ignore */
  }
}

function hasFilledRoutineSlots(r?: ClassRoutine | null): boolean {
  if (!r || !Array.isArray(r.periods)) return false
  return r.periods.some((day) => Array.isArray(day) && day.some((slot) => Boolean(slot?.subjectId)))
}

function mergeRoutineLists(localList: ClassRoutine[] = [], serverList: ClassRoutine[] = []): { merged: ClassRoutine[]; hasLocalAdditions: boolean } {
  if (!serverList || serverList.length === 0) {
    return { merged: localList || [], hasLocalAdditions: (localList?.length || 0) > 0 }
  }
  if (!localList || localList.length === 0) {
    return { merged: serverList, hasLocalAdditions: false }
  }

  const keyOf = (r: ClassRoutine) => `${r.classId}__${r.sectionId || ''}`
  const localMap = new Map(localList.map((r) => [keyOf(r), r]))
  let hasLocalAdditions = false

  const merged: ClassRoutine[] = serverList.map((srv) => {
    const loc = localMap.get(keyOf(srv))
    if (!loc) return srv

    const locHasSlots = hasFilledRoutineSlots(loc)
    const srvHasSlots = hasFilledRoutineSlots(srv)
    if (locHasSlots && !srvHasSlots) {
      hasLocalAdditions = true
      return {
        ...srv,
        ...loc,
        periodDurations: loc.periodDurations ?? srv.periodDurations,
        weekendDays: loc.weekendDays ?? srv.weekendDays,
      }
    }

    const maxDays = Math.max(srv.periods?.length || 0, loc.periods?.length || 0)
    const mergedPeriods = Array.from({ length: maxDays }, (_, d) => {
      const sDay = srv.periods?.[d] || []
      const lDay = loc.periods?.[d] || []
      const maxPeriods = Math.max(sDay.length, lDay.length)
      return Array.from({ length: maxPeriods }, (__, p) => {
        const sSlot = sDay[p]
        const lSlot = lDay[p]
        if (sSlot?.subjectId) return sSlot
        if (lSlot?.subjectId) {
          hasLocalAdditions = true
          return lSlot
        }
        return sSlot || lSlot || { subjectId: '', teacherId: '' }
      })
    })

    return {
      ...loc,
      ...srv,
      periodDuration: srv.periodDuration || loc.periodDuration || 40,
      periodDurations: (srv.periodDurations?.length ? srv.periodDurations : loc.periodDurations),
      weekendDays: srv.weekendDays?.length ? srv.weekendDays : (loc.weekendDays || [5]),
      periods: mergedPeriods,
    }
  })

  const serverKeys = new Set(serverList.map(keyOf))
  for (const loc of localList) {
    if (!serverKeys.has(keyOf(loc))) {
      merged.push(loc)
      hasLocalAdditions = true
    }
  }

  return { merged, hasLocalAdditions }
}

const defaultInstitution: InstitutionSettings = {
  name: '',
  nameBn: '',
  logo: '',
  banner: '',
  bannerPosition: { x: 0, y: 0 },
  brandName: 'SOMONNOY',
  motto: '',
  mottoBn: '',
  eiin: '',
  phone: '',
  email: '',
  address: '',
  website: '',
  subjects: [],
  startTime: '07:30',
  endTime: '14:30',
  breaks: [],
  currentSession: '2025-26',
  sessions: ['2024-25', '2025-26'],
  storageMode: 'cloud',
  serverUrl: '',
  folderName: '',
  lightColors: { ...defaultThemeColors },
  darkColors: { ...defaultThemeColorsDark },
}

const defaultClasses: ClassInfo[] = []

const defaultRoutines: ClassRoutine[] = []

export const useClassStore = create<ClassState>()(
  persist(
    (set, _get) => ({
      institution: defaultInstitution,
      classes: defaultClasses,
      routines: defaultRoutines,
      sessionClasses: { '2025-26': defaultClasses },
      sessionRoutines: { '2025-26': defaultRoutines },
      serverSynced: false,
      syncing: false,

      updateInstitution: (data) => {
        const current = _get().institution
        let hasChanges = false
        for (const [k, v] of Object.entries(data)) {
          if (JSON.stringify((current as any)[k]) !== JSON.stringify(v)) {
            hasChanges = true
            break
          }
        }
        if (!hasChanges) return

        set((state) => {
          const prevSession = state.institution.currentSession
          const targetSession = data.currentSession
          const isInitialHydration = !state.institution.name && Boolean(data.name)
          const mergedSessions = data.sessions
            ? (isInitialHydration
                ? Array.from(new Set(data.sessions))
                : Array.from(new Set([...(state.institution.sessions || []), ...data.sessions])))
            : state.institution.sessions
          if (targetSession && targetSession !== prevSession) {
            const finalSessions = mergedSessions.includes(targetSession) ? mergedSessions : [...mergedSessions, targetSession]
            const newSessionClasses = { ...state.sessionClasses, [prevSession]: state.classes }
            const newSessionRoutines = { ...state.sessionRoutines, [prevSession]: state.routines }
            const targetClasses = newSessionClasses[targetSession] || []
            const targetRoutines = newSessionRoutines[targetSession] || []
            return {
              institution: { ...state.institution, ...data, sessions: finalSessions, currentSession: targetSession },
              classes: targetClasses,
              routines: targetRoutines,
              sessionClasses: newSessionClasses,
              sessionRoutines: newSessionRoutines,
            }
          }
          return { institution: { ...state.institution, ...data, ...(data.sessions ? { sessions: mergedSessions } : {}) } }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      addClass: (cls) => {
        set((state) => {
          const newClasses = [...state.classes, cls]
          const curSession = state.institution.currentSession || '2025-26'
          return {
            classes: newClasses,
            sessionClasses: { ...state.sessionClasses, [curSession]: newClasses },
          }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      updateClass: (id, data) => {
        set((state) => {
          const newClasses = state.classes.map((c) => (c.id === id ? { ...c, ...data, updatedAt: new Date().toISOString().split('T')[0] } : c))
          const curSession = state.institution.currentSession || '2025-26'
          return {
            classes: newClasses,
            sessionClasses: { ...state.sessionClasses, [curSession]: newClasses },
          }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      deleteClass: (id) => {
        markExplicitUserDelete()
        set((state) => {
          const newClasses = state.classes.filter((c) => c.id !== id)
          const curSession = state.institution.currentSession || '2025-26'
          return {
            classes: newClasses,
            sessionClasses: { ...state.sessionClasses, [curSession]: newClasses },
          }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      addSection: (classId, section) => {
        set((state) => {
          const newClasses = state.classes.map((c) =>
            c.id === classId ? { ...c, sections: [...c.sections, section], updatedAt: new Date().toISOString().split('T')[0] } : c
          )
          const curSession = state.institution.currentSession || '2025-26'
          return {
            classes: newClasses,
            sessionClasses: { ...state.sessionClasses, [curSession]: newClasses },
          }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      updateSection: (classId, sectionId, data) => {
        set((state) => {
          const newClasses = state.classes.map((c) =>
            c.id === classId
              ? {
                  ...c,
                  sections: c.sections.map((s) => (s.id === sectionId ? { ...s, ...data } : s)),
                  updatedAt: new Date().toISOString().split('T')[0],
                }
              : c
          )
          const curSession = state.institution.currentSession || '2025-26'
          return {
            classes: newClasses,
            sessionClasses: { ...state.sessionClasses, [curSession]: newClasses },
          }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      deleteSection: (classId, sectionId) => {
        markExplicitUserDelete()
        set((state) => {
          const newClasses = state.classes.map((c) =>
            c.id === classId
              ? { ...c, sections: c.sections.filter((s) => s.id !== sectionId), updatedAt: new Date().toISOString().split('T')[0] }
              : c
          )
          const curSession = state.institution.currentSession || '2025-26'
          return {
            classes: newClasses,
            sessionClasses: { ...state.sessionClasses, [curSession]: newClasses },
          }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      updateRoutine: (classId, routine) => {
        set((state) => {
          const curSession = state.institution.currentSession || '2025-26'
          const existing = state.routines.find((r) => r.classId === classId && r.sectionId === routine.sectionId)
          let newRoutines: ClassRoutine[]
          if (existing) {
            newRoutines = state.routines.map((r) =>
              r.classId === classId && r.sectionId === routine.sectionId
                ? { ...r, ...routine, weekendDays: routine.weekendDays ?? r.weekendDays }
                : r
            )
          } else {
            newRoutines = [
              ...state.routines,
              { classId, sectionId: routine.sectionId || '', periodDuration: 40, weekendDays: [5], periods: [], ...routine },
            ]
          }
          return {
            routines: newRoutines,
            sessionRoutines: { ...state.sessionRoutines, [curSession]: newRoutines },
          }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      setRoutineSlot: (classId, day, period, slot) => {
        set((state) => {
          const curSession = state.institution.currentSession || '2025-26'
          const routines = [...state.routines]
          const sectionId = slot.sectionId || state.routines.find((r) => r.classId === classId)?.sectionId || ''
          let idx = routines.findIndex((r) => r.classId === classId && r.sectionId === sectionId)
          if (idx === -1) {
            routines.push({ classId, sectionId, periodDuration: 40, weekendDays: [5], periods: [] })
            idx = routines.length - 1
          }
          const periods = [...routines[idx].periods]
          while (periods.length <= day) periods.push([])
          periods[day] = [...periods[day]]
          while (periods[day].length <= period) periods[day].push({ subjectId: '', teacherId: '' })
          periods[day][period] = slot
          routines[idx] = { ...routines[idx], periods }
          return {
            routines,
            sessionRoutines: { ...state.sessionRoutines, [curSession]: routines },
          }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      clearRoutineSlot: (classId, day, period, sectionId) => {
        set((state) => {
          const curSession = state.institution.currentSession || '2025-26'
          const routines = [...state.routines]
          const sid = sectionId || state.routines.find((r) => r.classId === classId)?.sectionId || ''
          const idx = routines.findIndex((r) => r.classId === classId && r.sectionId === sid)
          if (idx === -1) return state
          const periods = [...routines[idx].periods]
          if (!periods[day]) return state
          periods[day] = [...periods[day]]
          periods[day][period] = { subjectId: '', teacherId: '' }
          routines[idx] = { ...routines[idx], periods }
          return {
            routines,
            sessionRoutines: { ...state.sessionRoutines, [curSession]: routines },
          }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      switchSession: (session) => {
        set((state) => {
          const { institution, classes, routines, sessionClasses, sessionRoutines } = state
          const prevSession = institution.currentSession
          const newSessionClasses = { ...sessionClasses, [prevSession]: classes }
          const newSessionRoutines = { ...sessionRoutines, [prevSession]: routines }
          const targetClasses = newSessionClasses[session] || []
          const targetRoutines = newSessionRoutines[session] || []
          const newSessions = institution.sessions.includes(session)
            ? institution.sessions
            : [...institution.sessions, session]
          return {
            institution: { ...institution, sessions: newSessions, currentSession: session },
            classes: targetClasses,
            routines: targetRoutines,
            sessionClasses: newSessionClasses,
            sessionRoutines: newSessionRoutines,
          }
        })
        const slug = getSlug()
        if (slug) {
          const inst = useSuperAdminStore.getState().institutions.find((i) => i.slug === slug || i.subdomain === slug || i.id === slug)
          if (inst) {
            useSuperAdminStore.getState().updateInstitution(inst.id, {
              currentSession: session,
              sessions: Array.from(new Set([...(inst.sessions || []), session])),
            })
          }
        }
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      addSession: (session) => {
        let added = false
        set((state) => {
          const { institution, sessionClasses, sessionRoutines } = state
          if (institution.sessions.includes(session)) return state
          added = true
          return {
            institution: {
              ...institution,
              sessions: [...institution.sessions, session],
            },
            sessionClasses: {
              ...sessionClasses,
              [session]: sessionClasses[session] || [],
            },
            sessionRoutines: {
              ...sessionRoutines,
              [session]: sessionRoutines[session] || [],
            },
          }
        })
        if (added) {
          const slug = getSlug()
          if (slug) {
            const inst = useSuperAdminStore.getState().institutions.find((i) => i.slug === slug || i.subdomain === slug || i.id === slug)
            if (inst) {
              useSuperAdminStore.getState().updateInstitution(inst.id, {
                sessions: Array.from(new Set([...(inst.sessions || []), session])),
              })
            }
          }
          flushPendingWrites()
          void flushVaultWrites()
          queueServerSync(_get)
        }
      },

      removeSession: (session) => {
        markExplicitUserDelete()
        let newCurrent = ''
        set((state) => {
          const { institution, sessionClasses, sessionRoutines } = state
          const newSessions = institution.sessions.filter((s) => s !== session)
          const newSessionClasses = { ...sessionClasses }
          const newSessionRoutines = { ...sessionRoutines }
          delete newSessionClasses[session]
          delete newSessionRoutines[session]
          newCurrent = institution.currentSession === session
            ? (newSessions[0] || '')
            : (newSessions.includes(institution.currentSession) ? institution.currentSession : (newSessions[0] || ''))
          const targetClasses = newSessionClasses[newCurrent] || []
          const targetRoutines = newSessionRoutines[newCurrent] || []
          return {
            institution: { ...institution, sessions: newSessions, currentSession: newCurrent },
            classes: targetClasses,
            routines: targetRoutines,
            sessionClasses: newSessionClasses,
            sessionRoutines: newSessionRoutines,
          }
        })
        const slug = getSlug()
        if (slug) {
          const inst = useSuperAdminStore.getState().institutions.find((i) => i.slug === slug || i.subdomain === slug || i.id === slug)
          if (inst) {
            useSuperAdminStore.getState().updateInstitution(inst.id, {
              sessions: (inst.sessions || []).filter((s) => s !== session),
              ...(inst.currentSession === session ? { currentSession: newCurrent } : {}),
            })
          }
        }
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      importFromSession: (fromSession) => {
        set((state) => {
          const { institution, sessionClasses, sessionRoutines } = state
          const currentSession = institution.currentSession
          const sourceClasses = sessionClasses[fromSession] || []
          const sourceRoutines = sessionRoutines[fromSession] || []
          if (sourceClasses.length === 0 && sourceRoutines.length === 0) return state

          const now = new Date().toISOString().split('T')[0]
          const newClasses = sourceClasses.map((cls) => ({
            ...cls,
            sections: cls.sections.map((sec) => ({ ...sec, classTeacherId: '' })),
            createdAt: now,
            updatedAt: now,
          }))
          const newRoutines = sourceRoutines.map((r) => ({
            ...r,
            periods: (r.periods || []).map((daySlots: any[]) =>
              (daySlots || []).map((slot: any) => {
                if (!slot?.teacherId) return slot
                return { ...slot, teacherName: slot.teacherName || '' }
              })
            ),
          }))

          return {
            classes: newClasses,
            routines: newRoutines,
            sessionClasses: { ...sessionClasses, [currentSession]: newClasses },
            sessionRoutines: { ...sessionRoutines, [currentSession]: newRoutines },
          }
        })
        flushPendingWrites()
        void flushVaultWrites()
        queueServerSync(_get)
      },

      syncFromServer: async (slugOrId?: string) => {
        // Hydrate from local PC storage first so offline reload or unhydrated top-level arrays are preserved
        const slug = slugOrId || getSlug()
        const key = slug ? `edutech-classes_${slug}` : 'edutech-classes'
        let hasPersistedInst = false
        let raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
        if (!raw && slug && typeof localStorage !== 'undefined') {
          const fallbackRaw = localStorage.getItem('edutech-classes')
          if (fallbackRaw) {
            try {
              const fp = JSON.parse(fallbackRaw)
              const fSlug = (fp?.state?.institution?.slug || fp?.state?.institution?.domain || '').trim().toLowerCase()
              if (!fSlug || fSlug === slug.trim().toLowerCase()) {
                raw = fallbackRaw
              }
            } catch { /* ignore */ }
          }
        }
        if (raw) {
          try {
            const parsed = JSON.parse(raw)
            const st = parsed?.state ?? parsed
            const hasLocalClassesOrRoutines = Boolean(
              st &&
              ((st.classes && st.classes.length > 0) ||
                (st.routines && st.routines.length > 0) ||
                (st.sessionClasses && Object.values(st.sessionClasses).some((arr) => Array.isArray(arr) && arr.length > 0)) ||
                (st.sessionRoutines && Object.values(st.sessionRoutines).some((arr) => Array.isArray(arr) && arr.length > 0)))
            )
            const hasLocalInst = Boolean(
              st?.institution &&
              (st.institution.name ||
                st.institution.logo ||
                st.institution.banner ||
                (Array.isArray(st.institution.breaks) && st.institution.breaks.length > 0))
            )
            hasPersistedInst = hasLocalClassesOrRoutines
            if (hasLocalClassesOrRoutines || hasLocalInst) {
              const currentSess = st.institution?.currentSession || _get().institution.currentSession || '2025-26'
              const activeClasses = (st.classes && st.classes.length > 0)
                ? st.classes
                : (st.sessionClasses?.[currentSess] || Object.values(st.sessionClasses || {})[0] || [])
              const activeRoutines = (st.routines && st.routines.length > 0)
                ? st.routines
                : (st.sessionRoutines?.[currentSess] || Object.values(st.sessionRoutines || {})[0] || [])
              set({
                ...(hasLocalClassesOrRoutines ? {
                  classes: activeClasses,
                  routines: activeRoutines,
                  sessionClasses: st.sessionClasses || { [currentSess]: activeClasses },
                  sessionRoutines: st.sessionRoutines || { [currentSess]: activeRoutines },
                } : {}),
                ...(st.institution ? { institution: { ..._get().institution, ...st.institution } } : {}),
              })
            }
          } catch {}
        }
        const pendingOfflinePush = hasPendingClassSync(slug)

        set({ syncing: true })
        try {
          const state = _get()
          const currentSession = state.institution.currentSession || '2025-26'
          const res = await classesApi.get(slugOrId, currentSession)
          if (res) {
            const hasServerSessionClasses = res.sessionClasses && Object.keys(res.sessionClasses).length > 0
            const hasServerClasses = Array.isArray(res.classes) && res.classes.length > 0
            const hasServerRoutines = Array.isArray(res.routines) && res.routines.length > 0

            const normalizeClassList = (list: any[]): ClassInfo[] => {
              if (!Array.isArray(list)) return []
              return list.map((c: any) => ({
                ...c,
                subjectIds: Array.isArray(c.subjectIds) ? c.subjectIds : (Array.isArray(c.subjects) ? c.subjects : []),
                sections: Array.isArray(c.sections)
                  ? c.sections.map((s: any) => ({
                      ...s,
                      subjectIds: Array.isArray(s.subjectIds) ? s.subjectIds : (Array.isArray(s.subjects) ? s.subjects : []),
                    }))
                  : [],
              }))
            }

            const mergeClassLists = (localList: ClassInfo[], serverList: ClassInfo[]): ClassInfo[] => {
              if (!serverList || serverList.length === 0) return localList || []
              if (!localList || localList.length === 0) return serverList || []

              const localMap = new Map(localList.map((c) => [c.id, c]))
              const merged = serverList.map((serverCls) => {
                const localCls = localMap.get(serverCls.id)
                if (!localCls) return serverCls

                const localSecMap = new Map((localCls.sections || []).map((s) => [s.id, s]))
                const mergedSections = (serverCls.sections || []).map((serverSec) => {
                  const localSec = localSecMap.get(serverSec.id)
                  if (!localSec) return serverSec
                  // Merge section subjectIds so locally configured subjects are never lost
                  const mergedSecSubjectIds = Array.from(new Set([
                    ...(serverSec.subjectIds || []),
                    ...(localSec.subjectIds || []),
                  ]))
                  return {
                    ...serverSec,
                    ...localSec,
                    subjectIds: mergedSecSubjectIds,
                  }
                })

                // Include any local sections not yet present on server
                const serverSecIds = new Set((serverCls.sections || []).map((s) => s.id))
                for (const lSec of localCls.sections || []) {
                  if (!serverSecIds.has(lSec.id)) {
                    mergedSections.push(lSec)
                  }
                }

                const mergedClassSubjectIds = Array.from(new Set([
                  ...(serverCls.subjectIds || []),
                  ...(localCls.subjectIds || []),
                ]))

                return {
                  ...serverCls,
                  ...localCls,
                  subjectIds: mergedClassSubjectIds,
                  sections: mergedSections,
                }
              })

              // Include any local classes not yet present on server
              const serverClassIds = new Set(serverList.map((c) => c.id))
              for (const lCls of localList) {
                if (!serverClassIds.has(lCls.id)) {
                  merged.push(lCls)
                }
              }

              return merged
            }

            if (hasServerSessionClasses) {
              const adoptServerDefaultSession = !hasPersistedInst && !state.serverSynced && !pendingOfflinePush
              const effectiveSessions = isRecentExplicitDelete()
                ? (state.institution.sessions && state.institution.sessions.length > 0 ? state.institution.sessions : (res.sessions || []))
                : (adoptServerDefaultSession && Array.isArray(res.sessions) && res.sessions.length > 0
                    ? Array.from(new Set(res.sessions))
                    : Array.from(new Set([...(state.institution.sessions || []), ...(res.sessions || [])])))
              const allowedSessions = new Set(effectiveSessions)
              const activeSession =
                adoptServerDefaultSession && res.currentSession && allowedSessions.has(res.currentSession)
                  ? res.currentSession
                  : (state.institution.currentSession && allowedSessions.has(state.institution.currentSession))
                    ? state.institution.currentSession
                    : (res.currentSession && allowedSessions.has(res.currentSession))
                      ? res.currentSession
                      : (effectiveSessions[0] || '2025-26')
              const normalizedSessionClasses: Record<string, ClassInfo[]> = {}
              let needsPush = false
              for (const [sess, list] of Object.entries(res.sessionClasses || {})) {
                if (allowedSessions.has(sess)) {
                  const normalized = normalizeClassList(list)
                  const localForSess = state.sessionClasses?.[sess] || (sess === activeSession ? state.classes : [])
                  const merged = mergeClassLists(localForSess, normalized)
                  normalizedSessionClasses[sess] = merged
                  const serverClassIds = new Set(normalized.map((c) => c.id))
                  if (
                    localForSess.some(
                      (lc) =>
                        !serverClassIds.has(lc.id) ||
                        (lc.subjectIds?.length ?? 0) > 0 ||
                        (lc.sections || []).some((ls) => (ls.subjectIds?.length ?? 0) > 0)
                    )
                  ) {
                    needsPush = true
                  }
                }
              }
              const mergedSessionClasses: Record<string, ClassInfo[]> = {}
              for (const [sess, list] of Object.entries(state.sessionClasses || {})) {
                if (allowedSessions.has(sess)) {
                  mergedSessionClasses[sess] = list
                  if (!res.sessionClasses?.[sess] && Array.isArray(list) && list.length > 0) {
                    needsPush = true
                  }
                }
              }
              const serverSessionSet = new Set(res.sessions || [])
              if (effectiveSessions.some((s) => !serverSessionSet.has(s))) {
                needsPush = true
              }
              Object.assign(mergedSessionClasses, normalizedSessionClasses)

              const mergedSessionRoutines: Record<string, any[]> = {}
              for (const [sess, list] of Object.entries(state.sessionRoutines || {})) {
                if (allowedSessions.has(sess)) {
                  mergedSessionRoutines[sess] = list
                }
              }
              if (state.routines.length > 0 && (!mergedSessionRoutines[activeSession] || mergedSessionRoutines[activeSession].length === 0)) {
                mergedSessionRoutines[activeSession] = state.routines
              }
              const serverSessionRoutines = res.sessionRoutines && Object.keys(res.sessionRoutines).length > 0
                ? res.sessionRoutines
                : (Array.isArray(res.routines) && res.routines.length > 0 ? { [activeSession]: res.routines } : {})
              for (const [sess, list] of Object.entries(serverSessionRoutines)) {
                if (allowedSessions.has(sess)) {
                  const localForSess = mergedSessionRoutines[sess] || []
                  const { merged, hasLocalAdditions } = mergeRoutineLists(localForSess, list || [])
                  mergedSessionRoutines[sess] = merged
                  if (hasLocalAdditions) needsPush = true
                }
              }
              for (const [sess, list] of Object.entries(mergedSessionRoutines)) {
                if (!serverSessionRoutines[sess] && Array.isArray(list) && list.length > 0) {
                  needsPush = true
                }
              }
              const activeClasses = mergedSessionClasses[activeSession] || []
              const activeRoutines = mergedSessionRoutines[activeSession] || (Array.isArray(res.routines) ? res.routines : [])
              set((prev) => ({
                classes: activeClasses,
                routines: activeRoutines,
                sessionClasses: mergedSessionClasses,
                sessionRoutines: mergedSessionRoutines,
                institution: {
                  ...prev.institution,
                  sessions: effectiveSessions,
                  currentSession: activeSession,
                  ...(res.breaks && res.breaks.length > 0 ? { breaks: res.breaks } : {}),
                  ...(res.startTime ? { startTime: res.startTime } : {}),
                  ...(res.endTime ? { endTime: res.endTime } : {}),
                },
                serverSynced: true,
                syncing: false,
              }))
              if (needsPush || pendingOfflinePush) {
                void queueServerSync(_get)
              }
            } else if (hasServerClasses || hasServerRoutines) {
              const adoptServerDefaultSession = !hasPersistedInst && !state.serverSynced && !pendingOfflinePush
              const effectiveSessions = isRecentExplicitDelete()
                ? (state.institution.sessions && state.institution.sessions.length > 0 ? state.institution.sessions : (res.sessions || []))
                : (adoptServerDefaultSession && Array.isArray(res.sessions) && res.sessions.length > 0
                    ? Array.from(new Set(res.sessions))
                    : Array.from(new Set([...(state.institution.sessions || []), ...(res.sessions || [])])))
              const allowedSessions = new Set(effectiveSessions)
              const defaultSession = res.currentSession || currentSession || res.sessions?.[0] || '2025-26'
              const activeSession =
                adoptServerDefaultSession && res.currentSession && allowedSessions.has(res.currentSession)
                  ? res.currentSession
                  : (state.institution.currentSession && allowedSessions.has(state.institution.currentSession))
                    ? state.institution.currentSession
                    : defaultSession
              const isCurrentSameAsServerDefault = activeSession === defaultSession
              const normalizedServerClasses = normalizeClassList(res.classes || [])
              const mergedActiveClasses = mergeClassLists(state.classes, normalizedServerClasses)
              const newSessionClasses: Record<string, ClassInfo[]> = {}
              for (const [sess, list] of Object.entries(state.sessionClasses || {})) {
                if (allowedSessions.has(sess)) {
                  newSessionClasses[sess] = list
                }
              }
              newSessionClasses[defaultSession] = mergedActiveClasses

              const newSessionRoutines: Record<string, any[]> = {}
              for (const [sess, list] of Object.entries(state.sessionRoutines || {})) {
                if (allowedSessions.has(sess)) {
                  newSessionRoutines[sess] = list
                }
              }
              let needsRoutinePush = false
              const serverRoutinesBySess = res.sessionRoutines && Object.keys(res.sessionRoutines).length > 0
                ? res.sessionRoutines
                : { [defaultSession]: res.routines || [] }
              for (const [sess, list] of Object.entries(serverRoutinesBySess)) {
                if (allowedSessions.has(sess)) {
                  const localForSess = newSessionRoutines[sess] || (sess === activeSession ? state.routines : [])
                  const { merged, hasLocalAdditions } = mergeRoutineLists(localForSess, list || [])
                  newSessionRoutines[sess] = merged
                  if (hasLocalAdditions) needsRoutinePush = true
                }
              }

              const activeClasses = isCurrentSameAsServerDefault ? mergedActiveClasses : (newSessionClasses[activeSession] || [])
              const activeRoutines = newSessionRoutines[activeSession] || (isCurrentSameAsServerDefault ? (res.routines || []) : [])
              set((prev) => ({
                classes: activeClasses,
                routines: activeRoutines,
                sessionClasses: newSessionClasses,
                sessionRoutines: newSessionRoutines,
                institution: {
                  ...prev.institution,
                  sessions: effectiveSessions,
                  currentSession: activeSession,
                  ...(res.breaks && res.breaks.length > 0 ? { breaks: res.breaks } : {}),
                  ...(res.startTime ? { startTime: res.startTime } : {}),
                  ...(res.endTime ? { endTime: res.endTime } : {}),
                },
                serverSynced: true,
                syncing: false,
              }))
              const serverClassIdSet = new Set(normalizedServerClasses.map((c) => c.id))
              const serverSessSet = new Set(res.sessions || [])
              if (
                pendingOfflinePush ||
                needsRoutinePush ||
                effectiveSessions.some((s) => !serverSessSet.has(s)) ||
                state.classes.some(
                  (lc) =>
                    !serverClassIdSet.has(lc.id) ||
                    (lc.subjectIds?.length ?? 0) > 0 ||
                    (lc.sections || []).some((ls) => (ls.subjectIds?.length ?? 0) > 0)
                )
              ) {
                void queueServerSync(_get)
              }
            } else if (
              state.classes.length > 0 ||
              Object.keys(state.sessionClasses).length > 0 ||
              state.routines.length > 0 ||
              Object.values(state.sessionRoutines || {}).some((r) => Array.isArray(r) && r.length > 0)
            ) {
              // Local store has classes/routines but database is empty: push local classes to server
              await classesApi.update({
                classes: state.classes,
                routines: state.routines,
                sessionClasses: state.sessionClasses,
                sessionRoutines: state.sessionRoutines,
                sessions: state.institution.sessions,
                currentSession: state.institution.currentSession,
                schoolId: slugOrId,
              })
              clearPendingClassSync(slug)
              set({ serverSynced: true, syncing: false })
            } else {
              const effectiveSessions = isRecentExplicitDelete()
                ? (state.institution.sessions && state.institution.sessions.length > 0 ? state.institution.sessions : (res.sessions || []))
                : Array.from(new Set([...(state.institution.sessions || []), ...(res.sessions || [])]))
              const allowedSessions = new Set(effectiveSessions)
              const activeSession = (state.institution.currentSession && allowedSessions.has(state.institution.currentSession))
                ? state.institution.currentSession
                : (res.currentSession && allowedSessions.has(res.currentSession))
                  ? res.currentSession
                  : (effectiveSessions[0] || '2025-26')
              set((prev) => ({
                institution: {
                  ...prev.institution,
                  ...(effectiveSessions.length > 0 ? { sessions: effectiveSessions } : {}),
                  currentSession: activeSession,
                  ...(res.breaks && res.breaks.length > 0 ? { breaks: res.breaks } : {}),
                  ...(res.startTime ? { startTime: res.startTime } : {}),
                  ...(res.endTime ? { endTime: res.endTime } : {}),
                },
                serverSynced: true,
                syncing: false,
              }))
            }
          } else {
            set({ serverSynced: true, syncing: false })
          }
        } catch (err) {
          console.warn('[classStore] syncFromServer failed:', err)
          set({ serverSynced: isLocalComputerMode(), syncing: false })
        }
      },

      syncToServer: async () => {
        set({ syncing: true })
        const effectiveSlug = getSlug() || (typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem('edutech_viewing_id') || sessionStorage.getItem('edutech_school_id')) : undefined) || undefined
        try {
          const state = _get()
          await classesApi.update({
            classes: state.classes,
            routines: state.routines,
            sessionClasses: state.sessionClasses,
            sessionRoutines: state.sessionRoutines,
            sessions: state.institution.sessions,
            currentSession: state.institution.currentSession,
            schoolId: effectiveSlug,
          })
          clearPendingClassSync(effectiveSlug)
          set({ serverSynced: true, syncing: false })
        } catch (err) {
          console.warn('[classStore] syncToServer failed:', err)
          markPendingClassSync(effectiveSlug)
          set({ syncing: false })
        }
      },
    }),
    {
      name: 'edutech-classes',
      storage: createNamespacedStorage('edutech-classes'),
      version: 7,
      migrate: (persistedState: any, version: number) => {
        if (version === 0) {
          const inst = persistedState?.institution
          if (inst && !inst.breaks) {
            inst.breaks = inst.breakStart
              ? [{ id: 'BRK-1', label: 'Tiffin', start: inst.breakStart, end: inst.breakEnd || '11:30' }]
              : [{ id: 'BRK-1', label: 'Tiffin', start: '11:00', end: '11:30' }]
            delete inst.breakStart
            delete inst.breakEnd
          }
        }
        if (version < 2) {
          const inst = persistedState?.institution
          if (inst && !inst.currentSession) {
            inst.currentSession = '2025-26'
            inst.sessions = ['2024-25', '2025-26']
          }
          if (!persistedState?.sessionClasses) {
            persistedState.sessionClasses = { '2025-26': persistedState.classes || [] }
            persistedState.sessionRoutines = { '2025-26': persistedState.routines || [] }
          }
        }
        if (version < 3) {
          const allClasses = persistedState?.sessionClasses?.['2025-26'] || persistedState?.classes || []
          allClasses.forEach((c: any) => {
            if (!c.subjectIds) c.subjectIds = []
          })
        }
        if (version < 4) {
          const currentSession = persistedState?.institution?.currentSession
          if (currentSession && persistedState?.sessionRoutines?.[currentSession]) {
            const sourceRoutines = persistedState.sessionRoutines[currentSession]
            const sourceClasses = persistedState?.sessionClasses?.[currentSession] || []
            const classIds = new Set(sourceClasses.map((c: any) => c.id))
            const filteredRoutines = sourceRoutines.filter((r: any) => classIds.has(r.classId))
            persistedState.sessionRoutines[currentSession] = filteredRoutines
          }
        }
        if (version < 5) {
          const inst = persistedState?.institution
          if (inst) {
            if (!inst.logo) inst.logo = ''
            if (!inst.motto) inst.motto = ''
            if (!inst.mottoBn) inst.mottoBn = ''
            if (!inst.eiin) inst.eiin = ''
            if (!inst.subjects) inst.subjects = []
          }
        }
        if (version < 6) {
          const inst = persistedState?.institution
          if (inst && !inst.brandName) inst.brandName = 'SOMONNOY'
        }
        if (version < 7) {
          const inst = persistedState?.institution
          if (inst) {
            if (!inst.lightColors) inst.lightColors = { ...defaultThemeColors }
            if (!inst.darkColors) inst.darkColors = { ...defaultThemeColorsDark }
          }
        }
        return persistedState
      },
    }
  )
)

registerStoreReset(() => {
  const slug = getSlug()
  const permMode = slug ? getPermanentStorageModeSync(slug) : null
  const permTg = slug ? getPermanentTelegramSync(slug) : null
  useClassStore.setState({
    institution: {
      ...defaultInstitution,
      ...(permMode ? { storageMode: permMode } : {}),
      ...(permTg ? { telegramBackup: permTg } : {}),
    },
    classes: [],
    routines: [],
    sessionClasses: {},
    sessionRoutines: {},
  })
})

registerStoreLoad(() => {
  const slug = getSlug()
  try {
    const key = slug ? `edutech-classes_${slug}` : 'edutech-classes'
    const raw = localStorage.getItem(key)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed?.state) {
        const st = parsed.state
        const curSession = st.institution?.currentSession || '2025-26'
        let effectiveClasses = st.classes || []
        if (effectiveClasses.length === 0 && st.sessionClasses) {
          effectiveClasses = st.sessionClasses[curSession] || Object.values(st.sessionClasses)[0] || []
        }
        let effectiveRoutines = st.routines || []
        if (effectiveRoutines.length === 0 && st.sessionRoutines) {
          effectiveRoutines = st.sessionRoutines[curSession] || Object.values(st.sessionRoutines)[0] || []
        }
        useClassStore.setState({
          ...st,
          classes: effectiveClasses,
          routines: effectiveRoutines,
        })
      }
    } else if (slug) {
      useClassStore.setState({
        institution: { ...defaultInstitution },
        classes: [],
        routines: [],
        sessionClasses: {},
        sessionRoutines: {},
      })
    }
    const permMode = getPermanentStorageModeSync(slug)
    const permTg = getPermanentTelegramSync(slug)
    if (permMode || permTg) {
      const current = useClassStore.getState().institution
      useClassStore.setState({
        institution: {
          ...current,
          ...(permMode ? { storageMode: permMode } : {}),
          ...(permTg ? { telegramBackup: permTg } : {}),
        },
      })
    }
  } catch {
    /* ignore */
  }
})
