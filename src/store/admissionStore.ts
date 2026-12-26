import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useMemo } from 'react'
import type { StudentAdmission } from '@/pages/students/admission/types'
export type { StudentAdmission } from '@/pages/students/admission/types'
import { useClassStore } from './classStore'
import { createNamespacedStorage, registerStoreReset, registerStoreLoad, flushPendingWrites, getSlug } from '@/lib/storage'
import { flushVaultWrites } from '@/lib/vault/vault'
import { markExplicitUserDelete } from '@/lib/vault/bridge'
import { studentsApi } from '@/lib/api'
import { isLocalComputerMode } from '@/lib/storageMode'
import { serverStudentToStudent, studentToPayload } from '@/lib/studentMappers'

function normalizeClassName(raw: string, classes: { id: string; name: string }[]): string {
  if (!raw) return raw
  if (/^\d+$/.test(raw)) {
    const num = raw.replace(/^0+/, '')
    const match = classes.find((cls) => cls.name === `Class ${num}`)
    return match ? match.name : raw
  }
  return raw
}

interface AdmissionState {
  students: StudentAdmission[]
  serverSynced: boolean
  syncing: boolean
  syncError: string | null

  syncFromServer: () => Promise<void>
  addStudent: (student: StudentAdmission) => void
  bulkAddStudents: (students: StudentAdmission[]) => void
  updateStudent: (id: string, data: Partial<StudentAdmission>) => void
  bulkUpdateStudents: (updates: Array<{ id: string; data: Partial<StudentAdmission> }>) => void
  deleteStudent: (id: string) => void
  approveStudent: (id: string, billingDate?: string) => void
  rejectStudent: (id: string) => void
  deactivateStudent: (id: string, inactiveAt: string, inactiveReason: string) => void
  reactivateStudent: (id: string, billingDate?: string) => void
  toggleStudentActive: (id: string) => void
  getNextId: () => string
}

let syncPromise: Promise<void> | null = null
let lastSyncAt = 0
const SYNC_MIN_INTERVAL_MS = 1500

