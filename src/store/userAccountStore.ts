import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createNamespacedStorage, registerStoreReset, registerStoreLoad, flushPendingWrites, getSlug } from '@/lib/storage'
import type { StudentAdmission } from '@/pages/students/admission/types'
import type { Teacher, Department } from '@/pages/teachers/types'
import {
  generateRandomPin,
  generateRandomPassword,
  buildStudentAndParentAccounts,
  buildTeacherAccounts,
} from './userAccountUtils'

export type AccountRole = 'student' | 'parent' | 'teacher'
export type AccountStatus = 'active' | 'locked' | 'pending'

export interface UserAccount {
  id: string
  schoolId: string
  schoolName: string
  role: AccountRole
  studentId: string
  staffId?: string
  studentNameEn: string
  studentNameBn: string
  guardianName?: string
  guardianRelation?: string
  department?: string
  designation?: string
  class: string
  section: string
  roll: string
  username: string
  password: string
  passwordChangedByUser?: boolean
  customUsername?: boolean
  phone: string
  email: string
  status: AccountStatus
  createdAt: string
  updatedAt: string
  lastLogin?: string
}

interface UserAccountState {
  accounts: UserAccount[]
  defaultEmployeePassword: string
  setAccounts: (accounts: UserAccount[]) => void
  setDefaultEmployeePassword: (password: string, applyToUnchanged?: boolean) => void
  addOrUpdateAccount: (acc: Partial<UserAccount> & { id: string }) => void
  updateUsername: (id: string, username: string) => void
  updatePassword: (id: string, password: string, changedByUser?: boolean) => void
  setEmployeePasswordByStaffId: (staffId: string, password: string, resetChangedFlag?: boolean) => void
  recordAccountLogin: (id: string) => void
  toggleAccountStatus: (id: string) => void
  setAccountStatus: (id: string, status: AccountStatus) => void
  bulkResetPasswords: (accountIds: string[], mode: 'random_pin' | 'random_pass' | 'default' | 'custom', customValue?: string) => void
  bulkSetStatus: (accountIds: string[], status: AccountStatus) => void
  syncFromStudents: (students: StudentAdmission[], school: { id: string; name: string; slug?: string }) => void
  syncFromTeachers: (teachers: Teacher[], school: { id: string; name: string; slug?: string }, departments?: Department[]) => void
  findAccount: (identifier: string, schoolId?: string | string[]) => UserAccount | undefined
}

