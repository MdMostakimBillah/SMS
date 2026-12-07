import { useClassStore } from '@/store/classStore'
import { useAppStore } from '@/store/appStore'
import { getVaultStatus } from './vault/vault'
import {
  getPermanentStorageModeSync,
  savePermanentStorageMode,
} from './permanentConfig'

export type StorageMode = 'cloud' | 'local_computer' | 'local_server'

/**
 * Returns true if the active user session is a Super Admin account managing platform level
 * (not viewing or impersonating a specific institution).
 * Super Admin accounts operate strictly on Provider Cloud and can never switch to local computer or own VPS.
 */
export function isSuperAdminAccount(): boolean {
  if (typeof sessionStorage === 'undefined') return false
  const role = sessionStorage.getItem('edutech_user_role')
  const viewingId = sessionStorage.getItem('edutech_viewing_id')
  return role === 'super_admin' && !viewingId
}

/**
 * Returns true if the logged-in user has the 'super_admin' role (even if viewing a tenant school).
 */
export function isSuperAdminUser(): boolean {
  if (typeof sessionStorage === 'undefined') return false
  return sessionStorage.getItem('edutech_user_role') === 'super_admin'
}

/**
 * Returns true if switching to Provider Cloud is permitted.
 * - An institution already running in Provider Cloud ('cloud') is always allowed to remain in cloud.
 * - If an institution is currently in 'local_computer' or 'local_server', switching to Provider Cloud
 *   STRICTLY REQUIRES permission from the Super Admin. Only a Super Admin can approve/switch it.
 */
export function canSwitchToCloud(currentMode?: StorageMode | string | null): boolean {
  if (currentMode === 'cloud') return true
  return isSuperAdminUser()
}

/**
 * Returns true if switching to Local Computer is permitted directly.
 * - An institution already in Local PC stays in Local PC.
 * - Switching from Provider Cloud (or Own VPS) to Local Computer requires Super Admin approval.
 */
export function canSwitchToLocalPc(currentMode?: StorageMode | string | null): boolean {
  if (currentMode === 'local_computer') return true
  return isSuperAdminUser()
}

/**
 * True when an institution admin must submit an approval request to Super Admin
 * before changing between Provider Cloud and Local Computer storage.
 */
export function requiresApprovalForModeSwitch(
  currentMode: StorageMode | string | null | undefined,
  targetMode: StorageMode | string | null | undefined
): boolean {
  if (!targetMode || currentMode === targetMode) return false
  if (isSuperAdminUser()) return false
  if (targetMode === 'cloud' && !canSwitchToCloud(currentMode)) return true
  if (targetMode === 'local_computer' && !canSwitchToLocalPc(currentMode)) return true
  return false
}

/**
 * Returns true if the active institution is operating in Local Computer mode.
 * In this mode, server database mutations (PostgreSQL / Supabase) are completely stopped,
 * and the app relies exclusively on local computer storage (JSON / localStorage).
 * 
 * Note: Super admin accounts NEVER switch to local computer mode.
 */
export function isLocalComputerMode(): boolean {
  return getActiveStorageMode() === 'local_computer'
}

export function isLocalServerMode(): boolean {
  return getActiveStorageMode() === 'local_server'
}

function getActiveInstitutionSlug(): string | null {
  try {
    const s = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_inst_slug') : null
    if (s && s.trim()) return s.trim()
    const l = typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_inst_slug') : null
    if (l && l.trim()) return l.trim()
  } catch {
    /* ignore */
  }
  return null
}

export function clearActiveStorageModeKeys(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('edutech_storage_mode')
      sessionStorage.removeItem('edutech_server_url')
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('edutech_storage_mode')
      localStorage.removeItem('edutech_server_url')
    }
  } catch {
    /* ignore */
  }
}

