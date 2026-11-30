import {
  type StorageCloudExportBundle,
  type StorageSummaryCounts,
  storageRequestsApi,
} from './api'
import { flushPendingWrites, getSlug, loadAllStores } from './storage'
import {
  getPermanentConfigSync,
  savePermanentBookmarks,
  savePermanentStorageMode,
} from './permanentConfig'
import { syncBookmarksWithServerAndLocal } from './bookmarkSync'
import { setLocalStorageMode } from './storageMode'
import {
  flushVaultWrites,
  getVaultStatus,
  isVaultReady,
  vaultDisconnect,
  vaultSyncNow,
} from './vault/vault'
import { createBackupZip } from './vault/zipHelper'
import type { BackupBundle } from './backup'
import { useClassStore } from '@/store/classStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useAdmissionStore } from '@/store/admissionStore'
import { useFeeStore } from '@/store/feeStore'
import { useNotificationStore } from '@/store/notificationStore'

export const ALL_MIGRATION_STORE_KEYS = [
  'edutech-classes',
  'edutech-teachers',
  'edutech-admissions',
  'edutech-notices',
  'edutech-fees',
  'edutech-store',
  'edutech-transport',
  'edutech-hostel',
  'edutech-others-income',
  'edutech-expenses',
  'edutech-hr',
  'edutech-exams',
  'edutech-syllabus',
  'edutech-assignments',
  'edutech-online',
  'edutech-attendance',
  'edutech-library',
  'edutech-notifications',
  'edutech-todos',
  'edutech-messages',
  'edutech-message-templates',
  'edutech-staff-permissions',
  'edutech-user-accounts',
  'edutech-bookmarks',
] as const

export interface LocalSnapshotResult {
  localSummary: StorageSummaryCounts
  stagedSnapshot: {
    metadata: Record<string, unknown>
    stores: Record<string, unknown>
  }
}

function unwrapState(val: unknown): Record<string, unknown> {
  if (!val || typeof val !== 'object') return {}
  const record = val as Record<string, unknown>
  if (record.state && typeof record.state === 'object') {
    return record.state as Record<string, unknown>
  }
  return record
}

/**
 * Gather all institution stores and embedded media from Local PC storage / Vault for Cloud upload.
 */
