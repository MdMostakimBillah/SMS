import { describe, it, expect, beforeEach } from 'vitest'
import { useAppStore } from './appStore'
import { setSlug, clearSlug, setUserId, clearUserId, loadAllStores } from '@/lib/storage'

describe('appStore', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    clearUserId()
    clearSlug()
    useAppStore.setState({ theme: 'dark', language: 'bn', sidebarOpen: false })
  })

  it('has default state', () => {
    const state = useAppStore.getState()
    expect(state.theme).toBe('dark')
    expect(state.language).toBe('bn')
    expect(state.sidebarOpen).toBe(false)
  })

  it('setTheme changes theme', () => {
    useAppStore.getState().setTheme('light')
    expect(useAppStore.getState().theme).toBe('light')
  })

  it('setTheme applies data-theme and dark class to document', () => {
    useAppStore.getState().setTheme('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)

    useAppStore.getState().setTheme('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('setLanguage changes language', () => {
    useAppStore.getState().setLanguage('en')
    expect(useAppStore.getState().language).toBe('en')
  })

  it('toggleSidebar toggles sidebarOpen', () => {
    expect(useAppStore.getState().sidebarOpen).toBe(false)
    useAppStore.getState().toggleSidebar()
    expect(useAppStore.getState().sidebarOpen).toBe(true)
    useAppStore.getState().toggleSidebar()
    expect(useAppStore.getState().sidebarOpen).toBe(false)
  })

  it('persists theme and language to localStorage', () => {
    useAppStore.getState().setTheme('light')
    useAppStore.getState().setLanguage('en')
    const stored = JSON.parse(localStorage.getItem('edutech-settings') || '{}')
    expect(stored.state.theme).toBe('light')
    expect(stored.state.language).toBe('en')
  })

  it('does not persist sidebarOpen', () => {
    useAppStore.getState().toggleSidebar()
    const stored = JSON.parse(localStorage.getItem('edutech-settings') || '{}')
    expect(stored.state?.sidebarOpen).toBeUndefined()
  })

  it('supports unlimited bookmarks across any single page and reorders/clears cleanly', () => {
    useAppStore.setState({ bookmarks: [], bookmarksUpdatedAt: 0 })
    const paths = [
      '/i/demo/admin/dashboard',
      '/i/demo/admin/students/admission',
      '/i/demo/admin/students/id-cards',
      '/i/demo/admin/teachers/all',
      '/i/demo/admin/exams/marksheet',
      '/i/demo/admin/finance?view=dues',
      '/i/demo/admin/store?view=sales',
    ]

    for (const p of paths) {
      useAppStore.getState().toggleBookmark(p)
    }
    expect(useAppStore.getState().bookmarks).toHaveLength(7)

    useAppStore.getState().reorderBookmarks(0, 6)
    expect(useAppStore.getState().bookmarks[6]).toBe('/i/demo/admin/dashboard')

    useAppStore.getState().removeBookmark('/i/demo/admin/teachers/all')
    expect(useAppStore.getState().bookmarks).toHaveLength(6)

    const stored = JSON.parse(localStorage.getItem('edutech-settings') || '{}')
    expect(stored.state.bookmarks).toHaveLength(6)

    useAppStore.getState().clearBookmarks()
    expect(useAppStore.getState().bookmarks).toEqual([])
  })

  it('preserves user light theme across loadAllStores and setSlug reload sequence', () => {
    setSlug('msc')
    setUserId('alice@msc.com')

    useAppStore.getState().setTheme('light')
    expect(useAppStore.getState().theme).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    // Simulate reload: reset in memory, then run loadAllStores / setSlug
    loadAllStores()
    setSlug('msc')

    expect(useAppStore.getState().theme).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    const raw = JSON.parse(localStorage.getItem('edutech-settings_msc_alice@msc.com') || '{}')
    expect(raw.state?.theme).toBe('light')
  })

  it('isolates theme strictly per account on the same institution and globally without slug', () => {
    setSlug('msc')
    setUserId('alice@msc.com')
    useAppStore.getState().setTheme('light')

    // Switch to Bob on same institution -> should not inherit Alice's light theme
    setUserId('bob@msc.com')
    expect(useAppStore.getState().theme).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    useAppStore.getState().setTheme('dark')

    // Switch back to Alice -> Alice still has light
    setUserId('alice@msc.com')
    expect(useAppStore.getState().theme).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    // Switch to Bob again -> Bob still has dark
    setUserId('bob@msc.com')
    expect(useAppStore.getState().theme).toBe('dark')

    // Global (slug-less) account isolation
    clearSlug()
    clearUserId()
    setUserId('super1@platform.com')
    loadAllStores()
    useAppStore.getState().setTheme('light')
    expect(JSON.parse(localStorage.getItem('edutech-settings_user_super1@platform.com') || '{}').state?.theme).toBe('light')

    setUserId('super2@platform.com')
    loadAllStores()
    expect(useAppStore.getState().theme).toBe('dark')

    setUserId('super1@platform.com')
    loadAllStores()
    expect(useAppStore.getState().theme).toBe('light')
  })
})
