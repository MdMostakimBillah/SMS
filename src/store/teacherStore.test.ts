import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useTeacherStore } from './teacherStore'
import { teachersApi, departmentsApi, subjectsApi, designationsApi, attendanceApi, type TeacherData, type DepartmentData } from '@/lib/api'
import type { Teacher, Department, Subject, Designation } from '@/pages/teachers/types'

/**
 * Teacher Management tests:
 * - Dual persistence across backend database (cloud) and local PC storage (local_computer)
 * - syncFromServer merges server rows and preserves offline drafts
 * - syncToServer pushes local draft records to the backend database
 * - local_computer mode operates offline without server API network calls
 */
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...actual,
    teachersApi: { ...actual.teachersApi, list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    departmentsApi: { ...actual.departmentsApi, list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    subjectsApi: { ...actual.subjectsApi, list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    designationsApi: { ...actual.designationsApi, list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    attendanceApi: { ...actual.attendanceApi, get: vi.fn(), updateAttendance: vi.fn() },
  }
})

const mockedTeachersApi = vi.mocked(teachersApi)
const mockedDepartmentsApi = vi.mocked(departmentsApi)
const mockedSubjectsApi = vi.mocked(subjectsApi)
const mockedDesignationsApi = vi.mocked(designationsApi)
const mockedAttendanceApi = vi.mocked(attendanceApi)

function mkServerTeacher(id: string, nameEn = 'Server Teacher'): TeacherData {
  return {
    id,
    schoolId: 'school-1',
    nameEn,
    nameBn: null,
    status: 'active',
    category: null,
    photo: null,
    gender: null,
    dob: null,
    bloodGroup: null,
    religion: null,
    phone: '+8801700000000',
    email: null,
    address: null,
    nid: null,
    emergencyPhone: null,
    departmentId: null,
    subjectIds: [],
    designation: null,
    qualification: null,
    experience: null,
    joiningDate: null,
    salary: '50000',
    salaryStartDate: null,
    bonus: null,
    overtime: '0',
    festivalBonus: null,
    inTime: null,
    outTime: null,
    fatherNameEn: null,
    fatherNameBn: null,
    fatherPhone: null,
    fatherNid: null,
    motherNameEn: null,
    motherNameBn: null,
    motherPhone: null,
    guardianName: null,
    guardianPhone: null,
    guardianRelation: null,
    parentAddress: null,
    signature: null,
    expertSubjects: null,
    applySalaryRule: false,
    createdAt: '2026-10-10T00:00:00.000Z',
    updatedAt: '2026-10-10T00:00:00.000Z',
  }
}

function mkServerDepartment(id: string, name = 'Science'): DepartmentData {
  return {
    id,
    schoolId: 'school-1',
    name,
    nameBn: null,
    head: null,
    createdAt: '2026-10-10T00:00:00.000Z',
    updatedAt: '2026-10-10T00:00:00.000Z',
  }
}

function localTeacher(id: string, nameEn = 'Legacy Local') {
  return { id, nameEn, nameBn: '', status: 'active', subjectIds: [], departmentId: '', salary: 0 } as Teacher
}

describe('teacherStore', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    vi.clearAllMocks()
    mockedTeachersApi.list.mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 100 })
    mockedTeachersApi.create.mockResolvedValue({} as any)
    mockedTeachersApi.update.mockResolvedValue({} as any)
    mockedTeachersApi.delete.mockResolvedValue({ success: true })
    mockedDepartmentsApi.list.mockResolvedValue({ data: [], total: 0 })
    mockedSubjectsApi.list.mockResolvedValue({ data: [], total: 0 })
    mockedDesignationsApi.list.mockResolvedValue({ data: [], total: 0 })
    mockedAttendanceApi.get.mockResolvedValue({ attendance: {}, devices: [] } as any)
    mockedAttendanceApi.updateAttendance.mockResolvedValue({ success: true } as any)
    useTeacherStore.setState({
      teachers: [],
      departments: [],
      subjects: [],
      designations: [],
      attendance: {},
      serverSynced: false,
      syncing: false,
      syncError: null,
      legacyTeachers: [],
      legacyDepartments: [],
    })
  })

  it('has empty state and neutral sync flags by default', () => {
    const state = useTeacherStore.getState()
    expect(state.teachers).toEqual([])
    expect(state.departments).toEqual([])
    expect(state.subjects).toEqual([])
    expect(state.designations).toEqual([])
    expect(state.attendance).toEqual({})
    expect(state.serverSynced).toBe(false)
    expect(state.syncError).toBeNull()
    expect(state.legacyTeachers).toEqual([])
  })

  // ── server sync ────────────────────────────────────────────────────────────

  it('syncFromServer replaces local rows with server data (no dual writes)', async () => {
    // Pre-migration local data present in the store
    useTeacherStore.setState({
      teachers: [localTeacher('TCH-LOCAL-1'), localTeacher('TCH-LOCAL-2')],
      departments: [{ id: 'DEPT-001', name: 'Old Dept', nameBn: '', head: '', createdAt: '', updatedAt: '' }],
      attendance: { '2026-01-01': { 'TCH-LOCAL-1': { status: 'present', punches: [{ time: '08:00', type: 'in' }] } } },
    })
    mockedTeachersApi.list.mockResolvedValue({
      data: [mkServerTeacher('srv-1'), mkServerTeacher('srv-2')],
      total: 2,
      page: 1,
      pageSize: 100,
    })
    mockedDepartmentsApi.list.mockResolvedValue({ data: [mkServerDepartment('dept-srv')], total: 1 })

    await useTeacherStore.getState().syncFromServer()

    const state = useTeacherStore.getState()
    // Server rows only — local rows are gone from the live collection
    expect(state.teachers.map((t) => t.id)).toEqual(['srv-1', 'srv-2'])
    expect(state.teachers[0].salary).toBe(50000) // Decimal string -> number
    expect(state.departments.map((d) => d.id)).toEqual(['dept-srv'])
    expect(state.serverSynced).toBe(true)
    expect(state.syncError).toBeNull()
    expect(state.syncing).toBe(false)
  })

  it('first successful sync backs up local teachers/attendance/departments write-once', async () => {
    const localAtt = { '2026-01-01': { 'TCH-LOCAL-1': { status: 'present' as const, punches: [] } } }
    useTeacherStore.setState({
      teachers: [localTeacher('TCH-LOCAL-1')],
      departments: [{ id: 'DEPT-001', name: 'Old Dept', nameBn: '', head: '', createdAt: '', updatedAt: '' }],
      attendance: localAtt,
    })
    mockedTeachersApi.list.mockResolvedValue({ data: [mkServerTeacher('srv-1')], total: 1, page: 1, pageSize: 100 })
    mockedDepartmentsApi.list.mockResolvedValue({ data: [], total: 0 })

    await useTeacherStore.getState().syncFromServer()

    // Backups written under the legacy keys — original records intact
    const tBackup = JSON.parse(localStorage.getItem('edutech-teachers-legacy')!)
    expect(tBackup.teachers).toHaveLength(1)
    expect(tBackup.teachers[0].id).toBe('TCH-LOCAL-1')
    expect(tBackup.attendance).toHaveProperty('2026-01-01')
    const dBackup = JSON.parse(localStorage.getItem('edutech-departments-legacy')!)
    expect(dBackup.departments[0].id).toBe('DEPT-001')

    const state = useTeacherStore.getState()
    // Attendance moved to backup (legacy ids never match server ids)
    expect(state.attendance).toEqual({})
    // Legacy mirrors exposed read-only for the labeled section
    expect(state.legacyTeachers.map((t) => t.id)).toEqual(['TCH-LOCAL-1'])
    expect(state.legacyDepartments.map((d) => d.id)).toEqual(['DEPT-001'])

    // Write-once: a later sync must not overwrite the backup
    localStorage.setItem(
      'edutech-teachers-legacy',
      JSON.stringify({ teachers: [], attendance: {}, backedUpAt: 'sentinel' })
    )
    useTeacherStore.setState({ serverSynced: false }) // force a re-sync path
    await useTeacherStore.getState().syncFromServer()
    const after = JSON.parse(localStorage.getItem('edutech-teachers-legacy')!)
    expect(after.backedUpAt).toBe('sentinel')
  })

  it('does not back up server data as legacy on subsequent syncs', async () => {
    useTeacherStore.setState({ teachers: [localTeacher('TCH-LOCAL-1')] })
    mockedTeachersApi.list.mockResolvedValue({ data: [mkServerTeacher('srv-1')], total: 1, page: 1, pageSize: 100 })
    mockedDepartmentsApi.list.mockResolvedValue({ data: [], total: 0 })
    await useTeacherStore.getState().syncFromServer()

    // Store now holds server rows and a backup exists; force another sync.
    mockedTeachersApi.list.mockResolvedValue({ data: [mkServerTeacher('srv-1')], total: 1, page: 1, pageSize: 100 })
    useTeacherStore.setState({ serverSynced: false })
    await useTeacherStore.getState().syncFromServer()

    const backup = JSON.parse(localStorage.getItem('edutech-teachers-legacy')!)
    expect(backup.teachers.map((t: { id: string }) => t.id)).toEqual(['TCH-LOCAL-1']) // never 'srv-1'
  })

  it('failed sync surfaces syncError and leaves local rows untouched', async () => {
    useTeacherStore.setState({ teachers: [localTeacher('TCH-LOCAL-1')] })
    mockedTeachersApi.list.mockRejectedValue(new TypeError('fetch failed'))
    mockedDepartmentsApi.list.mockResolvedValue({ data: [], total: 0 })

    await useTeacherStore.getState().syncFromServer()

    const state = useTeacherStore.getState()
    expect(state.serverSynced).toBe(false)
    expect(state.syncing).toBe(false)
    expect(state.syncError).toBeTruthy()
    expect(state.teachers.map((t) => t.id)).toEqual(['TCH-LOCAL-1']) // untouched
    expect(localStorage.getItem('edutech-teachers-legacy')).toBeNull() // no backup on failure
  })

  it('upsertServerTeacher / removeServerTeacher manage the live collection', () => {
    const store = useTeacherStore.getState()
    store.upsertServerTeacher({ id: 'srv-1', nameEn: 'A' } as Teacher)
    store.upsertServerTeacher({ id: 'srv-2', nameEn: 'B' } as Teacher)
    expect(useTeacherStore.getState().teachers.map((t) => t.id)).toEqual(['srv-2', 'srv-1'])

    store.upsertServerTeacher({ id: 'srv-1', nameEn: 'A2' } as Teacher)
    const ids = useTeacherStore.getState().teachers.map((t) => t.id)
    expect(ids).toEqual(['srv-2', 'srv-1']) // replaced in place, no duplicate
    expect(ids.filter((i) => i === 'srv-1')).toHaveLength(1)
    expect(useTeacherStore.getState().teachers.find((t) => t.id === 'srv-1')!.nameEn).toBe('A2')

    store.removeServerTeacher('srv-2')
    expect(useTeacherStore.getState().teachers.map((t) => t.id)).toEqual(['srv-1'])
  })

  it('bulkUpdateTeachers applies batch updates to 50+ teachers in a single pass', () => {
    const initialTeachers = Array.from({ length: 60 }, (_, i) => ({
      id: `TCH-${i + 1}`,
      nameEn: `Teacher ${i + 1}`,
      salary: 30000,
      inTime: '08:00',
      outTime: '16:00',
    } as Teacher))

    useTeacherStore.setState({ teachers: initialTeachers })

    // Bulk update 50 teachers with new salary and in/out times
    const updates = Array.from({ length: 50 }, (_, i) => ({
      id: `TCH-${i + 1}`,
      data: {
        salary: 45000,
        inTime: '08:30',
        outTime: '16:30',
      },
    }))

    const start = performance.now()
    useTeacherStore.getState().bulkUpdateTeachers(updates)
    const elapsed = performance.now() - start

    const updatedState = useTeacherStore.getState().teachers
    expect(updatedState).toHaveLength(60)
    expect(updatedState[0].salary).toBe(45000)
    expect(updatedState[0].inTime).toBe('08:30')
    expect(updatedState[0].outTime).toBe('16:30')
    expect(updatedState[49].salary).toBe(45000)
    expect(updatedState[50].salary).toBe(30000) // Unchanged
    expect(elapsed).toBeLessThan(100) // Must execute under 100ms
  })

  it('upsertServerDepartment / removeServerDepartment manage departments', () => {
    const store = useTeacherStore.getState()
    store.upsertServerDepartment({ id: 'd1', name: 'Sci' } as Department)
    store.upsertServerDepartment({ id: 'd1', name: 'Sci Updated' } as Department)
    expect(useTeacherStore.getState().departments).toHaveLength(1)
    expect(useTeacherStore.getState().departments[0].name).toBe('Sci Updated')
    store.removeServerDepartment('d1')
    expect(useTeacherStore.getState().departments).toHaveLength(0)
  })

  // ── local-only domains (no server endpoints yet) ───────────────────────────

  it('addSubject / deleteSubject', () => {
    useTeacherStore.getState().addSubject({ id: 'SUB-1', name: 'Math' } as Subject)
    expect(useTeacherStore.getState().subjects).toHaveLength(1)
    useTeacherStore.getState().deleteSubject('SUB-1')
    expect(useTeacherStore.getState().subjects).toHaveLength(0)
  })

  it('addDesignation / deleteDesignation', () => {
    useTeacherStore.getState().addDesignation({ id: 'DES-1', name: 'Lecturer' } as Designation)
    expect(useTeacherStore.getState().designations).toHaveLength(1)
    useTeacherStore.getState().deleteDesignation('DES-1')
    expect(useTeacherStore.getState().designations).toHaveLength(0)
  })

  // ── attendance ─────────────────────────────────────────────────────────────

  it('markAttendance creates day record with punches', () => {
    useTeacherStore.getState().upsertServerTeacher({ id: 'TCH-1', status: 'active' } as Teacher)
    useTeacherStore.getState().markAttendance('2026-06-01', 'TCH-1', 'present')
    const dayAtt = useTeacherStore.getState().attendance['2026-06-01']
    expect(dayAtt).toBeDefined()
    expect(dayAtt['TCH-1'].status).toBe('present')
    expect(dayAtt['TCH-1'].punches.length).toBeGreaterThan(0)
    expect(dayAtt['TCH-1'].punches[0].type).toBe('in')
  })

  it('markAttendance for absent does not add punches', () => {
    useTeacherStore.getState().upsertServerTeacher({ id: 'TCH-1', status: 'active' } as Teacher)
    useTeacherStore.getState().markAttendance('2026-06-01', 'TCH-1', 'absent')
    const dayAtt = useTeacherStore.getState().attendance['2026-06-01']
    expect(dayAtt['TCH-1'].status).toBe('absent')
    expect(dayAtt['TCH-1'].punches).toHaveLength(0)
  })

  it('markAllPresent only marks active teachers', () => {
    useTeacherStore.getState().upsertServerTeacher({ id: 'TCH-1', status: 'active' } as Teacher)
    useTeacherStore.getState().upsertServerTeacher({ id: 'TCH-2', status: 'inactive' } as Teacher)
    useTeacherStore.getState().markAllPresent('2026-06-01')
    const dayAtt = useTeacherStore.getState().attendance['2026-06-01']
    expect(dayAtt['TCH-1']).toBeDefined()
    expect(dayAtt['TCH-1'].status).toBe('present')
    expect(dayAtt['TCH-2']).toBeUndefined()
  })

  it('getAttendanceStats counts correctly', () => {
    useTeacherStore.getState().upsertServerTeacher({ id: 'TCH-1', status: 'active' } as Teacher)
    useTeacherStore.getState().upsertServerTeacher({ id: 'TCH-2', status: 'active' } as Teacher)
    useTeacherStore.getState().upsertServerTeacher({ id: 'TCH-3', status: 'active' } as Teacher)
    useTeacherStore.getState().markAttendance('2026-06-01', 'TCH-1', 'present')
    useTeacherStore.getState().markAttendance('2026-06-01', 'TCH-2', 'absent')
    useTeacherStore.getState().markAttendance('2026-06-01', 'TCH-3', 'on-leave')
    const stats = useTeacherStore.getState().getAttendanceStats('2026-06-01')
    expect(stats.present).toBe(1)
    expect(stats.absent).toBe(1)
    expect(stats.onLeave).toBe(1)
  })

  it('getAttendanceStats ignores inactive teachers', () => {
    useTeacherStore.getState().upsertServerTeacher({ id: 'TCH-1', status: 'active' } as Teacher)
    useTeacherStore.getState().upsertServerTeacher({ id: 'TCH-2', status: 'inactive' } as Teacher)
    useTeacherStore.getState().markAttendance('2026-06-01', 'TCH-1', 'present')
    const stats = useTeacherStore.getState().getAttendanceStats('2026-06-01')
    expect(stats.present).toBe(1)
    expect(stats.absent).toBe(0)
  })

  // ── local_computer storage mode & dual persistence ─────────────────────────

  it('skips server sync and keeps local records when in local_computer mode', async () => {
    sessionStorage.setItem('edutech_storage_mode', 'local_computer')
    localStorage.setItem('edutech_storage_mode', 'local_computer')

    useTeacherStore.setState({
      teachers: [localTeacher('ET0001', 'Local Teacher 1')],
      departments: [{ id: 'DEP-001', name: 'Local Science', nameBn: '', head: '', createdAt: '', updatedAt: '' }],
      subjects: [{ id: 'SUB-001', name: 'Local Physics', nameBn: '', departmentId: 'DEP-001', createdAt: '', updatedAt: '' }],
      designations: [{ id: 'DES-001', name: 'Lecturer', nameBn: '', createdAt: '', updatedAt: '' }],
      attendance: {},
      serverSynced: false,
    })

    await useTeacherStore.getState().syncFromServer()

    // Server API list calls must NOT be called in local_computer mode
    expect(mockedTeachersApi.list).not.toHaveBeenCalled()
    expect(mockedDepartmentsApi.list).not.toHaveBeenCalled()

    const state = useTeacherStore.getState()
    expect(state.serverSynced).toBe(true)
    expect(state.syncError).toBeNull()
    expect(state.teachers[0].nameEn).toBe('Local Teacher 1')
    expect(state.departments[0].name).toBe('Local Science')
    expect(state.subjects[0].name).toBe('Local Physics')
    expect(state.designations[0].name).toBe('Lecturer')
  })

  it('syncToServer pushes local draft records to backend database in Cloud mode', async () => {
    sessionStorage.setItem('edutech_storage_mode', 'cloud')
    localStorage.setItem('edutech_storage_mode', 'cloud')

    mockedDepartmentsApi.create.mockResolvedValue({
      id: 'dep-db-1',
      schoolId: 'school-1',
      name: 'Commerce',
      nameBn: null,
      head: null,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    })
    mockedSubjectsApi.create.mockResolvedValue({
      id: 'sub-db-1',
      schoolId: 'school-1',
      name: 'Accounting',
      nameBn: null,
      departmentId: 'dep-db-1',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    })
    mockedDesignationsApi.create.mockResolvedValue({
      id: 'des-db-1',
      schoolId: 'school-1',
      name: 'Professor',
      nameBn: null,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    })
    mockedTeachersApi.create.mockResolvedValue(mkServerTeacher('srv-new-1', 'Draft Teacher'))

    useTeacherStore.setState({
      teachers: [localTeacher('local-1', 'Draft Teacher')],
      departments: [{ id: 'loc-1', name: 'Commerce', nameBn: '', head: '', createdAt: '', updatedAt: '' }],
      subjects: [{ id: 'SUB-001', name: 'Accounting', nameBn: '', departmentId: 'loc-1', createdAt: '', updatedAt: '' }],
      designations: [{ id: 'DES-001', name: 'Professor', nameBn: '', createdAt: '', updatedAt: '' }],
    })

    await useTeacherStore.getState().syncToServer()

    expect(mockedDepartmentsApi.create).toHaveBeenCalled()
    expect(mockedSubjectsApi.create).toHaveBeenCalled()
    expect(mockedDesignationsApi.create).toHaveBeenCalled()
    expect(mockedTeachersApi.create).toHaveBeenCalled()

    const state = useTeacherStore.getState()
    expect(state.serverSynced).toBe(true)
  })

  it('markAttendance syncs to attendanceApi in Cloud mode', () => {
    sessionStorage.setItem('edutech_storage_mode', 'cloud')
    localStorage.setItem('edutech_storage_mode', 'cloud')

    useTeacherStore.setState({ teachers: [localTeacher('TCH-1')] })
    useTeacherStore.getState().markAttendance('2026-06-01', 'TCH-1', 'present')

    expect(mockedAttendanceApi.updateAttendance).toHaveBeenCalled()
  })

  it('syncToServer remaps local department IDs to server UUIDs on subjects and removes old local department', async () => {
    sessionStorage.setItem('edutech_storage_mode', 'cloud')
    localStorage.setItem('edutech_storage_mode', 'cloud')

    mockedDepartmentsApi.create.mockResolvedValue({
      id: 'dep-uuid-1',
      schoolId: 'school-1',
      name: 'Science',
      nameBn: null,
      head: null,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    })
    mockedSubjectsApi.create.mockResolvedValue({
      id: 'sub-uuid-1',
      schoolId: 'school-1',
      name: 'Physics',
      nameBn: null,
      departmentId: 'dep-uuid-1',
      departmentIds: ['dep-uuid-1'],
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    })

    useTeacherStore.setState({
      departments: [{ id: 'DEP-001', name: 'Science', nameBn: '', head: '', createdAt: '', updatedAt: '' }],
      subjects: [{ id: 'SUB-001', name: 'Physics', nameBn: '', departmentId: 'DEP-001', departmentIds: ['DEP-001'], createdAt: '', updatedAt: '' }],
    })

    await useTeacherStore.getState().syncToServer()

    expect(mockedSubjectsApi.create).toHaveBeenCalledWith({
      name: 'Physics',
      nameBn: null,
      departmentId: 'dep-uuid-1',
      departmentIds: ['dep-uuid-1'],
    })

    const state = useTeacherStore.getState()
    expect(state.departments.map((d) => d.id)).toEqual(['dep-uuid-1'])
    expect(state.subjects[0].departmentIds).toEqual(['dep-uuid-1'])
  })

  it('syncFromServer remaps stale local department IDs to matching server departments by name', async () => {
    useTeacherStore.setState({
      departments: [{ id: 'DEP-001', name: 'Science', nameBn: '', head: '', createdAt: '', updatedAt: '' }],
      subjects: [],
      serverSynced: false,
    })
    mockedDepartmentsApi.list.mockResolvedValue({
      data: [mkServerDepartment('dep-srv-sci', 'Science')],
      total: 1,
    })
    mockedSubjectsApi.list.mockResolvedValue({
      data: [
        {
          id: 'sub-srv-1',
          schoolId: 'school-1',
          name: 'Chemistry',
          nameBn: null,
          departmentId: 'DEP-001',
          departmentIds: [],
          createdAt: '2026-01-01',
          updatedAt: '2026-01-01',
        },
      ],
      total: 1,
    })

    await useTeacherStore.getState().syncFromServer()

    const state = useTeacherStore.getState()
    expect(state.subjects[0].departmentId).toBe('dep-srv-sci')
    expect(state.subjects[0].departmentIds).toEqual(['dep-srv-sci'])
    expect(mockedSubjectsApi.update).toHaveBeenCalledWith('sub-srv-1', {
      departmentId: 'dep-srv-sci',
      departmentIds: ['dep-srv-sci'],
    })
  })
})