export const useUserAccountStore = create<UserAccountState>()(
  persist(
    (set, get) => ({
      accounts: [],
      defaultEmployeePassword: '123456',

      setAccounts: (accounts) => {
        set({ accounts })
        flushPendingWrites()
      },

      setDefaultEmployeePassword: (password, applyToUnchanged = true) => {
        const clean = password.trim()
        if (!clean) return
        const now = new Date().toISOString().split('T')[0]
        set((state) => ({
          defaultEmployeePassword: clean,
          accounts: applyToUnchanged
            ? state.accounts.map((a) =>
                a.role === 'teacher' && !a.passwordChangedByUser
                  ? { ...a, password: clean, updatedAt: now }
                  : a
              )
            : state.accounts,
        }))
        flushPendingWrites()
      },

      addOrUpdateAccount: (data) => {
        set((state) => {
          const now = new Date().toISOString().split('T')[0]
          const idx = state.accounts.findIndex((a) => a.id === data.id)
          if (idx >= 0) {
            const next = [...state.accounts]
            next[idx] = { ...next[idx], ...data, updatedAt: now }
            return { accounts: next }
          }
          const newAcc: UserAccount = {
            id: data.id,
            schoolId: data.schoolId || '',
            schoolName: data.schoolName || '',
            role: data.role || 'student',
            studentId: data.studentId || '',
            staffId: data.staffId,
            studentNameEn: data.studentNameEn || '',
            studentNameBn: data.studentNameBn || '',
            guardianName: data.guardianName,
            guardianRelation: data.guardianRelation,
            department: data.department,
            designation: data.designation,
            class: data.class || '',
            section: data.section || '',
            roll: data.roll || '',
            username: (data.username || data.studentId || data.staffId || '').trim(),
            password: data.password || (data.role === 'teacher' ? get().defaultEmployeePassword : '123456'),
            passwordChangedByUser: data.passwordChangedByUser ?? false,
            customUsername: data.customUsername ?? false,
            phone: data.phone || '',
            email: data.email || '',
            status: data.status || 'active',
            createdAt: data.createdAt || now,
            updatedAt: now,
            lastLogin: data.lastLogin,
          }
          return { accounts: [newAcc, ...state.accounts] }
        })
        flushPendingWrites()
      },

      updateUsername: (id, username) => {
        const clean = username.trim()
        if (!clean) return
        set((state) => ({
          accounts: state.accounts.map((a) =>
            a.id === id ? { ...a, username: clean, customUsername: true, updatedAt: new Date().toISOString().split('T')[0] } : a
          ),
        }))
        flushPendingWrites()
      },

      updatePassword: (id, password, changedByUser = true) => {
        const clean = password.trim()
        if (!clean) return
        set((state) => ({
          accounts: state.accounts.map((a) =>
            a.id === id
              ? {
                  ...a,
                  password: clean,
                  passwordChangedByUser: changedByUser,
                  updatedAt: new Date().toISOString().split('T')[0],
                }
              : a
          ),
        }))
        flushPendingWrites()
      },

      setEmployeePasswordByStaffId: (staffId, password, resetChangedFlag = true) => {
        const clean = password.trim()
        if (!clean || !staffId) return
        const now = new Date().toISOString().split('T')[0]
        set((state) => ({
          accounts: state.accounts.map((a) => {
            if (a.staffId === staffId || a.studentId === staffId || a.username === staffId || a.id === `acc-tch-${staffId}`) {
              return {
                ...a,
                password: clean,
                passwordChangedByUser: resetChangedFlag ? false : a.passwordChangedByUser,
                updatedAt: now,
              }
            }
            return a
          }),
        }))
        flushPendingWrites()
      },

      recordAccountLogin: (id) => {
        const now = new Date().toISOString()
        set((state) => ({
          accounts: state.accounts.map((a) => (a.id === id ? { ...a, lastLogin: now } : a)),
        }))
        flushPendingWrites()
      },

      toggleAccountStatus: (id) => {
        set((state) => ({
          accounts: state.accounts.map((a) => {
            if (a.id !== id) return a
            const nextStatus: AccountStatus = a.status === 'active' ? 'locked' : 'active'
            return { ...a, status: nextStatus, updatedAt: new Date().toISOString().split('T')[0] }
          }),
        }))
        flushPendingWrites()
      },

      setAccountStatus: (id, status) => {
        set((state) => ({
          accounts: state.accounts.map((a) =>
            a.id === id ? { ...a, status, updatedAt: new Date().toISOString().split('T')[0] } : a
          ),
        }))
        flushPendingWrites()
      },

      bulkResetPasswords: (accountIds, mode, customValue) => {
        const idSet = new Set(accountIds)
        const now = new Date().toISOString().split('T')[0]
        const empDefault = get().defaultEmployeePassword || '123456'
        set((state) => ({
          accounts: state.accounts.map((a) => {
            if (!idSet.has(a.id)) return a
            let newPass = a.role === 'teacher' ? empDefault : '123456'
            if (mode === 'random_pin') newPass = generateRandomPin(6)
            else if (mode === 'random_pass') newPass = generateRandomPassword()
            else if (mode === 'custom' && customValue) newPass = customValue.trim()
            return { ...a, password: newPass, passwordChangedByUser: false, updatedAt: now }
          }),
        }))
        flushPendingWrites()
      },

      bulkSetStatus: (accountIds, status) => {
        const idSet = new Set(accountIds)
        const now = new Date().toISOString().split('T')[0]
        set((state) => ({
          accounts: state.accounts.map((a) =>
            idSet.has(a.id) ? { ...a, status, updatedAt: now } : a
          ),
        }))
        flushPendingWrites()
      },

      syncFromStudents: (students, school) => {
        if (!students || students.length === 0) return
        set((state) => {
          const map = new Map<string, UserAccount>()
          state.accounts.forEach((acc) => map.set(acc.id, acc))
          const generated = buildStudentAndParentAccounts(students, school, map)
          generated.forEach((g) => map.set(g.id, g))
          return { accounts: Array.from(map.values()) }
        })
        flushPendingWrites()
      },

      syncFromTeachers: (teachers, school, departments) => {
        if (!teachers || teachers.length === 0) return
        const defaultPw = get().defaultEmployeePassword || '123456'
        set((state) => {
          const map = new Map<string, UserAccount>()
          state.accounts.forEach((acc) => map.set(acc.id, acc))
          const generated = buildTeacherAccounts(teachers, school, departments, map, defaultPw)
          generated.forEach((g) => map.set(g.id, g))
          return { accounts: Array.from(map.values()) }
        })
        flushPendingWrites()
      },

      findAccount: (identifier, schoolId) => {
        const clean = identifier.trim().toLowerCase()
        if (!clean) return undefined
        const { accounts } = get()
        const matchFields = (a: UserAccount) =>
          a.username.toLowerCase() === clean ||
          a.studentId.toLowerCase() === clean ||
          (Boolean(a.staffId) && a.staffId!.toLowerCase() === clean) ||
          (Boolean(a.phone) && a.phone.trim().toLowerCase() === clean) ||
          (Boolean(a.email) && a.email.toLowerCase() === clean)

        const allowed = (Array.isArray(schoolId) ? schoolId : [schoolId])
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim().toLowerCase())

        if (allowed.length > 0) {
          return accounts.find(
            (a) => (!a.schoolId || allowed.includes(a.schoolId.trim().toLowerCase())) && matchFields(a)
          )
        }
        return accounts.find(matchFields)
      },
    }),
    {
      name: 'edutech-user-accounts',
      storage: createNamespacedStorage('edutech-user-accounts'),
    }
  )
)

registerStoreReset(() => {
  useUserAccountStore.setState({ accounts: [], defaultEmployeePassword: '123456' })
})

registerStoreLoad(() => {
  const slug = getSlug()
  try {
    const key = slug ? `edutech-user-accounts_${slug}` : 'edutech-user-accounts'
    const raw = localStorage.getItem(key)
    if (raw) {
      const parsed = JSON.parse(raw)
      const st = parsed?.state || parsed
      if (Array.isArray(st?.accounts)) {
        useUserAccountStore.setState({
          accounts: st.accounts,
          ...(typeof st?.defaultEmployeePassword === 'string' && st.defaultEmployeePassword
            ? { defaultEmployeePassword: st.defaultEmployeePassword }
            : {}),
        })
      }
    }
  } catch {
    /* ignore */
  }
})
