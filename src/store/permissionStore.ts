import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createNamespacedStorage, registerStoreReset, registerStoreLoad, flushPendingWrites, getSlug } from '@/lib/storage'
import { flushVaultWrites } from '@/lib/vault/vault'
import { markExplicitUserDelete } from '@/lib/vault/bridge'
import { isLocalComputerMode } from '@/lib/storageMode'
import { schoolsApi } from '@/lib/api'
import { PERMISSION_TREE, createActionSet, ROLE_TEMPLATES, getPermissionNode, type PermissionAction, type ActionSet, type DataScope, type PermissionNode } from '@/lib/permissionConfig'

export type { PermissionAction, ActionSet, DataScope }

export interface PermissionEntry {
  key: string
  actions: ActionSet
}

export interface RolePerm {
  id: string
  name: string
  nameBn: string
  description: string
  descriptionBn: string
  isSystemRole: boolean
  permissions: PermissionEntry[]
  dataScope: DataScope
  createdAt: string
  updatedAt: string
}

export interface StaffPerm {
  id: string
  staffId: string
  staffName: string
  staffNameBn: string
  roleId: string
  role?: string
  email: string
  /**
   * Staff default password — session-only convenience value so admins can
   * view/copy it after setting it. NEVER persisted: `partialize` strips it on
   * every write and `purgeLegacyStaffPasswords` removes it from state
   * persisted by earlier releases. Not a valid login credential: local staff
   * password comparison was removed in Phase 6 (fail-closed sign-in).
   */
  defaultPassword?: string
  overrides: PermissionEntry[]
  dataScope?: DataScope
}

// Backward compat types (deprecated, kept for existing consumers)
export interface TabPerm {
  create: boolean
  read: boolean
  update: boolean
  delete: boolean
}

export interface PagePerm {
  page: string
  pageBn: string
  tabs: Record<string, TabPerm>
}

function buildDefaultPermissions(): PermissionEntry[] {
  const entries: PermissionEntry[] = []
  function walk(nodes: typeof PERMISSION_TREE, prefix = '') {
    for (const node of nodes) {
      const fullKey = prefix ? `${prefix}.${node.key}` : node.key
      entries.push({ key: fullKey, actions: createActionSet() })
      if (node.children) walk(node.children, fullKey)
    }
  }
  walk(PERMISSION_TREE)
  return entries
}

function buildRolePermissions(templateKey: string): PermissionEntry[] {
  const template = ROLE_TEMPLATES[templateKey]
  if (!template) return buildDefaultPermissions()

  const entries: PermissionEntry[] = []
  function walk(nodes: typeof PERMISSION_TREE, prefix = '') {
    for (const node of nodes) {
      const fullKey = prefix ? `${prefix}.${node.key}` : node.key
      const isViewOnly = template.permissions.includes(fullKey)
      const isFullAccess = template.fullAccess?.includes(fullKey)
      const isParentOfFull = template.fullAccess?.some((fa) => fa.startsWith(fullKey + '.'))
      const isChildOfFull = template.fullAccess?.some((fa) => fullKey.startsWith(fa + '.'))
      const isChildOfView = template.permissions.some((p) => fullKey.startsWith(p + '.'))

      if (isFullAccess || isParentOfFull || isChildOfFull) {
        const enabledActions: PermissionAction[] = node.actions
        entries.push({ key: fullKey, actions: createActionSet(enabledActions) })
      } else if (isViewOnly || isChildOfView) {
        entries.push({ key: fullKey, actions: createActionSet(['view']) })
      } else {
        entries.push({ key: fullKey, actions: createActionSet() })
      }
      if (node.children) walk(node.children, fullKey)
    }
  }
  walk(PERMISSION_TREE)
  return entries
}

function createDefaultRoles(): RolePerm[] {
  return []
}

// Merge role permissions with user overrides
function getEffectiveActions(rolePerms: PermissionEntry[], overrides: PermissionEntry[], key: string): ActionSet {
  const roleEntry = rolePerms.find((e) => e.key === key)
  const overrideEntry = (overrides || []).find((e) => e.key === key)

  const base = roleEntry?.actions || createActionSet()
  if (!overrideEntry) return base

  const merged = { ...base }
  for (const action of Object.keys(overrideEntry.actions) as PermissionAction[]) {
    // Override explicitly denies → false
    if (action in overrideEntry.actions && !overrideEntry.actions[action]) {
      merged[action] = false
    } else if (overrideEntry.actions[action]) {
      merged[action] = true
    }
  }
  return merged
}

