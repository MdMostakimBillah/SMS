import { describe, it, expect, beforeEach } from 'vitest'
import { useUserAccountStore } from './userAccountStore'
import { usePermissionStore } from './permissionStore'
import type { Teacher, Department } from '@/pages/teachers/types'

const SAMPLE_TEACHERS: Teacher[] = [
  {
    id: 'TCH-001',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    status: 'active',
    category: 'teacher',
    photo: '',
    nameEn: 'Karim Uddin',
    nameBn: 'করিম উদ্দিন',
    gender: 'male',
    dob: '1988-05-10',
    bloodGroup: 'B+',
    religion: 'Islam',
    phone: '01711111111',
    email: 'karim@school.bd',
    address: 'Dhaka',
    nid: '',
    emergencyPhone: '',
    departmentId: 'dept-1',
    subjectIds: [],
    designation: 'Senior Teacher',
    qualification: 'M.Sc',
    experience: '6 years',
    joiningDate: '2020-01-15',
    salary: 35000,
    inTime: '08:00',
    outTime: '14:00',
    fatherNameEn: '',
    fatherNameBn: '',
    fatherPhone: '',
    fatherNid: '',
    motherNameEn: '',
    motherNameBn: '',
    motherPhone: '',
    guardianName: '',
    guardianPhone: '',
    guardianRelation: '',
    parentAddress: '',
  },
  {
    id: 'TCH-002',
    createdAt: '2026-01-02',
    updatedAt: '2026-01-02',
    status: 'active',
    category: 'teacher',
    photo: '',
    nameEn: 'Nusrat Jahan',
    nameBn: 'নুসরাত জাহান',
    gender: 'female',
    dob: '1991-03-14',
    bloodGroup: 'O+',
    religion: 'Islam',
    phone: '01722222222',
    email: 'nusrat@school.bd',
    address: 'Dhaka',
    nid: '',
    emergencyPhone: '',
    departmentId: 'dept-1',
    subjectIds: [],
    designation: 'Assistant Teacher',
    qualification: 'M.A',
    experience: '4 years',
    joiningDate: '2022-02-01',
    salary: 28000,
    inTime: '08:00',
    outTime: '14:00',
    fatherNameEn: '',
    fatherNameBn: '',
    fatherPhone: '',
    fatherNid: '',
    motherNameEn: '',
    motherNameBn: '',
    motherPhone: '',
    guardianName: '',
    guardianPhone: '',
    guardianRelation: '',
    parentAddress: '',
  },
]

const SAMPLE_DEPTS: Department[] = [
  { id: 'dept-1', name: 'Science', nameBn: 'বিজ্ঞান', head: 'TCH-001', createdAt: '', updatedAt: '' },
]