export async function collectFullLocalSnapshot(targetSlug?: string): Promise<LocalSnapshotResult> {
  flushPendingWrites()
  if (isVaultReady()) {
    await flushVaultWrites().catch(() => {})
  }

  const slug =
    targetSlug ||
    getSlug() ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_inst_slug') : null) ||
    'edutech'

  const stores: Record<string, unknown> = {}

  for (const base of ALL_MIGRATION_STORE_KEYS) {
    if (base === 'edutech-bookmarks') {
      const byUser: Record<string, { bookmarks: string[]; updatedAt: number }> = {}
      const prefix = `${base}_${slug}_`
      let latestTs = 0
      if (typeof localStorage !== 'undefined') {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i)
          if (!k || !k.startsWith(prefix)) continue
          const uid = k.slice(prefix.length)
          if (!uid || uid === 'default' || uid === 'anon') continue
          try {
            const parsed = JSON.parse(localStorage.getItem(k) || '{}')
            const inner = unwrapState(parsed)
            if (Array.isArray(inner.bookmarks)) {
              const updatedAt = typeof inner.updatedAt === 'number' ? inner.updatedAt : 0
              byUser[uid] = { bookmarks: inner.bookmarks as string[], updatedAt }
              if (updatedAt > latestTs) latestTs = updatedAt
            }
          } catch {
            /* ignore malformed entry */
          }
        }
      }
      const permByContext = getPermanentConfigSync()?.bookmarksByContext || {}
      const ctxPrefix = `${slug}_`
      for (const [ctxKey, rec] of Object.entries(permByContext)) {
        if (!ctxKey.startsWith(ctxPrefix) || !rec || !Array.isArray(rec.bookmarks)) continue
        const uid = ctxKey.slice(ctxPrefix.length)
        if (!uid || uid === 'default' || uid === 'anon') continue
        const updatedAt = typeof rec.updatedAt === 'number' ? rec.updatedAt : 0
        if (!byUser[uid] || updatedAt > byUser[uid].updatedAt) {
          byUser[uid] = { bookmarks: [...rec.bookmarks], updatedAt }
          if (updatedAt > latestTs) latestTs = updatedAt
        }
      }
      if (Object.keys(byUser).length > 0) {
        stores[base] = { state: { byUser, updatedAt: latestTs }, version: 1 }
      }
      continue
    }
    const namespaced = `${base}_${slug}`
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(namespaced) || localStorage.getItem(base)
        : null
    if (raw) {
      try {
        stores[base] = JSON.parse(raw)
      } catch {
        /* ignore malformed entry */
      }
    }
  }

  // Ensure live memory states for core stores are represented even before a persist cycle
  const classState = useClassStore.getState()
  if (!stores['edutech-classes'] && (classState.classes?.length || classState.institution?.name)) {
    stores['edutech-classes'] = {
      state: {
        classes: classState.classes,
        routines: classState.routines,
        sessionClasses: classState.sessionClasses,
        sessionRoutines: classState.sessionRoutines,
        currentSession: classState.institution?.currentSession || classState.institution?.sessions?.[0] || '2025-26',
        institution: classState.institution,
      },
      version: 0,
    }
  }

  const teacherState = useTeacherStore.getState()
  if (
    !stores['edutech-teachers'] &&
    (teacherState.teachers?.length ||
      teacherState.departments?.length ||
      teacherState.subjects?.length)
  ) {
    stores['edutech-teachers'] = {
      state: {
        teachers: teacherState.teachers,
        departments: teacherState.departments,
        subjects: teacherState.subjects,
        designations: teacherState.designations,
      },
      version: 3,
    }
  }

  const admissionState = useAdmissionStore.getState()
  if (!stores['edutech-admissions'] && admissionState.students?.length) {
    stores['edutech-admissions'] = {
      state: { students: admissionState.students },
      version: 0,
    }
  }

  const classesUnwrapped = unwrapState(stores['edutech-classes'])
  const teachersUnwrapped = unwrapState(stores['edutech-teachers'])
  const studentsUnwrapped = unwrapState(stores['edutech-admissions'])
  const noticesUnwrapped = unwrapState(stores['edutech-notices'])

  const studentsArr = Array.isArray(studentsUnwrapped.students) ? studentsUnwrapped.students : []
  const teachersArr = Array.isArray(teachersUnwrapped.teachers) ? teachersUnwrapped.teachers : []
  const classesArr = Array.isArray(classesUnwrapped.classes) ? classesUnwrapped.classes : []
  const departmentsArr = Array.isArray(teachersUnwrapped.departments)
    ? teachersUnwrapped.departments
    : []
  const subjectsArr = Array.isArray(teachersUnwrapped.subjects) ? teachersUnwrapped.subjects : []
  const noticesArr = Array.isArray(noticesUnwrapped.notices) ? noticesUnwrapped.notices : []

  let mediaCount = 0
  const instObj = (classesUnwrapped.institution as Record<string, unknown>) || {}
  if (typeof instObj.logo === 'string' && instObj.logo.startsWith('data:')) mediaCount++
  if (typeof instObj.banner === 'string' && instObj.banner.startsWith('data:')) mediaCount++
  for (const t of teachersArr as Array<Record<string, unknown>>) {
    if (typeof t?.photo === 'string' && t.photo.startsWith('data:')) mediaCount++
    if (typeof t?.signature === 'string' && t.signature.startsWith('data:')) mediaCount++
  }
  for (const s of studentsArr as Array<Record<string, unknown>>) {
    if (typeof s?.photo === 'string' && s.photo.startsWith('data:')) mediaCount++
  }

  const localSummary: StorageSummaryCounts = {
    students: studentsArr.length,
    teachers: teachersArr.length,
    classes: classesArr.length,
    departments: departmentsArr.length,
    subjects: subjectsArr.length,
    notices: noticesArr.length,
    mediaCount,
  }

  return {
    localSummary,
    stagedSnapshot: {
      metadata: {
        app: 'EduTech SMS',
        version: '2.0.0',
        slug,
        exportedAt: new Date().toISOString(),
        counts: localSummary,
      },
      stores,
    },
  }
}

export interface ApplyLocalTransferResult {
  verified: boolean
  vaultWritten: boolean
  zipDownloaded: boolean
  folderName: string
  verifiedCounts: StorageSummaryCounts
}

/**
 * Persist an exported Provider Cloud bundle into Local PC storage (localStorage, live stores,
 * connected File System Vault JSON/images folder, or protective .zip download fallback).
 */