interface PermissionState {
  roles: RolePerm[]
  staffPermissions: StaffPerm[]
  permissionsUpdatedAt: number
  serverSynced: boolean
  syncing: boolean

  // Server sync
  syncFromServer: (slugOrId?: string) => Promise<void>
  syncToServer: (slugOrId?: string) => Promise<void>

  // Role CRUD
  addRole: (data: Omit<RolePerm, 'id' | 'createdAt' | 'updatedAt'>) => string
  updateRole: (id: string, data: Partial<RolePerm>) => void
  removeRole: (id: string) => void
  duplicateRole: (id: string, newName: string, newNameBn: string) => string | null
  applyPreset: (roleId: string, templateKey: string) => void
  ensurePresetRoles: () => void

  // Staff CRUD
  addStaff: (data: Omit<StaffPerm, 'id' | 'overrides'>) => string
  /** Assigns a teacher/staff member to a role, updating any existing record for that staffId instead of creating duplicates. */
  assignStaffToRole: (data: Omit<StaffPerm, 'id' | 'overrides'>) => string
  removeStaff: (id: string) => void
  setStaffRole: (staffId: string, roleId: string) => void

  // Permission mutations (on role or overrides)
  setRolePerm: (roleId: string, key: string, action: PermissionAction, value: boolean) => void
  setRolePermAll: (roleId: string, key: string, value: boolean) => void
  setRoleAllActions: (roleId: string, key: string, value: boolean) => void
  setOverride: (staffId: string, key: string, actions: ActionSet) => void
  toggleOverrideAction: (staffId: string, key: string, action: PermissionAction, value: boolean) => void
  setOverrideAll: (staffId: string, key: string, value: boolean) => void
  removeOverride: (staffId: string, key: string) => void
  clearOverrides: (staffId: string) => void

  // Data scope
  setStaffDataScope: (staffId: string, scope: DataScope | undefined) => void
  setRoleDataScope: (roleId: string, scope: DataScope) => void
  setStaffPassword: (staffPermId: string, password: string) => void

  // Getters
  getRole: (roleId: string) => RolePerm | undefined
  getStaff: (staffId: string) => StaffPerm | undefined
  getEffectivePerm: (staffId: string, key: string) => ActionSet
  canStaff: (staffId: string, key: string, action: PermissionAction) => boolean
  getStaffDataScope: (staffId: string) => DataScope
  getPermissionSource: (staffId: string, key: string, action: PermissionAction) => 'role' | 'override' | 'admin'

  // Counts
  getRolePermCount: (roleId: string) => number
  getStaffPermCount: (staffId: string) => number

  // Legacy compat (deprecated)
  getPagePermCount: (staffId: string) => number
  getTabPermCount: (staffId: string, pageKey: string) => number
  updateTabPerm: (staffId: string, pageKey: string, tabKey: string, action: 'create' | 'read' | 'update' | 'delete', value: boolean) => void
  setPagePermAll: (staffId: string, pageKey: string, action: 'create' | 'read' | 'update' | 'delete', value: boolean) => void
  setAllTabsPerm: (staffId: string, pageKey: string, tabKey: string, value: boolean) => void
  getPagePerm: (staffId: string, pageKey: string) => PagePerm
  getTabPerm: (staffId: string, pageKey: string, tabKey: string) => TabPerm
}

/**
 * Phase 6 — remove plaintext staff default passwords persisted by earlier
 * releases. Runs once at module load, BEFORE zustand rehydrates, and rewrites
 * only the confirmed sensitive field: roles, staff records, overrides and
 * every other persisted field are preserved untouched. The removed value is
 * never logged or included in any output.
 *
 * Covers the base key and slug-scoped variants (`<base>_<slug>`), matching
 * `createNamespacedStorage`'s key resolution.
 */
function purgeLegacyStaffPasswords() {
  try {
    const base = 'edutech-staff-permissions'
    const keys = Object.keys(localStorage).filter((k) => k === base || k.startsWith(`${base}_`))
    for (const key of keys) {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      const staff = parsed?.state?.staffPermissions
      if (!Array.isArray(staff)) continue
      let changed = false
      for (const member of staff) {
        if (member && typeof member === 'object' && 'defaultPassword' in member) {
          delete member.defaultPassword
          changed = true
        }
      }
      if (changed) localStorage.setItem(key, JSON.stringify(parsed))
    }
  } catch {
    // Malformed persisted state — leave it for zustand to handle.
  }
}

