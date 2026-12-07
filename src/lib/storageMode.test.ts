import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  isSuperAdminAccount,
  isSuperAdminUser,
  canSwitchToCloud,
  canSwitchToLocalPc,
  requiresApprovalForModeSwitch,
  isLocalComputerMode,
  getActiveStorageMode,
  setLocalStorageMode,
} from './storageMode'
import { useClassStore, mapSchoolToInstitutionSettings } from '@/store/classStore'
import { useAppStore } from '@/store/appStore'
import { setSlug, clearSlug } from './storage'
import { applyThemeColors, clearThemeColors } from '@/hooks/useThemeColors'

describe('storageMode isolation and super admin restrictions', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    useClassStore.setState({
      institution: {
        ...useClassStore.getState().institution,
        storageMode: 'cloud',
      },
    })
    useAppStore.setState({
      settings: {
        ...useAppStore.getState().settings,
        storageSettings: { mode: 'cloud' },
      },
    })
  })

  afterEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  it('correctly detects a super admin account managing the platform', () => {
    sessionStorage.setItem('edutech_user_role', 'super_admin')
    expect(isSuperAdminAccount()).toBe(true)

    // When viewing an institution, isSuperAdminAccount returns false
    sessionStorage.setItem('edutech_viewing_id', 'inst-udvash')
    expect(isSuperAdminAccount()).toBe(false)
  })

  it('allows normal institution accounts to toggle local computer mode', () => {
    sessionStorage.setItem('edutech_user_role', 'school_admin')
    expect(isSuperAdminAccount()).toBe(false)

    setLocalStorageMode('local_computer')
    expect(sessionStorage.getItem('edutech_storage_mode')).toBe('local_computer')
    expect(isLocalComputerMode()).toBe(true)
    expect(getActiveStorageMode()).toBe('local_computer')
  })

  it('strictly prevents super admin account from switching to local computer or own VPS', () => {
    sessionStorage.setItem('edutech_user_role', 'super_admin')
    expect(isSuperAdminAccount()).toBe(true)

    // Even if local_computer is requested, it must be forced to cloud
    setLocalStorageMode('local_computer')
    expect(sessionStorage.getItem('edutech_storage_mode')).toBe('cloud')
    expect(isLocalComputerMode()).toBe(false)
    expect(getActiveStorageMode()).toBe('cloud')

    // Even if store had local_computer, super admin remains cloud
    useClassStore.setState({
      institution: {
        ...useClassStore.getState().institution,
        storageMode: 'local_computer',
      },
    })
    expect(isLocalComputerMode()).toBe(false)
    expect(getActiveStorageMode()).toBe('cloud')

    // Cannot switch to local_server either
    setLocalStorageMode('local_server')
    expect(sessionStorage.getItem('edutech_storage_mode')).toBe('cloud')
    expect(getActiveStorageMode()).toBe('cloud')
  })

  it('verifies cloud switching permissions via canSwitchToCloud and isSuperAdminUser', () => {
    // Regular institution admin cannot switch from local storage to cloud without super admin
    sessionStorage.setItem('edutech_user_role', 'school_admin')
    expect(isSuperAdminUser()).toBe(false)
    expect(canSwitchToCloud('local_computer')).toBe(false)
    expect(canSwitchToCloud('local_server')).toBe(false)
    // But staying in cloud is always permitted
    expect(canSwitchToCloud('cloud')).toBe(true)

    // Super admin can switch any institution from local storage to cloud
    sessionStorage.setItem('edutech_user_role', 'super_admin')
    sessionStorage.setItem('edutech_viewing_id', 'inst-udvash')
    expect(isSuperAdminUser()).toBe(true)
    expect(canSwitchToCloud('local_computer')).toBe(true)
    expect(canSwitchToCloud('local_server')).toBe(true)
    expect(canSwitchToCloud('cloud')).toBe(true)
  })

  it('requires Super Admin approval for both Cloud -> Local PC and Local PC -> Cloud switches', () => {
    sessionStorage.setItem('edutech_user_role', 'school_admin')
    expect(canSwitchToLocalPc('cloud')).toBe(false)
    expect(canSwitchToLocalPc('local_computer')).toBe(true)
    expect(requiresApprovalForModeSwitch('cloud', 'local_computer')).toBe(true)
    expect(requiresApprovalForModeSwitch('local_computer', 'cloud')).toBe(true)
    expect(requiresApprovalForModeSwitch('cloud', 'cloud')).toBe(false)

    sessionStorage.setItem('edutech_user_role', 'super_admin')
    expect(canSwitchToLocalPc('cloud')).toBe(true)
    expect(requiresApprovalForModeSwitch('cloud', 'local_computer')).toBe(false)
    expect(requiresApprovalForModeSwitch('local_computer', 'cloud')).toBe(false)
  })

  it('isolates Local PC vs Provider Cloud storage modes and theme colors when switching accounts in same browser', () => {
    sessionStorage.setItem('edutech_user_role', 'school_admin')

    // 1. Account A uses Local PC storage + emerald brand color
    setSlug('school-local-a')
    setLocalStorageMode('local_computer', '', 'school-local-a')
    const mappedA = mapSchoolToInstitutionSettings({
      id: 'id-a',
      domain: 'school-local-a',
      name: 'Local School A',
      storageMode: 'local_computer',
      brandColor: '#10b981',
    })
    useClassStore.getState().updateInstitution(mappedA)
    applyThemeColors(mappedA.lightColors!)

    expect(getActiveStorageMode()).toBe('local_computer')
    expect(document.getElementById('edutech-custom-colors')?.textContent).toContain('#10b981')

    // 2. Switch to Account B in Provider Cloud (no brand color set -> defaults to #6366f1, must NOT inherit A's #10b981 or local_computer!)
    setSlug('school-cloud-b')
    const mappedB = mapSchoolToInstitutionSettings(
      {
        id: 'id-b',
        domain: 'school-cloud-b',
        name: 'Cloud School B',
        storageMode: 'cloud',
        brandColor: null,
      },
      mappedA
    )
    setLocalStorageMode(mappedB.storageMode, '', 'school-cloud-b')
    useClassStore.getState().updateInstitution(mappedB)
    applyThemeColors(mappedB.lightColors!)

    expect(mappedB.storageMode).toBe('cloud')
    expect(getActiveStorageMode()).toBe('cloud')
    expect(mappedB.lightColors?.brand).toBe('#6366f1')
    expect(document.getElementById('edutech-custom-colors')?.textContent).toContain('#6366f1')
    expect(document.getElementById('edutech-custom-colors')?.textContent).not.toContain('#10b981')

    // 3. Switch back to Account A -> still preserved as local_computer
    setSlug('school-local-a')
    expect(getActiveStorageMode()).toBe('local_computer')

    clearThemeColors()
    expect(document.getElementById('edutech-custom-colors')).toBeNull()
    clearSlug()
  })
})
