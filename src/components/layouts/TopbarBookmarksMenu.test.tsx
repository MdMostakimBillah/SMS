import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { TopbarBookmarksMenu } from './TopbarBookmarksMenu'
import { AuthContext } from '@/contexts/AuthContext'
import { useAppStore } from '@/store/appStore'
import { schoolsApi } from '@/lib/api'
import * as vault from '@/lib/vault/vault'

const mockAuth = {
  user: {
    id: 'user-1',
    name: 'Principal',
    email: 'admin@daffodil.edu.bd',
    role: 'school_admin',
    schoolId: 'inst-1',
    subdomain: 'daffodil',
  },
  token: 'tok',
  login: async () => {},
  logout: () => {},
  register: async () => {},
  isLoading: false,
  error: null,
  isAuthenticated: true,
  checkAuth: async () => {},
} as any

describe('TopbarBookmarksMenu (Top Panel Bookmark)', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem('edutech_inst_slug', 'daffodil')
    sessionStorage.setItem('edutech_user_id', 'user-1')
    useAppStore.setState({ bookmarks: [], bookmarksUpdatedAt: 0 })
    vi.spyOn(schoolsApi, 'saveBookmarks').mockResolvedValue({
      success: true,
      bookmarks: [],
      updatedAt: Date.now(),
    })
    vi.spyOn(vault, 'writeBookmarksToVaultFolder').mockResolvedValue(true)
  })

  it('bookmarks active page from top panel without showing sync status or All Pages tabs', () => {
    render(
      <AuthContext.Provider value={mockAuth}>
        <MemoryRouter initialEntries={['/i/daffodil/admin/students/id-cards']}>
          <TopbarBookmarksMenu
            isBn={false}
            isMobile={false}
            isOpen={true}
            onToggleOpen={() => {}}
            onClose={() => {}}
          />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    // Star the currently active subpage right from the navbar
    const currentToggle = screen.getByRole('button', { name: /Bookmark current page/i })
    fireEvent.click(currentToggle)

    expect(useAppStore.getState().bookmarks).toContain('/i/daffodil/admin/students/id-cards')

    // Top panel must NOT render sync status badges or "All Pages" tabs
    expect(screen.queryByText(/DB \+ Local PC/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /All Pages/i })).not.toBeInTheDocument()
    expect(screen.getByText('/i/daffodil/admin/students/id-cards')).toBeInTheDocument()
  })
})
