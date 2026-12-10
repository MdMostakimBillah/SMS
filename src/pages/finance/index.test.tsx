import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FeeManagementPage from './index'
import { AuthContext, type AuthContextType } from '@/contexts/AuthContext'
import { useFeeStore } from '@/store/feeStore'
import { useStoreStore } from '@/store/storeStore'
import { useAppStore } from '@/store/appStore'
import { usePermissionStore } from '@/store/permissionStore'
import { useAdmissionStore } from '@/store/admissionStore'
import { useClassStore } from '@/store/classStore'
import { useTeacherStore } from '@/store/teacherStore'

vi.mock('gsap', () => ({
  default: {
    fromTo: vi.fn(),
  },
}))

const adminAuth: AuthContextType = {
  user: { id: 'admin-1', name: 'Admin User', email: 'admin@school.bd', role: 'admin' },
  loading: false,
  restoreFailed: false,
  login: async () => {},
  logout: async () => {},
  retryRestore: async () => {},
  updateUser: () => {},
}

const teacherAuth: AuthContextType = {
  user: { id: 'tch-u-1', name: 'Karim', email: 'karim@school.bd', role: 'teacher', staffId: 'TCH-01' },
  loading: false,
  restoreFailed: false,
  login: async () => {},
  logout: async () => {},
  retryRestore: async () => {},
  updateUser: () => {},
}

describe('FeeManagementPage quick actions', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    usePermissionStore.persist.clearStorage()
    useFeeStore.persist.clearStorage()
    useStoreStore.persist.clearStorage()
    useAppStore.persist.clearStorage()

    useAppStore.setState({
      language: 'en',
      feeCardsOrder: ['structures', 'status', 'collect', 'dues', 'payments', 'waivers', 'reports', 'inactive'],
    })

    usePermissionStore.setState({ roles: [], staffPermissions: [] })
    usePermissionStore.getState().ensurePresetRoles()
    usePermissionStore.getState().addStaff({
      staffId: 'TCH-01',
      staffName: 'Karim',
      staffNameBn: '',
      roleId: 'role-class_teacher',
      email: 'karim@school.bd',
    })

    useTeacherStore.setState({ teachers: [] })
    useAdmissionStore.setState({ students: [], serverSynced: true })
    useClassStore.setState({ classes: [] })
    useFeeStore.setState({ feeCategories: [], structures: [], payments: [] })

    vi.spyOn(useFeeStore.getState(), 'syncFromServer').mockResolvedValue()
    vi.spyOn(useStoreStore.getState(), 'syncFromServer').mockResolvedValue()
  })

  it('excludes Fee Status (Paid / Due) from Quick Actions for admins even with stale feeCardsOrder', async () => {
    render(
      <AuthContext.Provider value={adminAuth}>
        <MemoryRouter initialEntries={['/finance']}>
          <FeeManagementPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Fee Structures')).toBeInTheDocument()
    })

    expect(screen.getByText('Fee Collect')).toBeInTheDocument()
    expect(screen.getByText('Due Fees')).toBeInTheDocument()
    expect(screen.getByText('Payment History')).toBeInTheDocument()
    expect(screen.getByText('Waivers')).toBeInTheDocument()
    expect(screen.getByText('Reports')).toBeInTheDocument()
    expect(screen.getByText('Inactive Dues')).toBeInTheDocument()
    expect(screen.queryByText('Fee Status (Paid / Due)')).not.toBeInTheDocument()
  })

  it('ignores ?view=status for admins with monetary access', async () => {
    render(
      <AuthContext.Provider value={adminAuth}>
        <MemoryRouter initialEntries={['/finance?view=status']}>
          <FeeManagementPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Fee Structures')).toBeInTheDocument()
    })

    expect(screen.queryByText('Fee Status (Paid / Due)')).not.toBeInTheDocument()
  })

  it('keeps Fee Status (Paid / Due) accessible for class teachers without monetary fee permissions', async () => {
    render(
      <AuthContext.Provider value={teacherAuth}>
        <MemoryRouter initialEntries={['/finance']}>
          <FeeManagementPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Fee Status (Paid / Due)')).toBeInTheDocument()
    })

    expect(screen.queryByText('Fee Collect')).not.toBeInTheDocument()
  })
})