export function getActiveStorageMode(): StorageMode {
  if (isSuperAdminAccount()) {
    return 'cloud'
  }

  try {
    const slug = getActiveInstitutionSlug()

    // 1. Institution-scoped permanent configuration cache
    const permMode = getPermanentStorageModeSync(slug)
    if (permMode === 'local_computer' || permMode === 'local_server' || permMode === 'cloud') {
      return permMode
    }

    if (slug) {
      // 2a. Slug-scoped session/local overrides never bleed into other accounts
      if (typeof sessionStorage !== 'undefined') {
        const scopedSess = sessionStorage.getItem(`edutech_storage_mode_${slug}`)
        if (scopedSess === 'local_computer' || scopedSess === 'local_server' || scopedSess === 'cloud') {
          return scopedSess as StorageMode
        }
      }
      if (typeof localStorage !== 'undefined') {
        const scopedLoc = localStorage.getItem(`edutech_storage_mode_${slug}`)
        if (scopedLoc === 'local_computer' || scopedLoc === 'local_server' || scopedLoc === 'cloud') {
          return scopedLoc as StorageMode
        }
        const rawClasses = localStorage.getItem(`edutech-classes_${slug}`)
        if (rawClasses) {
          try {
            const parsed = JSON.parse(rawClasses)
            const mode = parsed?.state?.institution?.storageMode
            if (mode === 'cloud' || mode === 'local_computer' || mode === 'local_server') {
              return mode as StorageMode
            }
          } catch { /* ignore */ }
        }
      }

      const inst = useClassStore.getState()?.institution as any
      if (inst && (inst.slug === slug || inst.subdomain === slug || (!inst.slug && !inst.subdomain))) {
        if (inst.storageMode === 'cloud' || inst.storageMode === 'local_computer' || inst.storageMode === 'local_server') {
          return inst.storageMode as StorageMode
        }
      }

      // 2b. Only treat an active vault folder as local_computer if it belongs to this institution slug
      try {
        const vaultStat = getVaultStatus() as any
        if ((vaultStat.connected || vaultStat.needsReconnect || vaultStat.folderName) && vaultStat.boundSlug === slug) {
          return 'local_computer'
        }
      } catch {
        /* ignore */
      }

      return 'cloud'
    }

    // 3. Fallback for unit-test/no-slug contexts
    if (typeof localStorage !== 'undefined') {
      const loc = localStorage.getItem('edutech_storage_mode')
      if (loc === 'local_computer' || loc === 'local_server') {
        return loc as StorageMode
      }
    }

    if (typeof sessionStorage !== 'undefined') {
      const sess = sessionStorage.getItem('edutech_storage_mode')
      if (sess === 'local_computer' || sess === 'local_server') {
        return sess as StorageMode
      }
    }

    try {
      const vaultStat = getVaultStatus()
      if (vaultStat.connected || vaultStat.needsReconnect || vaultStat.folderName) {
        return 'local_computer'
      }
    } catch {
      /* ignore */
    }

    if (typeof sessionStorage !== 'undefined') {
      const sess = sessionStorage.getItem('edutech_storage_mode')
      if (sess === 'cloud') {
        return 'cloud'
      }
    }

    if (typeof localStorage !== 'undefined') {
      const loc = localStorage.getItem('edutech_storage_mode')
      if (loc === 'cloud') {
        return loc as StorageMode
      }
    }

    const instMode = (useClassStore.getState()?.institution as any)?.storageMode
    if (instMode) return instMode as StorageMode

    const appSettingMode = useAppStore.getState()?.settings?.storageSettings?.mode
    if (appSettingMode) return appSettingMode as StorageMode
  } catch {
    /* fallback to cloud */
  }
  return 'cloud'
}

export function getActiveServerUrl(): string {
  if (isSuperAdminAccount()) {
    return ''
  }

  try {
    const mode = getActiveStorageMode()
    if (mode === 'local_server') {
      const slug = getActiveInstitutionSlug()
      if (slug) {
        if (typeof sessionStorage !== 'undefined') {
          const scopedUrl = sessionStorage.getItem(`edutech_server_url_${slug}`)
          if (scopedUrl && scopedUrl.trim()) return scopedUrl.trim().replace(/\/+$/, '')
        }
        if (typeof localStorage !== 'undefined') {
          const scopedLocUrl = localStorage.getItem(`edutech_server_url_${slug}`)
          if (scopedLocUrl && scopedLocUrl.trim()) return scopedLocUrl.trim().replace(/\/+$/, '')
        }
      }
      if (typeof sessionStorage !== 'undefined') {
        const url = sessionStorage.getItem('edutech_server_url')
        if (url && url.trim()) return url.trim().replace(/\/+$/, '')
      }

      const instUrl = (useClassStore.getState()?.institution as any)?.serverUrl
      if (instUrl && typeof instUrl === 'string' && instUrl.trim()) {
        return instUrl.trim().replace(/\/+$/, '')
      }

      const appUrl = useAppStore.getState()?.settings?.storageSettings?.serverUrl
      if (appUrl && typeof appUrl === 'string' && appUrl.trim()) {
        return appUrl.trim().replace(/\/+$/, '')
      }

      if (typeof localStorage !== 'undefined') {
        const url = localStorage.getItem('edutech_server_url')
        if (url && url.trim()) return url.trim().replace(/\/+$/, '')
      }
    }
  } catch {
    /* fallback to default */
  }
  return ''
}