export const useAdmissionStore = create<AdmissionState>()(
  persist(
    (set, get) => ({
      students: [],
      serverSynced: false,
      syncing: false,
      syncError: null,

      syncFromServer: async () => {
        // When in Local Computer mode, cloud database sync is stopped completely;
        // students stay in local computer storage (JSON/localStorage).
        if (isLocalComputerMode()) {
          set({ syncing: false, serverSynced: true, syncError: null })
          return
        }

        if (syncPromise) return syncPromise
        const current = get()
        if (current.serverSynced && Date.now() - lastSyncAt < SYNC_MIN_INTERVAL_MS) return
        if (!current.serverSynced) set({ syncing: true, syncError: null })

        syncPromise = (async () => {
          try {
            const pageSize = 1000
            const firstPage = await studentsApi.list({ page: 1, pageSize })
            const allRecords = [...(firstPage.students || [])]
            const totalPages = Math.max(1, Number(firstPage.totalPages || 1))

            // Fetch remaining pages in small concurrent chunks so schools with >1,000 students load completely
            for (let p = 2; p <= totalPages; p += 4) {
              const batch: Promise<Awaited<ReturnType<typeof studentsApi.list>>>[] = []
              for (let k = p; k < p + 4 && k <= totalPages; k++) {
                batch.push(studentsApi.list({ page: k, pageSize }))
              }
              const pages = await Promise.all(batch)
              for (const pg of pages) {
                if (Array.isArray(pg.students)) allRecords.push(...pg.students)
              }
            }

            const dedupMap = new Map<string, StudentAdmission>()
            for (const raw of allRecords) {
              const mapped = serverStudentToStudent(raw)
              dedupMap.set(mapped.id, mapped)
            }
            const serverStudents = Array.from(dedupMap.values())

            // In cloud mode, server is authoritative
            set({
              students: serverStudents,
              serverSynced: true,
              syncing: false,
              syncError: null,
            })
            lastSyncAt = Date.now()
          } catch (err: any) {
            console.warn('[admissionStore] syncFromServer failed, falling back to local cache:', err?.message || err)
            set({ syncing: false, serverSynced: true, syncError: err?.message || 'Sync failed' })
          } finally {
            syncPromise = null
          }
        })()

        return syncPromise
      },

      addStudent: (student) => {
        const curSession = useClassStore.getState().institution.currentSession || '2025-26'
        const withSession = {
          ...student,
          academicYear: student.academicYear || curSession,
        }
        set((state) => ({ students: [withSession, ...state.students] }))
        flushPendingWrites()
        void flushVaultWrites()
        if (!isLocalComputerMode()) {
          studentsApi.create(studentToPayload(withSession)).catch((err) => {
            console.error('[admissionStore] background create failed:', err)
          })
        }
      },

      bulkAddStudents: (newStudents) => {
        if (!newStudents || newStudents.length === 0) return
        const curSession = useClassStore.getState().institution.currentSession || '2025-26'
        const withSession = newStudents.map((s) => ({
          ...s,
          academicYear: s.academicYear || curSession,
        }))
        set((state) => {
          const newMap = new Map(withSession.map((s) => [s.id, s]))
          const untouched = state.students.filter((s) => !newMap.has(s.id))
          return { students: [...withSession, ...untouched] }
        })
        flushPendingWrites()
        void flushVaultWrites()
        if (!isLocalComputerMode()) {
          studentsApi.bulkSave(withSession.map(studentToPayload)).catch((err) => {
            console.error('[admissionStore] background bulkSave failed:', err)
          })
        }
      },

      updateStudent: (id, data) => {
        const today = new Date().toISOString().split('T')[0]
        set((state) => ({
          students: state.students.map((s) => (s.id === id ? { ...s, ...data, updatedAt: today } : s)),
        }))
        flushPendingWrites()
        void flushVaultWrites()
        if (!isLocalComputerMode()) {
          studentsApi.update(id, studentToPayload(data)).catch((err) => {
            console.error('[admissionStore] background update failed:', err)
          })
        }
      },

      bulkUpdateStudents: (updates) => {
        if (!updates || updates.length === 0) return
        const today = new Date().toISOString().split('T')[0]
        const updateMap = new Map<string, Partial<StudentAdmission>>()
        for (const u of updates) {
          updateMap.set(u.id, u.data)
        }
        set((state) => ({
          students: state.students.map((s) => {
            const patch = updateMap.get(s.id)
            return patch ? { ...s, ...patch, updatedAt: today } : s
          }),
        }))
        flushPendingWrites()
        void flushVaultWrites()
        if (!isLocalComputerMode()) {
          const payloadList = updates.map((u) => ({
            id: u.id,
            ...studentToPayload(u.data),
          }))
          studentsApi.bulkSave(payloadList).catch((err) => {
            console.error('[admissionStore] background bulk update failed:', err)
          })
        }
      },

      deleteStudent: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          students: state.students.filter((s) => s.id !== id),
        }))
        flushPendingWrites()
        void flushVaultWrites()
        if (!isLocalComputerMode()) {
          studentsApi.delete(id).catch((err) => {
            console.error('[admissionStore] background delete failed:', err)
          })
        }
      },

      approveStudent: (id, billingDate) => {
        const today = new Date().toISOString().split('T')[0]
        set((state) => ({
          students: state.students.map((s) =>
            s.id === id
              ? {
                  ...s,
                  status: 'approved',
                  active: true,
                  approvedAt: today,
                  updatedAt: today,
                  billingDate: billingDate || s.billingDate,
                }
              : s
          ),
        }))
        flushPendingWrites()
        void flushVaultWrites()
        if (!isLocalComputerMode()) {
          studentsApi.update(id, {
            status: 'approved',
            active: true,
            approvedAt: today,
            billingDate: billingDate || undefined,
          }).catch((err) => {
            console.error('[admissionStore] background approve failed:', err)
          })
        }
      },

      rejectStudent: (id) => {
        const today = new Date().toISOString().split('T')[0]
        set((state) => ({
          students: state.students.map((s) =>
            s.id === id ? { ...s, status: 'rejected', updatedAt: today } : s
          ),
        }))
        flushPendingWrites()
        void flushVaultWrites()
        if (!isLocalComputerMode()) {
          studentsApi.update(id, { status: 'rejected' }).catch((err) => {
            console.error('[admissionStore] background reject failed:', err)
          })
        }
      },

      toggleStudentActive: (id) => {
        const today = new Date().toISOString().split('T')[0]
        let newActive = true
        set((state) => ({
          students: state.students.map((s) => {
            if (s.id === id) {
              newActive = s.active === false ? true : false
              return { ...s, active: newActive, updatedAt: today }
            }
            return s
          }),
        }))
        flushPendingWrites()
        void flushVaultWrites()
        if (!isLocalComputerMode()) {
          studentsApi.update(id, { active: newActive }).catch((err) => {
            console.error('[admissionStore] background toggleActive failed:', err)
          })
        }
      },

      deactivateStudent: (id, inactiveAt, inactiveReason) => {
        const today = new Date().toISOString().split('T')[0]
        set((state) => ({
          students: state.students.map((s) =>
            s.id === id
              ? { ...s, active: false, inactiveAt, inactiveReason, updatedAt: today }
              : s
          ),
        }))
        flushPendingWrites()
        void flushVaultWrites()
        if (!isLocalComputerMode()) {
          studentsApi.update(id, { active: false, inactiveAt, inactiveReason }).catch((err) => {
            console.error('[admissionStore] background deactivate failed:', err)
          })
        }
      },

      reactivateStudent: (id, billingDate) => {
        const today = new Date().toISOString().split('T')[0]
        set((state) => ({
          students: state.students.map((s) =>
            s.id === id
              ? { ...s, active: true, inactiveAt: undefined, inactiveReason: undefined, billingDate: billingDate || s.billingDate, updatedAt: today }
              : s
          ),
        }))
        flushPendingWrites()
        void flushVaultWrites()
        if (!isLocalComputerMode()) {
          studentsApi.update(id, { active: true, billingDate: billingDate || undefined, inactiveAt: null, inactiveReason: null }).catch((err) => {
            console.error('[admissionStore] background reactivate failed:', err)
          })
        }
      },

      getNextId: () => {
        const year = new Date().getFullYear()
        const existing = get().students
          .filter((s) => s.id.startsWith(`ET-${year}-`))
          .map((s) => parseInt(s.id.split('-')[2], 10))
          .filter((n) => !isNaN(n))
        const maxNum = existing.length > 0 ? Math.max(...existing) : 9999
        const num = String(maxNum + 1).padStart(5, '0')
        return `ET-${year}-${num}`
      },
    }),
    {
      name: 'edutech-admissions',
      storage: createNamespacedStorage('edutech-admissions', undefined, { debounce: true }),
      version: 4,
      migrate: (persistedState: any, version: number) => {
        if (version < 3) {
          persistedState = { ...persistedState, students: [] }
        }
        const classes = useClassStore.getState().classes
        const students = (persistedState?.students || []).map((s: StudentAdmission) => ({
          ...s,
          class: normalizeClassName(s.class, classes),
          active: s.active !== undefined ? s.active : s.status === 'approved',
        }))
        return { ...persistedState, students }
      },
    }
  )
)

import { isMatchingSession } from '@/lib/classStudentCount'

export function useSessionStudents() {
  const students = useAdmissionStore((s) => s.students)
  const currentSession = useClassStore((s) => s.institution.currentSession)
  return useMemo(() => {
    if (!students || students.length === 0) return []
    if (!currentSession) return students

    // Strictly return only students belonging to the current session
    return students.filter((s) => isMatchingSession(s.academicYear, currentSession))
  }, [students, currentSession])
}

registerStoreReset(() => {
  useAdmissionStore.setState({ students: [], serverSynced: false, syncing: false, syncError: null })
})

registerStoreLoad(() => {
  const slug = getSlug()
  try {
    const key = slug ? `edutech-admissions_${slug}` : 'edutech-admissions'
    const raw = localStorage.getItem(key) || (slug ? localStorage.getItem('edutech-admissions') : null)
    if (raw) {
      const parsed = JSON.parse(raw)
      const st = parsed?.state || parsed
      if (st?.students) {
        useAdmissionStore.setState(st)
      }
    }
  } catch {
    /* ignore */
  }
})
