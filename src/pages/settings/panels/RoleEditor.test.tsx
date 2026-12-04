import type { ComponentProps } from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { RoleEditor } from './RoleEditor'
import { StaffPermissionsPanel } from './StaffPermissions'
import { AuthContext, type User } from '@/contexts/AuthContext'
import { usePermissionStore } from '@/store/permissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useClassStore } from '@/store/classStore'
import { useUserAccountStore } from '@/store/userAccountStore'
import { authApi } from '@/lib/api'
import type { Teacher } from '@/pages/teachers/types'

type AuthValue = NonNullable<ComponentProps<typeof AuthContext.Provider>['value']>

function makeAuth(user: User): AuthValue {
  return {
    user,
    loading: false,
    restoreFailed: false,
    sessionSource: 'server',
    retryRestore: () => {},
    updateCurrentUser: () => {},
    login: async () => {},
    register: async () => {},
    logout: () => {},
    error: null,
    clearError: () => {},
    isLockedOut: false,
    lockoutRemaining: 0,
  }
}

const adminUser: User = {
  id: 'user-admin',
  email: 'admin@daffodil.edu.bd',
  name: 'Principal',
  role: 'school_admin',
  schoolId: 'inst-1',
  schoolName: 'Daffodil High',
  avatar: null,
  subdomain: 'daffodil',
}

function makeTeacher(overrides: Partial<Teacher> & { id: string; nameEn: string }): Teacher {
  return {
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'active',
    category: 'teacher',
    photo: '',
    nameBn: '',
    gender: 'male',
    dob: '1990-01-01',
    bloodGroup: 'A+',
    religion: 'Islam',
    phone: '01700000000',
    email: `${overrides.id.toLowerCase()}@school.bd`,
    address: '',
    nid: '',
    emergencyPhone: '',
    departmentId: '',
    subjectIds: [],
    designation: 'Assistant Teacher',
    qualification: '',
    experience: '',
    joiningDate: '2024-01-01',
    salary: 20000,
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
    ...overrides,
  }
}