export function setLocalServerUrl(url: string, explicitSlug?: string | null): void {
  const cleanUrl = url.trim().replace(/\/+$/, '')
  const slug = explicitSlug || getActiveInstitutionSlug()
  void savePermanentStorageMode('local_server', cleanUrl, undefined, slug)
  if (typeof sessionStorage !== 'undefined') {
    if (slug) sessionStorage.setItem(`edutech_server_url_${slug}`, cleanUrl)
    sessionStorage.setItem('edutech_server_url', cleanUrl)
  }
  if (typeof localStorage !== 'undefined') {
    if (slug) localStorage.setItem(`edutech_server_url_${slug}`, cleanUrl)
    localStorage.setItem('edutech_server_url', cleanUrl)
  }
  try {
    const inst = useClassStore.getState().institution
    if (inst) {
      useClassStore.getState().updateInstitution({
        ...inst,
        serverUrl: cleanUrl,
      })
    }
    useAppStore.getState().updateSettings({
      storageSettings: {
        ...(useAppStore.getState().settings.storageSettings || { mode: 'local_server', folderName: '' }),
        serverUrl: cleanUrl,
      },
    })
  } catch {
    /* ignore */
  }
}

export function setLocalStorageMode(mode?: StorageMode | string | null, serverUrl?: string, explicitSlug?: string | null): void {
  const validMode: StorageMode = (mode === 'local_computer' || mode === 'local_server') ? mode : 'cloud'
  // Super admin account can never switch away from cloud
  const effectiveMode: StorageMode = isSuperAdminAccount() ? 'cloud' : validMode
  const slug = explicitSlug || getActiveInstitutionSlug()
  const cleanServerUrl = serverUrl !== undefined ? serverUrl.trim().replace(/\/+$/, '') : undefined

  void savePermanentStorageMode(effectiveMode, cleanServerUrl, undefined, slug)

  if (typeof sessionStorage !== 'undefined') {
    if (slug) sessionStorage.setItem(`edutech_storage_mode_${slug}`, effectiveMode)
    sessionStorage.setItem('edutech_storage_mode', effectiveMode)
    if (cleanServerUrl !== undefined) {
      if (slug) sessionStorage.setItem(`edutech_server_url_${slug}`, cleanServerUrl)
      sessionStorage.setItem('edutech_server_url', cleanServerUrl)
    } else if (effectiveMode === 'cloud') {
      if (slug) sessionStorage.removeItem(`edutech_server_url_${slug}`)
      sessionStorage.removeItem('edutech_server_url')
    }
  }
  if (typeof localStorage !== 'undefined') {
    if (slug) localStorage.setItem(`edutech_storage_mode_${slug}`, effectiveMode)
    localStorage.setItem('edutech_storage_mode', effectiveMode)
    if (cleanServerUrl !== undefined) {
      if (slug) localStorage.setItem(`edutech_server_url_${slug}`, cleanServerUrl)
      localStorage.setItem('edutech_server_url', cleanServerUrl)
    } else if (effectiveMode === 'cloud') {
      if (slug) localStorage.removeItem(`edutech_server_url_${slug}`)
      localStorage.removeItem('edutech_server_url')
    }
  }
  try {
    const inst = useClassStore.getState().institution
    if (inst) {
      useClassStore.getState().updateInstitution({
        ...inst,
        storageMode: effectiveMode,
        ...(serverUrl !== undefined ? { serverUrl: serverUrl.trim().replace(/\/+$/, '') } : {}),
      })
    }
    useAppStore.getState().updateSettings({
      storageSettings: {
        ...(useAppStore.getState().settings.storageSettings || { serverUrl: '', folderName: '' }),
        mode: effectiveMode,
        ...(serverUrl !== undefined ? { serverUrl: serverUrl.trim().replace(/\/+$/, '') } : {}),
      },
    })
  } catch {
    /* ignore */
  }
}
