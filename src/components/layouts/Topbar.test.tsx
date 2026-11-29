import type { ComponentProps } from 'react'
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Topbar from './Topbar'
import { AuthContext, type User } from '@/contexts/AuthContext'
import { useAppStore } from '@/store/appStore'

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
})
