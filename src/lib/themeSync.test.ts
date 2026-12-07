import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useAppStore } from '@/store/appStore'
import { setSlug, clearSlug, setUserId, clearUserId } from '@/lib/storage'
import { authApi } from '@/lib/api'
import {
  reconcileAccountTheme,
  flushPendingThemeSync,
} from './themeSync'

describe('themeSync (cross-device per-account theme persistence)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    clearUserId()
    clearSlug()
    useAppStore.setState({ theme: 'dark', themeUpdatedAt: 0 })
  })

  it('pushes local theme changes to backend for the active account', async () => {
    setSlug('msc')
    setUserId('student1@msc.edu')

    const spy = vi.spyOn(authApi, 'updateTheme').mockResolvedValue({
      success: true,
      theme: 'light',
      updatedAt: 1700000010000,
    })

    useAppStore.getState().setTheme('light', { updatedAt: 1700000010000 })
    await flushPendingThemeSync()

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith({ theme: 'light', updatedAt: 1700000010000 })
  })

  it('applies newer server theme from Mobile when Desktop opens the same Student account, without affecting Teacher or Admin', async () => {
    // 1. Desktop has Student currently set to light at an older timestamp
    setSlug('msc')
    setUserId('student1@msc.edu')
    useAppStore.getState().setTheme('light', { updatedAt: 1700000001000, skipServerSync: true })

    // 2. Teacher on same browser is light at a newer timestamp
    setUserId('teacher1@msc.edu')
    useAppStore.getState().setTheme('light', { updatedAt: 1700000090000, skipServerSync: true })

    // 3. Switch back to Student account and reconcile with Mobile's newer 'dark' theme from server
    setUserId('student1@msc.edu')
    expect(useAppStore.getState().theme).toBe('light')

    await reconcileAccountTheme('dark', 1700000050000)

    expect(useAppStore.getState().theme).toBe('dark')
    expect(useAppStore.getState().themeUpdatedAt).toBe(1700000050000)
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')

    const studentSaved = JSON.parse(localStorage.getItem('edutech-settings_msc_student1@msc.edu') || '{}')
    expect(studentSaved.state?.theme).toBe('dark')

    // 4. Teacher account remains strictly separate ('light')
    setUserId('teacher1@msc.edu')
    expect(useAppStore.getState().theme).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('pushes pending offline local theme changes to server once online', async () => {
    setSlug('msc')
    setUserId('admin@msc.edu')

    // Simulate offline change queued
    const spy = vi.spyOn(authApi, 'updateTheme')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ success: true, theme: 'light', updatedAt: 1700000080000 })

    useAppStore.getState().setTheme('light', { updatedAt: 1700000080000 })
    await flushPendingThemeSync()
    expect(spy).toHaveBeenCalledTimes(1)

    // Online reconnect reconciles with older server theme -> pushes newer local change
    await reconcileAccountTheme('dark', 1700000010000)
    expect(spy).toHaveBeenCalledTimes(2)
    expect(spy).toHaveBeenLastCalledWith({ theme: 'light', updatedAt: 1700000080000 })
  })
})
