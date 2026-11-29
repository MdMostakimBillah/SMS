import type { ComponentProps } from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { BookmarkSettingsPanel } from './BookmarkSettings'
import SettingsPage from '../index'
import { AuthContext, type User } from '@/contexts/AuthContext'
import { useAppStore } from '@/store/appStore'
import { usePermissionStore } from '@/store/permissionStore'
import { createActionSet } from '@/lib/permissionConfig'
import { schoolsApi } from '@/lib/api'
import * as vault from '@/lib/vault/vault'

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

const teacherUser: User = {
  id: 'user-teacher',
  email: 'teacher@daffodil.edu.bd',
  name: 'Karim Teacher',
  role: 'teacher',
  staffId: 'staff-1',
  schoolId: 'inst-1',
  schoolName: 'Daffodil High',
  avatar: null,
  subdomain: 'daffodil',
}

function LocationSpy() {
  const loc = useLocation()
  return <span data-testid="nav-location">{`${loc.pathname}${loc.search}`}</span>
}

describe('BookmarkSettingsPanel & Settings URL sync', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    useAppStore.persist.clearStorage()
    usePermissionStore.persist.clearStorage()
    usePermissionStore.setState({ roles: [], staffPermissions: [] })
    sessionStorage.setItem('edutech_inst_slug', 'daffodil')
    sessionStorage.setItem('edutech_user_id', 'user-admin')
    useAppStore.setState({ bookmarks: [], bookmarksUpdatedAt: 0 })

    vi.spyOn(schoolsApi, 'getBookmarks').mockResolvedValue({
      success: true,
      bookmarks: [],
      updatedAt: 0,
    })
    vi.spyOn(schoolsApi, 'saveBookmarks').mockResolvedValue({
      success: true,
      bookmarks: [],
      updatedAt: Date.now(),
    })
    vi.spyOn(vault, 'writeBookmarksToVaultFolder').mockResolvedValue(true)
  })

  it('bookmarks any specific page & subpage from settings without limit and stores per account', async () => {
    render(
      <AuthContext.Provider value={makeAuth(adminUser)}>
        <MemoryRouter initialEntries={['/i/daffodil/admin/settings?panel=bookmarks']}>
          <BookmarkSettingsPanel isBn={false} onBack={() => {}} />
          <LocationSpy />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(screen.queryByText(/Institution DB \+ Local PC/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Saved in Local PC/i)).not.toBeInTheDocument()

    const targetPaths = [
      '/i/daffodil/admin/classes?view=routine',
      '/i/daffodil/admin/library?view=overdue',
      '/i/daffodil/admin/finance?view=dues',
      '/i/daffodil/admin/store?view=sales',
      '/i/daffodil/admin/hr?view=increment',
      '/i/daffodil/admin/settings?panel=backup-storage',
    ]

    for (const target of targetPaths) {
      const pathEl = screen.getByText(target)
      const row = pathEl.closest('div.flex')
      expect(row).not.toBeNull()
      const starBtn = row!.querySelector('button[aria-label="Add bookmark"]') as HTMLButtonElement
      expect(starBtn).not.toBeNull()
      fireEvent.click(starBtn)
    }

    const saved = useAppStore.getState().bookmarks
    expect(saved).toHaveLength(6)
    for (const target of targetPaths) {
      expect(saved).toContain(target)
    }

    await waitFor(() => {
      expect(schoolsApi.saveBookmarks).toHaveBeenCalledWith('daffodil', saved, expect.any(Number))
    })
    const storedAccountJson = localStorage.getItem('edutech-bookmarks_daffodil_user-admin')
    expect(storedAccountJson).toBeTruthy()
    expect(JSON.parse(storedAccountJson!).state.bookmarks).toEqual(saved)

    // Clicking the page title/path opens that exact specific subpage
    fireEvent.click(screen.getByText('/i/daffodil/admin/library?view=overdue'))
    expect(screen.getByTestId('nav-location')).toHaveTextContent('/i/daffodil/admin/library?view=overdue')
  })

  it('filters Saved bookmarks (including custom URLs), supports search, and clears cleanly', () => {
    useAppStore.setState({
      bookmarks: [
        '/i/daffodil/admin/transport?view=routes',
        '/i/daffodil/admin/students/all?section=A',
      ],
      bookmarksUpdatedAt: 1000,
    })

    render(
      <AuthContext.Provider value={makeAuth(adminUser)}>
        <MemoryRouter initialEntries={['/i/daffodil/admin/settings?panel=bookmarks']}>
          <BookmarkSettingsPanel isBn={false} onBack={() => {}} />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Saved/i }))
    expect(screen.getByText('/i/daffodil/admin/transport?view=routes')).toBeInTheDocument()
    expect(screen.getByText('/i/daffodil/admin/students/all?section=A')).toBeInTheDocument()
    expect(screen.queryByText('/i/daffodil/admin/hostel?view=students')).not.toBeInTheDocument()

    const filterInput = screen.getByPlaceholderText('Filter pages by name or URL...')
    fireEvent.change(filterInput, { target: { value: 'transport' } })
    expect(screen.getByText('/i/daffodil/admin/transport?view=routes')).toBeInTheDocument()
    expect(screen.queryByText('/i/daffodil/admin/students/all?section=A')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Clear all/i }))
    expect(useAppStore.getState().bookmarks).toEqual([])
  })

  it('hides admin-only Settings panels and restricted sub-tabs from non-admin staff', () => {
    sessionStorage.setItem('edutech_user_id', 'user-teacher')
    usePermissionStore.setState({
      roles: [
        {
          id: 'role-teacher',
          name: 'Teacher',
          nameBn: 'শিক্ষক',
          description: 'Teacher access',
          descriptionBn: 'শিক্ষক অ্যাক্সেস',
          isSystemRole: true,
          dataScope: 'assigned',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          permissions: [
            { key: 'settings', actions: createActionSet(['view']) },
            { key: 'library.books', actions: createActionSet(['view']) },
          ],
        },
      ],
      staffPermissions: [
        {
          id: 'sp-teacher',
          staffId: 'staff-1',
          staffName: 'Karim Teacher',
          staffNameBn: 'করিম',
          roleId: 'role-teacher',
          email: 'teacher@daffodil.edu.bd',
          overrides: [],
        },
      ],
    })

    render(
      <AuthContext.Provider value={makeAuth(teacherUser)}>
        <MemoryRouter initialEntries={['/i/daffodil/teacher/settings?panel=bookmarks']}>
          <BookmarkSettingsPanel isBn={false} onBack={() => {}} />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(screen.getByText('/i/daffodil/teacher/library?view=books')).toBeInTheDocument()
    expect(screen.getByText('/i/daffodil/teacher/settings?panel=theme-display')).toBeInTheDocument()
    expect(screen.queryByText('/i/daffodil/teacher/library?view=overdue')).not.toBeInTheDocument()
    expect(screen.queryByText('/i/daffodil/teacher/settings?panel=backup-storage')).not.toBeInTheDocument()
    expect(screen.queryByText('/i/daffodil/teacher/settings?panel=subscription-payment')).not.toBeInTheDocument()
  })

  it('switches active Settings panel reactively when opening a settings?panel=... page from BookmarkSettings', () => {
    render(
      <AuthContext.Provider value={makeAuth(adminUser)}>
        <MemoryRouter initialEntries={['/i/daffodil/admin/settings?panel=bookmarks']}>
          <SettingsPage />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(screen.getByPlaceholderText('Filter pages by name or URL...')).toBeInTheDocument()

    fireEvent.click(screen.getByText('/i/daffodil/admin/settings?panel=language-region'))
    expect(screen.getByText('Timezone')).toBeInTheDocument()
  })
})
