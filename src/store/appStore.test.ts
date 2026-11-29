import { describe, it, expect, beforeEach } from 'vitest'
import { useAppStore } from './appStore'

describe('appStore', () => {
  beforeEach(() => {
    localStorage.clear()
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
})
