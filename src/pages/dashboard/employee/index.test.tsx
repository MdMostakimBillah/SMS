import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '@/contexts/AuthContext'
import { EmployeeDashboard } from './index'
import { useTeacherStore } from '@/store/teacherStore'
import { useAttendanceStore } from '@/store/attendanceStore'
import { useClassStore } from '@/store/classStore'
import { useHRStore } from '@/store/hrStore'
import { useAssignmentStore } from '@/store/assignmentStore'
import { useUserAccountStore } from '@/store/userAccountStore'
import { usePermissionStore } from '@/store/permissionStore'
import { useSuperAdminStore } from '@/store/superAdminStore'

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts')
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 600, height: 220 }}>{children}</div>
    ),
  }
})

describe('EmployeeDashboard', () => {
  const todayStr = new Date().toISOString().split('T')[0]

  const teacherUser = {
    id: 'acc-tch-TCH-101',
    email: 'karim@school.bd',
    name: 'Karim Uddin',
    role: 'teacher',
    schoolId: 'demo',
    schoolName: 'Demo High School',
    avatar: null,
    subdomain: 'demo',
    schoolDomain: 'demo',
    staffId: 'TCH-101',
    studentId: 'TCH-101',
  }

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    useUserAccountStore.persist.clearStorage()
    usePermissionStore.persist.clearStorage()
    useSuperAdminStore.setState({ viewingInstitutionId: null })

    useTeacherStore.setState({
      teachers: [
        {
          id: 'TCH-101',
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
          departmentId: 'dept-sci',
          subjectIds: ['sub-phy'],
          designation: 'Senior Teacher',
          qualification: 'M.Sc Physics',
          experience: '7 Years',
          joiningDate: '2020-01-10',
          salary: 40000,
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
      ],
      departments: [{ id: 'dept-sci', name: 'Science', nameBn: 'বিজ্ঞান', head: 'TCH-101', createdAt: '', updatedAt: '' }],
      subjects: [{ id: 'sub-phy', name: 'Physics', nameBn: 'পদার্থবিজ্ঞান', departmentId: 'dept-sci', departmentIds: ['dept-sci'], createdAt: '', updatedAt: '' }],
    })

    useUserAccountStore.setState({
      defaultEmployeePassword: 'Default999',
      accounts: [
        {
          id: 'acc-tch-TCH-101',
          schoolId: 'demo',
          schoolName: 'Demo High School',
          role: 'teacher',
          studentId: 'TCH-101',
          staffId: 'TCH-101',
          studentNameEn: 'Karim Uddin',
          studentNameBn: 'করিম উদ্দিন',
          department: 'Science',
          designation: 'Senior Teacher',
          class: '',
          section: '',
          roll: '',
          username: 'TCH-101',
          password: 'Default999',
          passwordChangedByUser: false,
          phone: '01711111111',
          email: 'karim@school.bd',
          status: 'active',
          createdAt: '2026-01-10',
          updatedAt: '2026-01-10',
        },
      ],
    })

    useAttendanceStore.setState({
      attendance: {
        [todayStr]: {
          'TCH-101': {
            status: 'present',
            punches: [{ time: '07:55', type: 'in', method: 'rfid' }],
          },
          'TCH-OTHER': {
            status: 'absent',
            punches: [],
          },
        },
      },
    })

    useClassStore.setState({
      classes: [{ id: 'cls-10', name: 'Class 10', nameBn: 'দশম শ্রেণি', sections: [{ id: 'sec-a', name: 'A' }] } as any],
      routines: [
        {
          id: 'r-1',
          classId: 'cls-10',
          sectionId: 'sec-a',
          periods: [[{ periodNumber: 1, subjectId: 'sub-phy', teacherId: 'TCH-101', startTime: '08:30', endTime: '09:15' }]],
        } as any,
      ],
    })

    useHRStore.setState({
      dailyReports: [
        { id: 'dr-1', teacherId: 'TCH-101', date: todayStr, submitted: true, classId: 'cls-10', studentCount: 40, avgScore: 88 },
        { id: 'dr-2', teacherId: 'TCH-OTHER', date: todayStr, submitted: true, classId: 'cls-10', studentCount: 40, avgScore: 50 },
      ],
      homeworkRecords: [
        { id: 'hw-1', teacherId: 'TCH-101', classId: 'cls-10', sectionId: 'sec-a', subject: 'Physics', date: todayStr, submitted: true },
      ],
      increments: [{ id: 'inc-1', teacherId: 'TCH-101', type: 'annual', amount: 2500, percentage: 6, reason: 'Performance', date: '2026-01-01' }],
      bonuses: [],
      promotions: [],
      recommendations: [],
    })

    useAssignmentStore.setState({ assignments: [], submissions: [] })

    usePermissionStore.setState({ roles: [], staffPermissions: [] })
    usePermissionStore.getState().ensurePresetRoles()
    usePermissionStore.getState().addStaff({
      staffId: 'TCH-101',
      staffName: 'Karim Uddin',
      staffNameBn: 'করিম উদ্দিন',
      roleId: 'role-class_teacher',
      email: 'karim@school.bd',
    })
  })

  function renderDashboard() {
    return render(
      <MemoryRouter>
        <AuthContext.Provider
          value={{
            user: teacherUser,
            loading: false,
            restoreFailed: false,
            sessionSource: 'offline_cache',
            retryRestore: () => {},
            updateCurrentUser: () => {},
            login: async () => teacherUser,
            register: async () => {},
            logout: () => {},
            error: null,
            clearError: () => {},
            isLockedOut: false,
            lockoutRemaining: 0,
          }}
        >
          <EmployeeDashboard
            isBn={false}
            user={teacherUser}
            storageMode="local_computer"
            isRefreshing={false}
            lastSyncAt={Date.now()}
            syncError={null}
            schoolSlug="demo"
            schoolName="Demo High School"
            onRefresh={() => {}}
            onAddNewTask={() => {}}
          />
        </AuthContext.Provider>
      </MemoryRouter>
    )
  }

  it('renders right-side profile card with position, employee ID username, attendance graphs, performance, and granted modules', () => {
    renderDashboard()

    const profileAside = screen.getByLabelText('Employee Profile Card')
    expect(profileAside).toBeInTheDocument()
    expect(profileAside).toHaveTextContent('Karim Uddin')
    expect(profileAside).toHaveTextContent('Senior Teacher')
    expect(profileAside).toHaveTextContent('Science')
    expect(profileAside).toHaveTextContent('TCH-101')
    expect(profileAside).toHaveTextContent('Default Password Active')

    // Specific employee attendance & performance sections
    expect(screen.getByText('My Daily Attendance Trend')).toBeInTheDocument()
    expect(screen.getByText('6-Month Attendance Rate (%)')).toBeInTheDocument()
    expect(screen.getByText('My Performance Metrics')).toBeInTheDocument()
    expect(screen.getByText('My Class Schedule')).toBeInTheDocument()
    expect(screen.getByText('Physics — Class 10 (A)')).toBeInTheDocument()
    expect(screen.getByText('HR Growth, Bonuses & Increments')).toBeInTheDocument()

    // Admin-granted Class Teacher permissions show up as authorized modules
    expect(screen.getByText('My Authorized Modules & Actions')).toBeInTheDocument()
    expect(screen.getByText('Attendance')).toBeInTheDocument()
    expect(screen.getByText('Students')).toBeInTheDocument()
  })

  it('allows employee to change their own password from the default admin password via the profile card modal', async () => {
    renderDashboard()

    fireEvent.click(screen.getByRole('button', { name: /Change My Password/i }))

    expect(screen.getByText('Change Account Password')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('Enter current password'), { target: { value: 'Default999' } })
    fireEvent.change(screen.getByPlaceholderText('Min 6 characters'), { target: { value: 'EmployeeNew#1' } })
    fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), { target: { value: 'EmployeeNew#1' } })

    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }))

    await waitFor(() => {
      const updated = useUserAccountStore.getState().findAccount('TCH-101')
      expect(updated?.password).toBe('EmployeeNew#1')
      expect(updated?.passwordChangedByUser).toBe(true)
    })
  })
})
