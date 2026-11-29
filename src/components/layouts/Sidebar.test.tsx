import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Sidebar from './Sidebar'
import { useAppStore } from '@/store/appStore'
import { useClassStore } from '@/store/classStore'
import { schoolsApi } from '@/lib/api'
import * as vault from '@/lib/vault/vault'

const { AuthContext, mockAuthValue } = vi.hoisted(() => {
  const React = require('react')
  const mockUser = {
    id: 'user-1',
    name: 'Admin',
    role: 'school_admin',
    email: 'admin@demo.edu',
    subdomain: 'demo',
    school: { id: 'school-1', domain: 'demo' },
  }
  const mockAuthValue = {
    user: mockUser,
    token: 'mock-token',
    loading: false,
    restoreFailed: false,
    sessionSource: 'server' as const,
    error: null,
    login: vi.fn(),
    logout: vi.fn(),
    register: vi.fn(),
    updateProfile: vi.fn(),
    retryRestore: vi.fn(),
  }
  const AuthContext = React.createContext(mockAuthValue)
  return { AuthContext, mockAuthValue }
})

vi.mock('@/contexts/AuthContext', () => ({
  AuthContext,
  useAuth: () => mockAuthValue,
}))

describe('Sidebar Navigation Bookmarks (Every Page + Subpage)', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem('edutech_inst_slug', 'demo')
    sessionStorage.setItem('edutech_user_id', 'user-1')
    useAppStore.persist?.clearStorage?.()
    useAppStore.setState({ bookmarks: [], bookmarksUpdatedAt: 0, language: 'en' })
    useClassStore.setState({
      institution: {
        name: 'Demo School',
        nameBn: 'ডেমো স্কুল',
        logo: '',
        banner: '',
        bannerPosition: { x: 0, y: 0 },
        brandName: 'EduTech',
        motto: '',
        mottoBn: '',
        eiin: '',
        phone: '',
        email: '',
        address: '',
        website: '',
        subjects: [],
        startTime: '07:30',
        endTime: '14:30',
        breaks: [],
        currentSession: '2025-26',
        sessions: ['2025-26'],
        storageMode: 'cloud',
        serverUrl: '',
        folderName: '',
        lightColors: {} as any,
        darkColors: {} as any,
      },
    })
    vi.restoreAllMocks()
    vi.spyOn(schoolsApi, 'saveBookmarks').mockResolvedValue({
      success: true,
      bookmarks: [],
      updatedAt: Date.now(),
    })
    vi.spyOn(vault, 'writeBookmarksToVaultFolder').mockResolvedValue(true)
  })

  it('expands module subpages in the sidebar and saves > 5 bookmarks to DB and Local PC Storage', async () => {
    render(
      <MemoryRouter initialEntries={['/i/demo/admin/dashboard']}>
        <Sidebar collapsed={false} />
      </MemoryRouter>
    )

    // Expand every multi-page module drawer using "Toggle subpages" buttons
    const toggles = screen.getAllByRole('button', { name: 'Toggle subpages' })
    expect(toggles.length).toBeGreaterThan(0)
    toggles.forEach((btn) => fireEvent.click(btn))

    // Bookmark 7 distinct subpages & modules directly from Sidebar star controls (exceeds old 5 limit)
    const addButtons = screen.getAllByRole('button', { name: /^(Bookmark |Add bookmark)/ })
    expect(addButtons.length).toBeGreaterThanOrEqual(7)
    for (let i = 0; i < 7; i++) {
      fireEvent.click(addButtons[i])
    }

    const saved = useAppStore.getState().bookmarks
    expect(saved).toHaveLength(7)

    // Persisted locally in Local PC Storage mirrors immediately
    const mirror = JSON.parse(localStorage.getItem('edutech-bookmarks_demo_user-1') || '{}')
    expect(mirror.state?.bookmarks).toHaveLength(7)
    const permRaw = JSON.parse(localStorage.getItem('edutech_perm_vault_config') || '{}')
    expect(permRaw.bookmarksByContext?.['demo_user-1']?.bookmarks).toHaveLength(7)

    // Persisted remotely in Institution Database (debounced 150ms)
    await waitFor(() => {
      expect(schoolsApi.saveBookmarks).toHaveBeenLastCalledWith('demo', saved, expect.any(Number))
    })
  })
})
