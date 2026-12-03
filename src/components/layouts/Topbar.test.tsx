import type { ComponentProps } from 'react'
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Topbar from './Topbar'
import { AuthContext, type User } from '@/contexts/AuthContext'
import { useAppStore } from '@/store/appStore'
import { useTeacherStore } from '@/store/teacherStore'

type AuthValue = NonNullable<ComponentProps<typeof AuthContext.Provider>['value']>

const adminUser: User = {
  id: 'user-1',
  email: 'admin@daffodil.edu.bd',
  name: 'Principal',
  role: 'school_admin',
  schoolId: 'inst-1',
  schoolName: 'Daffodil High',
  avatar: null,
  subdomain: 'daffodil',
}

const mockAuth: AuthValue = {
  user: adminUser,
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

describe('Topbar', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    useAppStore.persist.clearStorage()
    useTeacherStore.persist?.clearStorage?.()
    useTeacherStore.setState({ teachers: [] })
    useAppStore.setState({ bookmarks: ['/i/daffodil/admin/classes?view=routine'], language: 'en' })
  })

  it('does not render bookmark text button, bookmark icon, or bookmarks dropdown in top panel', () => {
    render(
      <AuthContext.Provider value={mockAuth}>
        <MemoryRouter initialEntries={['/i/daffodil/admin/dashboard']}>
          <Topbar />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(screen.queryByRole('button', { name: /Bookmark current page/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Remove current page bookmark/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Saved bookmarks/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/^Bookmark(ed)?$/i)).not.toBeInTheDocument()
  })

  it('displays employee photo from teacherStore and English name when UI language is English', () => {
    useTeacherStore.setState({
      teachers: [
        {
          id: 'ET0003',
          createdAt: '2026-01-01',
          updatedAt: '2026-01-01',
          status: 'active',
          category: 'teacher',
          photo: 'https://example.com/nusrat.jpg',
          nameEn: 'Nusrat Jahan',
          nameBn: 'নুসরাত জাহান',
          gender: 'female',
          dob: '1990-01-01',
          bloodGroup: 'A+',
          religion: 'Islam',
          phone: '01700000003',
          email: 'nusrat@school.bd',
          address: 'Dhaka',
          nid: '',
          emergencyPhone: '',
          departmentId: '',
          subjectIds: [],
          designation: 'Assistant Teacher',
          qualification: 'M.A',
          experience: '4 Years',
          joiningDate: '2022-01-01',
          salary: 30000,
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
    })

    const employeeUser: User = {
      id: 'acc-ET0003',
      email: 'nusrat@school.bd',
      name: 'নুসরাত জাহান',
      role: 'teacher',
      schoolId: 'daffodil',
      schoolName: 'Daffodil High',
      avatar: null,
      photo: null,
      subdomain: 'daffodil',
      staffId: 'ET0003',
      studentId: 'ET0003',
    }

    render(
      <AuthContext.Provider value={{ ...mockAuth, user: employeeUser }}>
        <MemoryRouter initialEntries={['/i/daffodil/teacher/dashboard']}>
          <Topbar />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(screen.getByText('Nusrat Jahan')).toBeInTheDocument()
    expect(screen.queryByText('নুসরাত জাহান')).not.toBeInTheDocument()
    expect(screen.getByText('Assistant Teacher')).toBeInTheDocument()
    const avatarImg = screen.getByAltText('Nusrat Jahan') as HTMLImageElement
    expect(avatarImg.src).toBe('https://example.com/nusrat.jpg')
  })
})