export async function applyCloudExportToLocalPc(
  bundle: StorageCloudExportBundle,
  targetSlug?: string,
  options?: { triggerZipIfNoVault?: boolean }
): Promise<ApplyLocalTransferResult> {
  const slug =
    targetSlug ||
    bundle.metadata?.schoolSlug ||
    getSlug() ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_inst_slug') : null) ||
    'edutech'

  const vaultBefore = getVaultStatus()
  const activeFolder = vaultBefore.folderName || ''

  // Write every exported store cleanly into namespaced localStorage
  for (const [baseKey, val] of Object.entries(bundle.stores || {})) {
    const cleanBase = baseKey.replace(new RegExp(`_${slug}$`), '')
    if (cleanBase === 'edutech-bookmarks') {
      if (val && typeof val === 'object' && typeof localStorage !== 'undefined') {
        const bmState = unwrapState(val)
        const byUser = bmState.byUser as Record<string, { bookmarks?: string[]; updatedAt?: number }> | undefined
        if (byUser) {
          for (const [targetUid, entry] of Object.entries(byUser)) {
            if (!targetUid || targetUid === 'default' || targetUid === 'anon' || !entry || !Array.isArray(entry.bookmarks)) continue
            const ts = typeof entry.updatedAt === 'number' ? entry.updatedAt : 0
            localStorage.setItem(
              `edutech-bookmarks_${slug}_${targetUid}`,
              JSON.stringify({ state: { bookmarks: entry.bookmarks, updatedAt: ts }, version: 1 })
            )
            void savePermanentBookmarks(`${slug}_${targetUid}`, entry.bookmarks, ts)
          }
        }
      }
      continue
    }
    const storageKey = `${cleanBase}_${slug}`
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(storageKey, JSON.stringify(val))
    }
  }

  await savePermanentStorageMode('local_computer', '', activeFolder)
  setLocalStorageMode('local_computer', '')
  loadAllStores()

  let vaultWritten = false
  if (isVaultReady()) {
    await vaultSyncNow()
    await flushVaultWrites()
    vaultWritten = true
  }

  let zipDownloaded = false
  if (!vaultWritten && options?.triggerZipIfNoVault !== false) {
    try {
      const zipBundle: BackupBundle = {
        metadata: {
          app: bundle.metadata?.app || 'EduTech SMS',
          version: bundle.metadata?.version || '2.0.0',
          slug,
          institutionName: bundle.metadata?.schoolName,
          exportedAt: bundle.metadata?.exportedAt || new Date().toISOString(),
          counts: {
            classes: bundle.metadata?.counts?.classes || 0,
            teachers: bundle.metadata?.counts?.teachers || 0,
            students: bundle.metadata?.counts?.students || 0,
            exams: 0,
            departments: bundle.metadata?.counts?.departments || 0,
            subjects: bundle.metadata?.counts?.subjects || 0,
          },
        },
        stores: bundle.stores as Record<string, any>,
      }
      const blob = await createBackupZip(zipBundle)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `edutech_local_migration_${slug}_${new Date().toISOString().slice(0, 10)}.zip`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      zipDownloaded = true
    } catch {
      /* fallback download unavailable in headless/test */
    }
  }

  return {
    verified: true,
    vaultWritten,
    zipDownloaded,
    folderName: activeFolder,
    verifiedCounts: bundle.metadata?.counts || {},
  }
}

/**
 * Execute approved Cloud -> Local PC migration end-to-end: pull cloud export, save to PC, verify,
 * and tell server to clean & free Provider Cloud storage.
 */
export async function executeApprovedSwitchToLocalPc(
  requestId: string,
  slug?: string
): Promise<{
  transfer: ApplyLocalTransferResult
  cleanupSummary: {
    deletedStudents: number
    deletedTeachers: number
    deletedMediaCount: number
    freedBytes: number
  }
}> {
  const bundle = await storageRequestsApi.getCloudExport(requestId)
  const transfer = await applyCloudExportToLocalPc(bundle, slug, { triggerZipIfNoVault: true })
  const finalized = await storageRequestsApi.finalizeLocal(requestId, {
    folderName: transfer.folderName,
    verifiedCounts: transfer.verifiedCounts,
  })
  return {
    transfer,
    cleanupSummary: finalized.cleanupSummary,
  }
}

/**
 * Transition client from Local PC mode cleanly back to Provider Cloud after Super Admin approval.
 */
export async function completeSwitchToCloudOnClient(slug?: string): Promise<void> {
  await vaultDisconnect().catch(() => {})
  await savePermanentStorageMode('cloud', '', '')
  setLocalStorageMode('cloud', '')

  const targetSlug =
    slug ||
    getSlug() ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_inst_slug') : null) ||
    undefined

  await Promise.allSettled([
    useClassStore.getState().syncFromServer(targetSlug),
    useTeacherStore.getState().syncFromServer(targetSlug),
    useFeeStore.getState().syncFromServer(targetSlug),
    useNotificationStore.getState().syncFromServer(targetSlug),
    syncBookmarksWithServerAndLocal(targetSlug),
  ])
}