purgeLegacyStaffPasswords()

let permSyncTimer: ReturnType<typeof setTimeout> | null = null

function resolvePermissionTarget(slugOrId?: string): string | null {
  if (slugOrId) return slugOrId
  if (typeof sessionStorage !== 'undefined') {
    const viewingId = sessionStorage.getItem('edutech_viewing_id')
    if (viewingId) return viewingId
  }
  return getSlug() || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_school_id') : null)
}

function sanitizeRemoteStaff(staff: unknown): StaffPerm[] {
  if (!Array.isArray(staff)) return []
  return staff
    .filter((s): s is StaffPerm => Boolean(s && typeof s === 'object'))
    .map((m) => ({
      ...m,
      overrides: Array.isArray(m.overrides) ? m.overrides : [],
      defaultPassword: undefined,
    }))
}

function queuePermissionServerSync(get: () => PermissionState): void {
  if (isLocalComputerMode()) return
  const target = resolvePermissionTarget()
  if (!target) return
  if (permSyncTimer) clearTimeout(permSyncTimer)
  permSyncTimer = setTimeout(() => {
    permSyncTimer = null
    void get().syncToServer(target)
  }, 250)
}

function persistAndSyncPermissions(get: () => PermissionState, immediate = false): void {
  flushPendingWrites()
  void flushVaultWrites()
  if (immediate) {
    if (permSyncTimer) {
      clearTimeout(permSyncTimer)
      permSyncTimer = null
    }
    void get().syncToServer()
  } else {
    queuePermissionServerSync(get)
  }
}