describe('RoleEditor & StaffPermissionsPanel teacher assignment', () => {
  let syncTeachersMock: ReturnType<typeof vi.fn<() => Promise<void>>>
  let syncClassesMock: ReturnType<typeof vi.fn<() => Promise<void>>>

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    usePermissionStore.persist.clearStorage()
    useTeacherStore.persist.clearStorage()
    useClassStore.persist.clearStorage()
    useUserAccountStore.persist.clearStorage()

    sessionStorage.setItem('edutech_inst_slug', 'daffodil')
    sessionStorage.setItem('edutech_user_id', 'user-admin')

    usePermissionStore.setState({ roles: [], staffPermissions: [] })
    usePermissionStore.getState().ensurePresetRoles()
    useUserAccountStore.setState({ accounts: [] })

    syncTeachersMock = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    syncClassesMock = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)

    useTeacherStore.setState({
      teachers: [
        makeTeacher({
          id: 'TCH-001',
          nameEn: 'Farhana Begum',
          nameBn: '', // tests fallback when Bangla name is empty
          designation: 'Class Teacher',
          email: 'farhana@school.bd',
        }),
        makeTeacher({
          id: 'TCH-002',
          nameEn: 'Mahmudul Hasan',
          nameBn: 'মাহমুদুল হাসান',
          designation: 'Senior Teacher',
          email: 'mahmud@school.bd',
        }),
      ],
      syncFromServer: syncTeachersMock,
    })

    useClassStore.setState({
      classes: [],
      syncFromServer: syncClassesMock,
    })

    vi.spyOn(authApi, 'setStaffPassword').mockResolvedValue({ success: true } as any)
  })

  it('syncs teachers on mount, adds a teacher with empty nameBn in Bangla mode, and renders fallback name', async () => {
    render(
      <AuthContext.Provider value={makeAuth(adminUser)}>
        <RoleEditor isBn={true} roleId="role-class_teacher" onBack={() => {}} />
      </AuthContext.Provider>
    )

    expect(syncTeachersMock).toHaveBeenCalledTimes(1)
    expect(syncClassesMock).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'শিক্ষক যোগ করুন' }))

    const teacherButton = await screen.findByRole('button', { name: /Farhana Begum/i })
    fireEvent.click(teacherButton)

    await waitFor(() => {
      const assigned = usePermissionStore.getState().staffPermissions.filter((s) => s.staffId === 'TCH-001')
      expect(assigned).toHaveLength(1)
      expect(assigned[0].roleId).toBe('role-class_teacher')
    })

    expect(screen.getByText('Farhana Begum')).toBeInTheDocument()
  })

  it('allows selecting teachers in Create mode and assigns them once Save creates the role', async () => {
    const onCreated = vi.fn()
    render(
      <AuthContext.Provider value={makeAuth(adminUser)}>
        <RoleEditor isBn={false} roleId={null} onBack={() => {}} onCreated={onCreated} />
      </AuthContext.Provider>
    )

    fireEvent.change(screen.getByPlaceholderText('e.g. Senior Teacher'), {
      target: { value: 'Exam Coordinator' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Add Teachers' }))
    fireEvent.click(await screen.findByRole('button', { name: /Mahmudul Hasan/i }))

    // Pending before save
    expect(usePermissionStore.getState().staffPermissions.some((s) => s.staffId === 'TCH-002')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledTimes(1)
    })

    const createdRoleId = onCreated.mock.calls[0][0]
    const assigned = usePermissionStore.getState().staffPermissions.filter((s) => s.staffId === 'TCH-002')
    expect(assigned).toHaveLength(1)
    expect(assigned[0].roleId).toBe(createdRoleId)
  })

  it('reassigns a teacher from another role without creating duplicate StaffPerm entries', async () => {
    usePermissionStore.getState().addStaff({
      staffId: 'TCH-002',
      staffName: 'Mahmudul Hasan',
      staffNameBn: 'মাহমুদুল হাসান',
      roleId: 'role-teacher',
      email: 'mahmud@school.bd',
    })

    render(
      <AuthContext.Provider value={makeAuth(adminUser)}>
        <RoleEditor isBn={false} roleId="role-class_teacher" onBack={() => {}} />
      </AuthContext.Provider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add Teachers' }))
    fireEvent.click(await screen.findByRole('button', { name: /Mahmudul Hasan/i }))

    await waitFor(() => {
      const entries = usePermissionStore.getState().staffPermissions.filter((s) => s.staffId === 'TCH-002')
      expect(entries).toHaveLength(1)
      expect(entries[0].roleId).toBe('role-class_teacher')
    })
  })

  it('allows re-adding a teacher in StaffPermissionsPanel when their old entry has empty roleId', async () => {
    usePermissionStore.getState().addStaff({
      staffId: 'TCH-001',
      staffName: 'Farhana Begum',
      staffNameBn: '',
      roleId: '',
      email: 'farhana@school.bd',
    })

    render(
      <AuthContext.Provider value={makeAuth(adminUser)}>
        <StaffPermissionsPanel isBn={false} onBack={() => {}} />
      </AuthContext.Provider>
    )

    expect(syncTeachersMock).toHaveBeenCalledTimes(1)
    expect(syncClassesMock).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /Add Employee & Grant Permissions/i }))

    const teacherSelect = screen.getByDisplayValue('Select employee...')
    fireEvent.change(teacherSelect, { target: { value: 'TCH-001' } })

    const roleSelect = screen.getByDisplayValue('Select role...')
    fireEvent.change(roleSelect, { target: { value: 'role-class_teacher' } })

    fireEvent.click(screen.getByRole('button', { name: /Grant Access/i }))

    await waitFor(() => {
      const entries = usePermissionStore.getState().staffPermissions.filter((s) => s.staffId === 'TCH-001')
      expect(entries).toHaveLength(1)
      expect(entries[0].roleId).toBe('role-class_teacher')
    })
  })
})
