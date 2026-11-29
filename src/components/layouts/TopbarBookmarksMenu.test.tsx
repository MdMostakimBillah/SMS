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

describe('TopbarBookmarksMenu (Navigation Bar Every-Page Bookmark)', () => {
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

  it('bookmarks the active subpage directly from the navbar and supports All Pages directory', () => {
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

    // Open All Pages tab and search/bookmark a finance sub-view
    const allPagesTab = screen.getByRole('button', { name: /All Pages/i })
    fireEvent.click(allPagesTab)

    const searchInput = screen.getByPlaceholderText(/Search any page or subpage/i)
    fireEvent.change(searchInput, { target: { value: 'Due Fees' } })

    const duesBookmarkBtn = screen.getByRole('button', { name: /Bookmark Due Fees/i })
    fireEvent.click(duesBookmarkBtn)

    expect(useAppStore.getState().bookmarks).toContain('/i/daffodil/admin/finance?view=dues')
  })
})