export const usePermissionStore = create<PermissionState>()(
  persist(
    (set, get) => ({
      roles: createDefaultRoles(),
      staffPermissions: [],
      permissionsUpdatedAt: 0,
      serverSynced: false,
      syncing: false,

      syncFromServer: async (slugOrId?: string) => {
        if (isLocalComputerMode()) {
          const slug = getSlug()
          if (slug && typeof localStorage !== 'undefined') {
            try {
              const raw = localStorage.getItem(`edutech-staff-permissions_${slug}`)
              if (raw) {
                const parsed = JSON.parse(raw)
                const parsedUpdatedAt = typeof parsed?.state?.permissionsUpdatedAt === 'number' ? parsed.state.permissionsUpdatedAt : 0
                const local = get()
                const isLocalEmpty = local.roles.length === 0 && local.staffPermissions.length === 0
                if (parsed?.state && (isLocalEmpty || parsedUpdatedAt >= local.permissionsUpdatedAt)) {
                  set({
                    roles: Array.isArray(parsed.state.roles) ? parsed.state.roles : local.roles,
                    staffPermissions: sanitizeRemoteStaff(parsed.state.staffPermissions),
                    permissionsUpdatedAt: parsedUpdatedAt || local.permissionsUpdatedAt,
                  })
                }
              }
            } catch { /* ignore */ }
          }
          set({ serverSynced: true, syncing: false })
          return
        }

        const target = resolvePermissionTarget(slugOrId)
        if (!target) {
          set({ serverSynced: true, syncing: false })
          return
        }
        set({ syncing: true })
        try {
          const res = await schoolsApi.getPermissions(target)
          const remoteRoles = Array.isArray(res?.roles) ? (res.roles as RolePerm[]) : []
          const remoteStaff = sanitizeRemoteStaff(res?.staffPermissions)
          const remoteUpdatedAt = typeof res?.updatedAt === 'number' ? res.updatedAt : 0

          const local = get()
          const hasRemote = remoteRoles.length > 0 || remoteStaff.length > 0
          const hasLocal = local.roles.length > 0 || local.staffPermissions.length > 0

          if (hasRemote && (remoteUpdatedAt >= local.permissionsUpdatedAt || !hasLocal || local.staffPermissions.length === 0)) {
            set({
              roles: remoteRoles.length > 0 ? remoteRoles : local.roles,
              staffPermissions: remoteStaff,
              permissionsUpdatedAt: remoteUpdatedAt || Date.now(),
              serverSynced: true,
              syncing: false,
            })
            flushPendingWrites()
          } else {
            set({ serverSynced: true, syncing: false })
            if (hasLocal && (!hasRemote || local.permissionsUpdatedAt > remoteUpdatedAt)) {
              void get().syncToServer(target)
            }
          }
        } catch {
          set({ syncing: false })
        }
      },

      syncToServer: async (slugOrId?: string) => {
        if (isLocalComputerMode()) return
        const target = resolvePermissionTarget(slugOrId)
        if (!target) return
        const state = get()
        const hasAnyData = state.roles.length > 0 || state.staffPermissions.length > 0
        if (!hasAnyData && !state.serverSynced) return
        try {
          const cleanStaff = state.staffPermissions.map((m) => {
            const { defaultPassword: _omitted, ...rest } = m
            return rest
          })
          const ts = state.permissionsUpdatedAt || Date.now()
          await schoolsApi.savePermissions(target, {
            roles: state.roles,
            staffPermissions: cleanStaff,
            updatedAt: ts,
          })
        } catch {
          /* keep local persistence; retry on next edit */
        }
      },

      // ─── Role CRUD ────────────────────────────────────────

      addRole: (data) => {
        const id = `role-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        const now = new Date().toISOString()
        set((state) => ({
          roles: [...state.roles, { ...data, id, createdAt: now, updatedAt: now }],
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get, true)
        return id
      },

      updateRole: (id, data) => {
        set((state) => ({
          roles: state.roles.map((r) => r.id === id ? { ...r, ...data, updatedAt: new Date().toISOString() } : r),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get, true)
      },

      removeRole: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          roles: state.roles.filter((r) => r.id !== id),
          staffPermissions: state.staffPermissions.map((s) =>
            s.roleId === id ? { ...s, roleId: '' } : s
          ),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get, true)
      },

      duplicateRole: (id, newName, newNameBn) => {
        const source = get().roles.find((r) => r.id === id)
        if (!source) return null
        const newId = `role-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        const now = new Date().toISOString()
        const newRole: RolePerm = {
          ...source,
          id: newId,
          name: newName,
          nameBn: newNameBn,
          isSystemRole: false,
          permissions: source.permissions.map((p) => ({ ...p, actions: { ...p.actions } })),
          createdAt: now,
          updatedAt: now,
        }
        set((state) => ({
          roles: [...state.roles, newRole],
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get, true)
        return newId
      },

      applyPreset: (roleId, templateKey) => {
        const template = ROLE_TEMPLATES[templateKey]
        if (!template) return
        set((state) => ({
          roles: state.roles.map((r) => {
            if (r.id !== roleId) return r
            return {
              ...r,
              permissions: buildRolePermissions(templateKey),
              dataScope: template.dataScope,
              updatedAt: new Date().toISOString(),
            }
          }),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get)
      },

      ensurePresetRoles: () => {
        const current = get().roles
        if (current.length > 0) return
        const now = new Date().toISOString()
        const seeded: RolePerm[] = Object.entries(ROLE_TEMPLATES).map(([key, tpl]) => ({
          id: `role-${key}`,
          name: tpl.label,
          nameBn: tpl.labelBn,
          description: tpl.description,
          descriptionBn: tpl.descriptionBn,
          isSystemRole: true,
          permissions: buildRolePermissions(key),
          dataScope: tpl.dataScope,
          createdAt: now,
          updatedAt: now,
        }))
        set({ roles: seeded, permissionsUpdatedAt: get().permissionsUpdatedAt || Date.now() })
        persistAndSyncPermissions(get)
      },

      // ─── Staff CRUD ───────────────────────────────────────

      addStaff: (data) => {
        const id = `SP-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
        const newStaff: StaffPerm = { ...data, id, overrides: [] }
        set((state) => ({
          staffPermissions: [...state.staffPermissions, newStaff],
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get, true)
        return id
      },

      assignStaffToRole: (data) => {
        const current = get().staffPermissions
        const existing =
          current.find((s) => s.staffId === data.staffId) ||
          current.find((s) => !s.staffId && data.email && s.email && s.email.toLowerCase() === data.email.toLowerCase())
        if (existing) {
          const isSameRole = existing.roleId === data.roleId
          const updated: StaffPerm = {
            ...existing,
            staffId: data.staffId,
            staffName: data.staffName || existing.staffName,
            staffNameBn: data.staffNameBn || existing.staffNameBn,
            roleId: data.roleId,
            email: data.email || existing.email,
            defaultPassword: data.defaultPassword ?? existing.defaultPassword,
            overrides: isSameRole ? existing.overrides : [],
          }
          set((state) => {
            let replaced = false
            const next: StaffPerm[] = []
            for (const item of state.staffPermissions) {
              if (item.staffId === data.staffId || item.id === existing.id) {
                if (!replaced) {
                  next.push(updated)
                  replaced = true
                }
              } else {
                next.push(item)
              }
            }
            return { staffPermissions: next, permissionsUpdatedAt: Date.now() }
          })
          persistAndSyncPermissions(get, true)
          return existing.id
        }
        return get().addStaff(data)
      },

      removeStaff: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          staffPermissions: state.staffPermissions.filter((s) => s.id !== id),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get, true)
      },

      setStaffRole: (staffId, roleId) => {
        set((state) => ({
          staffPermissions: state.staffPermissions.map((s) =>
            s.id === staffId ? { ...s, roleId, overrides: [] } : s
          ),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get, true)
      },

      // ─── Permission mutations ─────────────────────────────

      setRolePerm: (roleId, key, action, value) => {
        set((state) => ({
          roles: state.roles.map((r) => {
            if (r.id !== roleId) return r
            const existing = r.permissions.find((p) => p.key === key)
            if (existing) {
              return {
                ...r,
                permissions: r.permissions.map((p) =>
                  p.key === key ? { ...p, actions: { ...p.actions, [action]: value } } : p
                ),
                updatedAt: new Date().toISOString(),
              }
            }
            return {
              ...r,
              permissions: [...r.permissions, { key, actions: createActionSet(value ? [action] : []) }],
              updatedAt: new Date().toISOString(),
            }
          }),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get)
      },

      setRolePermAll: (roleId, key, value) => {
        set((state) => ({
          roles: state.roles.map((r) => {
            if (r.id !== roleId) return r
            const node = findNode(key)
            const allActions = node?.actions || (['view', 'create', 'edit', 'delete'] as PermissionAction[])
            const actions = createActionSet(value ? allActions : [])
            const existing = r.permissions.find((p) => p.key === key)
            if (existing) {
              return {
                ...r,
                permissions: r.permissions.map((p) => p.key === key ? { ...p, actions } : p),
                updatedAt: new Date().toISOString(),
              }
            }
            return {
              ...r,
              permissions: [...r.permissions, { key, actions }],
              updatedAt: new Date().toISOString(),
            }
          }),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get)
      },

      setRoleAllActions: (roleId, key, value) => {
        set((state) => ({
          roles: state.roles.map((r) => {
            if (r.id !== roleId) return r
            const actions = createActionSet(value ? (findNode(key)?.actions || []) : [])
            const existing = r.permissions.find((p) => p.key === key)
            if (existing) {
              return {
                ...r,
                permissions: r.permissions.map((p) => p.key === key ? { ...p, actions } : p),
                updatedAt: new Date().toISOString(),
              }
            }
            return {
              ...r,
              permissions: [...r.permissions, { key, actions }],
              updatedAt: new Date().toISOString(),
            }
          }),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get)
      },

      setOverride: (staffId, key, actions) => {
        set((state) => ({
          staffPermissions: state.staffPermissions.map((s) => {
            if (s.id !== staffId) return s
            const existing = s.overrides.find((o) => o.key === key)
            if (existing) {
              return {
                ...s,
                overrides: s.overrides.map((o) => o.key === key ? { ...o, actions } : o),
              }
            }
            return { ...s, overrides: [...s.overrides, { key, actions }] }
          }),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get)
      },

      toggleOverrideAction: (staffId, key, action, value) => {
        const currentEffective = get().getEffectivePerm(staffId, key)
        const nextActions: ActionSet = { ...currentEffective, [action]: value }
        get().setOverride(staffId, key, nextActions)
      },

      setOverrideAll: (staffId, key, value) => {
        const collectLeafKeys = (prefixKey: string): string[] => {
          const node = findNode(prefixKey)
          if (!node || !node.children || node.children.length === 0) return [prefixKey]
          return node.children.flatMap((c) => collectLeafKeys(`${prefixKey}.${c.key}`))
        }
        const leafKeys = collectLeafKeys(key)
        for (const lk of leafKeys) {
          const leafNode = findNode(lk)
          const allowedActions = leafNode?.actions || ALL_ACTIONS_FALLBACK
          const nextActions = createActionSet(value ? allowedActions : [])
          get().setOverride(staffId, lk, nextActions)
        }
        // Also update the parent key itself if it has children (so view/manage reflect cleanly)
        const parentNode = findNode(key)
        if (parentNode?.children?.length) {
          get().setOverride(staffId, key, createActionSet(value ? parentNode.actions : []))
        }
      },

      removeOverride: (staffId, key) => {
        set((state) => ({
          staffPermissions: state.staffPermissions.map((s) =>
            s.id === staffId ? { ...s, overrides: s.overrides.filter((o) => o.key !== key) } : s
          ),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get)
      },

      clearOverrides: (staffId) => {
        set((state) => ({
          staffPermissions: state.staffPermissions.map((s) =>
            s.id === staffId ? { ...s, overrides: [] } : s
          ),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get)
      },

      // ─── Data scope ───────────────────────────────────────

      setStaffDataScope: (staffId, scope) => {
        set((state) => ({
          staffPermissions: state.staffPermissions.map((s) =>
            s.id === staffId ? { ...s, dataScope: scope } : s
          ),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get, true)
      },

      setRoleDataScope: (roleId, scope) => {
        set((state) => ({
          roles: state.roles.map((r) =>
            r.id === roleId ? { ...r, dataScope: scope, updatedAt: new Date().toISOString() } : r
          ),
          permissionsUpdatedAt: Date.now(),
        }))
        persistAndSyncPermissions(get, true)
      },

      setStaffPassword: (staffPermId, password) =>
        set((state) => ({
          staffPermissions: state.staffPermissions.map((s) =>
            s.id === staffPermId ? { ...s, defaultPassword: password } : s
          ),
        })),

      // ─── Getters ──────────────────────────────────────────

      getRole: (roleId) => get().roles.find((r) => r.id === roleId),

      getStaff: (staffId) => get().staffPermissions.find((s) => s.id === staffId),

      getEffectivePerm: (staffId, key) => {
        const staff = get().staffPermissions.find((s) => s.id === staffId)
        if (!staff) return createActionSet()
        const role = get().roles.find((r) => r.id === staff.roleId)
        return getEffectiveActions(role?.permissions || [], staff.overrides || [], key)
      },

      canStaff: (staffId, key, action) => {
        const perm = get().getEffectivePerm(staffId, key)
        return perm[action]
      },

      getStaffDataScope: (staffId) => {
        const staff = get().staffPermissions.find((s) => s.id === staffId)
        if (staff?.dataScope) return staff.dataScope
        const role = get().roles.find((r) => r.id === staff?.roleId)
        return role?.dataScope || 'all'
      },

      getPermissionSource: (staffId, key, action) => {
        const staff = get().staffPermissions.find((s) => s.id === staffId)
        if (!staff) return 'role'
        const override = (staff.overrides || []).find((o) => o.key === key)
        if (override?.actions[action]) return 'override'
        return 'role'
      },

      // ─── Counts ───────────────────────────────────────────

      getRolePermCount: (roleId) => {
        const role = get().roles.find((r) => r.id === roleId)
        if (!role) return 0
        return role.permissions.filter((p) => Object.values(p.actions).some(Boolean)).length
      },

      getStaffPermCount: (staffId) => {
        const staff = get().staffPermissions.find((s) => s.id === staffId)
        if (!staff) return 0
        const role = get().roles.find((r) => r.id === staff.roleId)
        const keys = new Set<string>()
        for (const p of role?.permissions || []) {
          if (Object.values(p.actions).some(Boolean)) keys.add(p.key)
        }
        for (const o of staff.overrides || []) {
          if (Object.values(o.actions).some(Boolean)) keys.add(o.key)
        }
        return keys.size
      },

      // ─── Legacy compat (deprecated) ───────────────────────

      getPagePermCount: (staffId) => get().getStaffPermCount(staffId),

      getTabPermCount: (staffId, pageKey) => {
        const staff = get().staffPermissions.find((s) => s.id === staffId)
        if (!staff) return 0
        const role = get().roles.find((r) => r.id === staff.roleId)
        const allKeys = (role?.permissions || []).concat(staff.overrides || []).map((p) => p.key)
        return allKeys.filter((k) => k.startsWith(pageKey + '.')).length
      },

      updateTabPerm: (staffId, pageKey, tabKey, action, value) => {
        const key = `${pageKey}.${tabKey}`
        const actionMap: Record<string, PermissionAction> = { create: 'create', read: 'view', update: 'edit', delete: 'delete' }
        const permAction = actionMap[action] || 'view'
        const staff = get().staffPermissions.find((s) => s.id === staffId)
        if (!staff) return
        const currentEffective = get().getEffectivePerm(staffId, key)
        if (value === currentEffective[permAction]) return
        const overrideActions = { ...currentEffective, [permAction]: value }
        get().setOverride(staffId, key, overrideActions)
      },

      setPagePermAll: (staffId, pageKey, action, value) => {
        const actionMap: Record<string, PermissionAction> = { create: 'create', read: 'view', update: 'edit', delete: 'delete' }
        const permAction = actionMap[action] || 'view'
        const page = findNode(pageKey)
        if (!page) return
        const childKeys = collectKeys(pageKey)
        for (const k of childKeys) {
          const currentEffective = get().getEffectivePerm(staffId, k)
          const overrideActions = { ...currentEffective, [permAction]: value }
          get().setOverride(staffId, k, overrideActions)
        }
      },

      setAllTabsPerm: (staffId, pageKey, tabKey, value) => {
        const key = `${pageKey}.${tabKey}`
        if (value) {
          const node = findNode(key)
          const actions = createActionSet(node?.actions || [])
          get().setOverride(staffId, key, actions)
        } else {
          get().setOverride(staffId, key, createActionSet())
        }
      },

      getPagePerm: (staffId, pageKey) => {
        const perm = get().getEffectivePerm(staffId, pageKey)
        return {
          page: pageKey,
          pageBn: '',
          tabs: {
            '*': {
              create: perm.create,
              read: perm.view,
              update: perm.edit,
              delete: perm.delete,
            },
          },
        }
      },

      getTabPerm: (staffId, pageKey, tabKey) => {
        const key = tabKey === '*' ? pageKey : `${pageKey}.${tabKey}`
        const perm = get().getEffectivePerm(staffId, key)
        return { create: perm.create, read: perm.view, update: perm.edit, delete: perm.delete }
      },
    }),
    {
      name: 'edutech-staff-permissions',
      storage: createNamespacedStorage('edutech-staff-permissions'),
      // Phase 6 — staff default passwords never persist. `undefined` fields
      // are dropped by JSON serialization, so the key is absent entirely.
      partialize: (state) => {
        const { syncing: _syncing, ...rest } = state
        return {
          ...rest,
          staffPermissions: state.staffPermissions.map((m) => ({ ...m, defaultPassword: undefined })),
        }
      },
    }
  )
)

// Helpers
const ALL_ACTIONS_FALLBACK: PermissionAction[] = ['view', 'create', 'edit', 'delete']

function findNode(key: string): PermissionNode | undefined {
  return getPermissionNode(key)
}

function collectKeys(prefix: string): string[] {
  const keys: string[] = [prefix]
  function walk(nodes: typeof PERMISSION_TREE, parentKey: string) {
    for (const node of nodes) {
      const fullKey = parentKey ? `${parentKey}.${node.key}` : node.key
      if (fullKey.startsWith(prefix)) keys.push(fullKey)
      if (node.children) walk(node.children, fullKey)
    }
  }
  walk(PERMISSION_TREE, '')
  return [...new Set(keys.filter((k) => k.startsWith(prefix)))]
}

registerStoreReset(() => {
  if (permSyncTimer) {
    clearTimeout(permSyncTimer)
    permSyncTimer = null
  }
  usePermissionStore.setState({
    roles: [],
    staffPermissions: [],
    permissionsUpdatedAt: 0,
    serverSynced: false,
    syncing: false,
  })
})

registerStoreLoad(() => {
  const slug = getSlug()
  if (!slug) return
  try {
    const raw = localStorage.getItem(`edutech-staff-permissions_${slug}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed.state) {
        usePermissionStore.setState({
          ...parsed.state,
          syncing: false,
        })
      }
    }
  } catch {
    // ignore
  }
})
