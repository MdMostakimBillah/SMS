import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useAppStore } from '@/store/appStore'
import { schoolsApi } from './api'
import * as vault from './vault/vault'
import { setUserId } from './storage'
import {
  getBookmarkContext,
  saveBookmarksToLocalPc,
  saveBookmarksToInstitutionDb,
  syncBookmarksWithServerAndLocal,
  flushPendingBookmarkSync,
} from './bookmarkSync'

describe('Dual Bookmark Persistence (Institution DB + Local PC Storage)', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    useAppStore.persist.clearStorage()
    sessionStorage.setItem('edutech_inst_slug', 'demo-school')
    sessionStorage.setItem('edutech_user_id', 'user-1')
    useAppStore.setState({ bookmarks: [], bookmarksUpdatedAt: 0 })
    vi.restoreAllMocks()
  })

  it('saves bookmarks to Local PC Storage layers (localStorage mirror, permanent config, and connected Vault)', async () => {
    const vaultSpy = vi.spyOn(vault, 'writeBookmarksToVaultFolder').mockResolvedValue(true)

    await saveBookmarksToLocalPc(['/i/demo-school/admin/finance?view=dues', '/i/demo-school/admin/students/id-cards'], 1700001000000, 'demo-school')

    const mirror = JSON.parse(localStorage.getItem('edutech-bookmarks_demo-school_user-1') || '{}')
    expect(mirror.state.bookmarks).toEqual([
      '/i/demo-school/admin/finance?view=dues',
      '/i/demo-school/admin/students/id-cards',
    ])
    expect(mirror.state.updatedAt).toBe(1700001000000)

    const permRaw = JSON.parse(localStorage.getItem('edutech_perm_vault_config') || '{}')
    expect(permRaw.bookmarksByContext?.['demo-school_user-1']?.bookmarks).toHaveLength(2)

    expect(vaultSpy).toHaveBeenCalledWith(
      ['/i/demo-school/admin/finance?view=dues', '/i/demo-school/admin/students/id-cards'],
      1700001000000,
      'demo-school',
      'user-1'
    )
  })

  it('queues offline DB failure locally and flushes to Institution DB once online', async () => {
    const saveSpy = vi
      .spyOn(schoolsApi, 'saveBookmarks')
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce({
        success: true,
        bookmarks: ['/i/demo-school/admin/classes'],
        updatedAt: 1700002000000,
      })

    useAppStore.setState({ bookmarks: ['/i/demo-school/admin/classes'], bookmarksUpdatedAt: 1700002000000 })
    const ok1 = await saveBookmarksToInstitutionDb(['/i/demo-school/admin/classes'], 1700002000000, 'demo-school')
    expect(ok1).toBe(false)
    expect(localStorage.getItem('edutech_bookmarks_pending_demo-school_user-1')).toBeTruthy()

    const flushed = await flushPendingBookmarkSync()
    expect(flushed).toBe(true)
    expect(saveSpy).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem('edutech_bookmarks_pending_demo-school_user-1')).toBeNull()
  })

  it('reconciles newer server bookmarks into appStore and Local PC Storage', async () => {
    vi.spyOn(vault, 'readBookmarksFromVaultFolder').mockResolvedValue(null)
    const vaultWriteSpy = vi.spyOn(vault, 'writeBookmarksToVaultFolder').mockResolvedValue(true)
    vi.spyOn(schoolsApi, 'getBookmarks').mockResolvedValue({
      bookmarks: ['/i/demo-school/admin/exams/omr', '/i/demo-school/admin/settings'],
      updatedAt: 1800000000000,
    })

    await syncBookmarksWithServerAndLocal('demo-school')

    expect(useAppStore.getState().bookmarks).toEqual([
      '/i/demo-school/admin/exams/omr',
      '/i/demo-school/admin/settings',
    ])
    expect(vaultWriteSpy).toHaveBeenCalled()
  })

  it('stores bookmarks strictly per account and skips unauthenticated writes', async () => {
    const vaultSpy = vi.spyOn(vault, 'writeBookmarksToVaultFolder').mockResolvedValue(true)

    sessionStorage.setItem('edutech_user_id', 'user-alpha')
    await saveBookmarksToLocalPc(['/i/demo-school/admin/dashboard'], 1800001000000, 'demo-school')

    sessionStorage.setItem('edutech_user_id', 'user-beta')
    await saveBookmarksToLocalPc(['/i/demo-school/teacher/attendance'], 1800002000000, 'demo-school')

    const alphaMirror = JSON.parse(localStorage.getItem('edutech-bookmarks_demo-school_user-alpha') || '{}')
    const betaMirror = JSON.parse(localStorage.getItem('edutech-bookmarks_demo-school_user-beta') || '{}')
    expect(alphaMirror.state.bookmarks).toEqual(['/i/demo-school/admin/dashboard'])
    expect(betaMirror.state.bookmarks).toEqual(['/i/demo-school/teacher/attendance'])
    expect(localStorage.getItem('edutech-bookmarks_demo-school')).toBeNull()

    // Unauthenticated state never writes shared bookmark files
    sessionStorage.removeItem('edutech_user_id')
    localStorage.removeItem('edutech_user_id')
    await saveBookmarksToLocalPc(['/i/demo-school/admin/classes'], 1800003000000, 'demo-school')
    expect(vaultSpy).toHaveBeenCalledTimes(2)
  })

  it('prevents account cross-contamination on switch and syncs newer local clears to Provider Cloud', async () => {
    vi.spyOn(vault, 'readBookmarksFromVaultFolder').mockResolvedValue(null)
    vi.spyOn(vault, 'writeBookmarksToVaultFolder').mockResolvedValue(true)

    // Account Alpha saves bookmarks
    setUserId('alpha@school.com')
    useAppStore.getState().setBookmarks(['/i/demo-school/admin/classes?view=routine'], 1900001000000, {
      skipServerSync: true,
    })

    // Switch directly to Account Beta on the same institution slug
    const getSpy = vi.spyOn(schoolsApi, 'getBookmarks').mockResolvedValue({
      bookmarks: ['/i/demo-school/teacher/attendance'],
      updatedAt: 1900002000000,
    })
    setUserId('beta@school.com')
    await syncBookmarksWithServerAndLocal('demo-school')

    expect(getSpy).toHaveBeenCalledWith('demo-school')
    expect(useAppStore.getState().bookmarks).toEqual(['/i/demo-school/teacher/attendance'])
    const betaMirror = JSON.parse(localStorage.getItem('edutech-bookmarks_demo-school_beta@school.com') || '{}')
    expect(betaMirror.state.bookmarks).toEqual(['/i/demo-school/teacher/attendance'])

    // Account Beta explicitly clears all bookmarks at a newer timestamp — Provider Cloud receives [] cleanly
    const saveSpy = vi.spyOn(schoolsApi, 'saveBookmarks').mockResolvedValue({
      success: true,
      bookmarks: [],
      updatedAt: 1900003000000,
    })
    getSpy.mockResolvedValue({
      bookmarks: ['/i/demo-school/teacher/attendance'],
      updatedAt: 1900002000000,
    })
    localStorage.setItem(
      'edutech-bookmarks_demo-school_beta@school.com',
      JSON.stringify({ state: { bookmarks: [], updatedAt: 1900003000000 }, version: 1 })
    )
    useAppStore.setState({ bookmarks: [], bookmarksUpdatedAt: 1900003000000 })

    await syncBookmarksWithServerAndLocal('demo-school')
    expect(saveSpy).toHaveBeenCalledWith('demo-school', [], 1900003000000)
    expect(useAppStore.getState().bookmarks).toEqual([])
  })

  it('resolves account context from offline session fallback when sessionStorage is empty', () => {
    sessionStorage.clear()
    localStorage.clear()
    localStorage.setItem(
      'edutech_offline_session',
      JSON.stringify({
        user: {
          id: 'u-offline-1',
          email: 'principal@demo.edu.bd',
          role: 'school_admin',
          schoolId: 'school-1',
        },
        savedAt: Date.now(),
        slug: 'demo',
      })
    )
    sessionStorage.setItem('edutech_inst_slug', 'demo')

    const ctx = getBookmarkContext('demo')
    expect(ctx.userId).toBe('principal@demo.edu.bd')
    expect(ctx.mirrorKey).toBe('edutech-bookmarks_demo_principal@demo.edu.bd')
  })
})