describe('Employee ID login accounts & permissions', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    useUserAccountStore.persist.clearStorage()
    useUserAccountStore.setState({ accounts: [], defaultEmployeePassword: '123456' })
    usePermissionStore.persist.clearStorage()
    usePermissionStore.setState({ roles: [], staffPermissions: [] })
  })

  it('uses each employee ID as username and applies admin-set default password without overwriting user-changed passwords', () => {
    const store = useUserAccountStore.getState()
    store.setDefaultEmployeePassword('Admin#2026', true)
    store.syncFromTeachers(SAMPLE_TEACHERS, { id: 'demo', name: 'Demo School', slug: 'demo' }, SAMPLE_DEPTS)

    const acc1 = useUserAccountStore.getState().findAccount('TCH-001')
    const acc2 = useUserAccountStore.getState().findAccount('TCH-002')

    expect(acc1?.username).toBe('TCH-001')
    expect(acc1?.password).toBe('Admin#2026')
    expect(acc1?.passwordChangedByUser).toBe(false)
    expect(acc2?.username).toBe('TCH-002')
    expect(acc2?.password).toBe('Admin#2026')

    // Employee 1 changes their own password
    useUserAccountStore.getState().updatePassword(acc1!.id, 'MyPersonalPass99', true)

    // Admin updates default password for the school -> only unchanged Employee 2 gets updated
    useUserAccountStore.getState().setDefaultEmployeePassword('NewDefault77', true)

    expect(useUserAccountStore.getState().findAccount('TCH-001')?.password).toBe('MyPersonalPass99')
    expect(useUserAccountStore.getState().findAccount('TCH-001')?.passwordChangedByUser).toBe(true)
    expect(useUserAccountStore.getState().findAccount('TCH-002')?.password).toBe('NewDefault77')
  })

  it('preserves role view permission when toggling a specific action override on an employee', () => {
    const permStore = usePermissionStore.getState()
    permStore.ensurePresetRoles()
    expect(usePermissionStore.getState().roles.length).toBeGreaterThan(0)

    const teacherRole = usePermissionStore.getState().roles.find((r) => r.id === 'role-teacher')!
    const staffPermId = permStore.addStaff({
      staffId: 'TCH-001',
      staffName: 'Karim Uddin',
      staffNameBn: 'করিম উদ্দিন',
      roleId: teacherRole.id,
      email: 'karim@school.bd',
    })

    // Teacher role starts with view: true, create: false on attendance.today
    expect(usePermissionStore.getState().getEffectivePerm(staffPermId, 'attendance.today').view).toBe(true)
    expect(usePermissionStore.getState().getEffectivePerm(staffPermId, 'attendance.today').create).toBe(false)

    // Admin grants create action override on attendance.today -> must keep view: true!
    usePermissionStore.getState().toggleOverrideAction(staffPermId, 'attendance.today', 'create', true)

    const eff = usePermissionStore.getState().getEffectivePerm(staffPermId, 'attendance.today')
    expect(eff.view).toBe(true)
    expect(eff.create).toBe(true)
  })

  it('configures class_teacher role with own_class scope, students.all view, and fee status only (no monetary finance tabs)', () => {
    const permStore = usePermissionStore.getState()
    permStore.ensurePresetRoles()

    const classTeacherRole = usePermissionStore.getState().roles.find((r) => r.id === 'role-class_teacher')!
    expect(classTeacherRole.dataScope).toBe('own_class')

    const staffPermId = permStore.addStaff({
      staffId: 'TCH-002',
      staffName: 'Nusrat Jahan',
      staffNameBn: 'নুসরাত জাহান',
      roleId: classTeacherRole.id,
      email: 'nusrat@school.bd',
    })

    expect(usePermissionStore.getState().getStaffDataScope(staffPermId)).toBe('own_class')
    expect(usePermissionStore.getState().getEffectivePerm(staffPermId, 'students.all').view).toBe(true)
    expect(usePermissionStore.getState().getEffectivePerm(staffPermId, 'finance.fees.status').view).toBe(true)
    // Monetary finance permissions stay disabled
    expect(usePermissionStore.getState().getEffectivePerm(staffPermId, 'finance.fees.payments').view).toBe(false)
    expect(usePermissionStore.getState().getEffectivePerm(staffPermId, 'finance.fees.dues').view).toBe(false)
    expect(usePermissionStore.getState().getEffectivePerm(staffPermId, 'finance.fees.collect').view).toBe(false)
  })

  it('assignStaffToRole updates and deduplicates existing staff entries without creating duplicate role mappings', () => {
    const permStore = usePermissionStore.getState()
    permStore.ensurePresetRoles()

    const firstId = permStore.addStaff({
      staffId: 'TCH-010',
      staffName: 'Karim Uddin',
      staffNameBn: 'করিম উদ্দিন',
      roleId: 'role-teacher',
      email: 'karim@school.bd',
    })
    permStore.setOverride(firstId, 'students.all', { view: true })

    // Simulate a legacy duplicate entry with empty roleId left behind
    permStore.addStaff({
      staffId: 'TCH-010',
      staffName: 'Karim Uddin',
      staffNameBn: '',
      roleId: '',
      email: 'karim@school.bd',
    })

    const reassignedId = usePermissionStore.getState().assignStaffToRole({
      staffId: 'TCH-010',
      staffName: 'Karim Uddin',
      staffNameBn: '',
      roleId: 'role-class_teacher',
      email: 'karim@school.bd',
    })

    const entries = usePermissionStore.getState().staffPermissions.filter((s) => s.staffId === 'TCH-010')
    expect(entries).toHaveLength(1)
    expect(entries[0].id).toBe(reassignedId)
    expect(entries[0].roleId).toBe('role-class_teacher')
    expect(entries[0].staffNameBn).toBe('করিম উদ্দিন')
    expect(entries[0].overrides).toEqual([])
  })
})
