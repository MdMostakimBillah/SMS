import { useEffect, useMemo, useState } from 'react'
import { SettingsPanel } from '../components/SettingsPanel'
import { Plus, Users, Shield, Trash2, UserPlus, CheckCircle2, ArrowRight } from 'lucide-react'
import { usePermissionStore } from '@/store/permissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useAuth } from '@/contexts/AuthContext'
import { usePermission } from '@/hooks/usePermission'
import {
  assignEmployeesToRoles,
  isStaffCategory,
  resolveActiveSchoolTarget,
  resolveDefaultRoleIdForEmployee,
} from '@/lib/employeeRoleSync'

interface Props {
  isBn: boolean
  onBack: () => void
  onCreateRole: () => void
  onEditRole: (roleId: string) => void
  onOpenStaffAccess?: () => void
}

export function RolesList({ isBn, onBack, onCreateRole, onEditRole, onOpenStaffAccess }: Props) {
  const bn = isBn
  const { user } = useAuth()
  const { roles, staffPermissions, removeRole, ensurePresetRoles } = usePermissionStore()
  const teachers = useTeacherStore((s) => s.teachers)
  const [selectedRoleMap, setSelectedRoleMap] = useState<Record<string, string>>({})
  const [autoAssignedNotice, setAutoAssignedNotice] = useState<number | null>(null)
  const { canManage, canEdit, canCreate, isAdmin } = usePermission()
  const canManageRoles = isAdmin || canManage('settings.roles') || canEdit('settings.roles') || canCreate('settings.roles')

  useEffect(() => {
    const target = resolveActiveSchoolTarget(user?.schoolId)
    void usePermissionStore.getState().syncFromServer(target)
    void useTeacherStore.getState().syncFromServer(target)
  }, [user?.schoolId])

  useEffect(() => {
    if (roles.length === 0) {
      ensurePresetRoles()
    }
  }, [roles.length, ensurePresetRoles])

  const roleStaffCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    staffPermissions.forEach((s) => {
      if (s.roleId) {
        counts[s.roleId] = (counts[s.roleId] || 0) + 1
      }
    })
    return counts
  }, [staffPermissions])

  const assignedIds = useMemo(
    () => new Set(staffPermissions.filter((s) => Boolean(s.roleId)).map((s) => s.staffId)),
    [staffPermissions]
  )

  const unassignedEmployees = useMemo(
    () => teachers.filter((t) => !assignedIds.has(t.id)),
    [teachers, assignedIds]
  )

  const teacherCount = useMemo(
    () => teachers.filter((t) => !isStaffCategory(t)).length,
    [teachers]
  )
  const staffCount = teachers.length - teacherCount

  const handleAutoAssignAll = () => {
    if (unassignedEmployees.length === 0) return
    const count = unassignedEmployees.length
    assignEmployeesToRoles(unassignedEmployees)
    setAutoAssignedNotice(count)
    setTimeout(() => setAutoAssignedNotice(null), 3000)
  }

  const handleAssignOne = (employeeId: string) => {
    const emp = teachers.find((t) => t.id === employeeId)
    if (!emp) return
    const chosenRoleId = selectedRoleMap[employeeId] || resolveDefaultRoleIdForEmployee(emp, roles)
    if (!chosenRoleId) return
    assignEmployeesToRoles([emp], chosenRoleId)
  }

  return (
    <SettingsPanel title="Roles & Permissions" titleBn="ভূমিকা ও অনুমতি" isBn={bn} onBack={onBack}>
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <p className="text-[0.8125rem] text-[var(--text-muted)]">
            {bn
              ? 'নতুন ভূমিকা তৈরি করুন, অনুমতি সেট করুন এবং শিক্ষক ও স্টাফ নির্ধারণ করুন।'
              : 'Create roles, configure module permissions, and assign teachers & staff.'}
          </p>
          {onOpenStaffAccess && (
            <button
              type="button"
              onClick={onOpenStaffAccess}
              className="text-[0.75rem] font-medium text-[var(--brand)] hover:underline bg-transparent border-none cursor-pointer flex items-center gap-1 p-0 shrink-0"
            >
              <span>{bn ? 'স্টাফ অ্যাক্সেস ও পাসওয়ার্ড' : 'Staff Access & Passwords'}</span>
              <ArrowRight size={12} />
            </button>
          )}
        </div>

        {/* Summary strip of institution teachers & staff */}
        <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.75rem]">
          <div className="flex items-center gap-3 flex-wrap text-[var(--text-secondary)]">
            <span>
              <strong className="text-[var(--text-primary)]">{teacherCount}</strong>{' '}
              {bn ? 'শিক্ষক' : 'Teachers'}
            </span>
            <span>•</span>
            <span>
              <strong className="text-[var(--text-primary)]">{staffCount}</strong>{' '}
              {bn ? 'স্টাফ' : 'Staff'}
            </span>
            <span>•</span>
            <span>
              <strong className="text-emerald-600 dark:text-emerald-400">
                {teachers.length - unassignedEmployees.length}
              </strong>{' '}
              {bn ? 'ভূমিকায় যুক্ত' : 'assigned'}
            </span>
          </div>
          {canManageRoles && unassignedEmployees.length > 0 && (
            <button
              type="button"
              onClick={handleAutoAssignAll}
              className="h-7 px-2.5 rounded-lg bg-[var(--brand)] text-white text-[0.6875rem] font-semibold border-none cursor-pointer hover:opacity-90 flex items-center gap-1.5"
            >
              <UserPlus size={12} />
              <span>
                {bn
                  ? `সব শিক্ষক ও স্টাফ যুক্ত করুন (${unassignedEmployees.length})`
                  : `Add All Teachers & Staff (${unassignedEmployees.length})`}
              </span>
            </button>
          )}
        </div>

        {autoAssignedNotice !== null && (
          <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[0.75rem] text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 size={14} className="shrink-0" />
            <span>
              {bn
                ? `${autoAssignedNotice} জন শিক্ষক/স্টাফকে স্বয়ংক্রিয়ভাবে ভূমিকায় যুক্ত করা হয়েছে।`
                : `Assigned ${autoAssignedNotice} teacher/staff member(s) to their matching roles.`}
            </span>
          </div>
        )}

        {roles.map((role) => {
          const staffCountForRole = roleStaffCounts[role.id] || 0
          const permCount = role.permissions.filter((p) => Object.values(p.actions).some(Boolean)).length
          return (
            <div
              key={role.id}
              className="flex items-center justify-between p-3 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] hover:border-[var(--brand)]/20 transition-colors"
            >
              <button
                onClick={() => onEditRole(role.id)}
                className="flex items-center gap-3 flex-1 min-w-0 text-left bg-transparent border-none cursor-pointer p-0"
              >
                <div className="w-9 h-9 rounded-lg bg-[var(--brand)]/10 flex items-center justify-center shrink-0">
                  <Shield size={16} className="text-[var(--brand)]" />
                </div>
                <div className="min-w-0">
                  <div className="text-[0.8125rem] font-semibold text-[var(--text-primary)] truncate">
                    {bn ? role.nameBn || role.name : role.name}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[0.625rem] text-[var(--text-muted)] flex items-center gap-1">
                      <Users size={10} />
                      {staffCountForRole} {bn ? 'শিক্ষক/স্টাফ' : 'assigned'}
                    </span>
                    <span className="text-[0.625rem] text-[var(--text-muted)]">
                      {permCount} {bn ? 'অনুমতি' : 'permissions'}
                    </span>
                    {role.isSystemRole && (
                      <span className="text-[0.5625rem] px-1.5 py-0.5 rounded bg-[var(--amber)]/10 text-[var(--amber)] font-medium">
                        {bn ? 'সিস্টেম' : 'System'}
                      </span>
                    )}
                  </div>
                </div>
              </button>
              {!role.isSystemRole && canManageRoles && (
                <button
                  onClick={() => { if (confirm(bn ? 'এই ভূমিকা মুছে ফেলতে চান?' : 'Delete this role?')) removeRole(role.id) }}
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--red)] hover:bg-[var(--red)]/10 cursor-pointer bg-transparent border-none transition-colors shrink-0"
                  title={bn ? 'মুছে ফেলুন' : 'Delete'}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          )
        })}

        {/* Unassigned Teachers & Staff quick assignment list */}
        {canManageRoles && unassignedEmployees.length > 0 && (
          <div className="p-3.5 rounded-xl border border-amber-500/25 bg-amber-500/5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[0.8125rem] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Users size={14} className="text-[var(--amber)]" />
                <span>
                  {bn
                    ? `অনির্ধারিত শিক্ষক ও স্টাফ (${unassignedEmployees.length})`
                    : `Unassigned Teachers & Staff (${unassignedEmployees.length})`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleAutoAssignAll}
                className="text-[0.6875rem] font-semibold text-[var(--brand)] hover:underline bg-transparent border-none cursor-pointer p-0"
              >
                {bn ? 'সবাইকে স্বয়ংক্রিয় ভূমিকা দিন' : 'Auto-Assign All'}
              </button>
            </div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {unassignedEmployees.map((emp) => {
                const isStaff = isStaffCategory(emp)
                const defaultRole = selectedRoleMap[emp.id] || resolveDefaultRoleIdForEmployee(emp, roles)
                return (
                  <div
                    key={emp.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[0.75rem] font-medium text-[var(--text-primary)] truncate">
                          {bn ? emp.nameBn || emp.nameEn : emp.nameEn || emp.nameBn}
                        </span>
                        <span
                          className={`text-[0.5625rem] px-1.5 py-0.5 rounded font-medium ${
                            isStaff
                              ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
                              : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          {isStaff ? (bn ? 'স্টাফ' : 'Staff') : (bn ? 'শিক্ষক' : 'Teacher')}
                        </span>
                      </div>
                      <div className="text-[0.625rem] text-[var(--text-muted)] font-mono">
                        {emp.id}{emp.designation ? ` · ${emp.designation}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        value={defaultRole}
                        onChange={(e) => setSelectedRoleMap((prev) => ({ ...prev, [emp.id]: e.target.value }))}
                        aria-label={`${emp.nameEn} role`}
                        className="h-7 px-2 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.6875rem] text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {bn ? r.nameBn || r.name : r.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleAssignOne(emp.id)}
                        className="h-7 px-2.5 rounded-lg bg-[var(--brand)] text-white text-[0.6875rem] font-semibold border-none cursor-pointer hover:opacity-90"
                      >
                        {bn ? 'যুক্ত করুন' : 'Assign'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {canManageRoles && (
          <button
            onClick={onCreateRole}
            className="w-full h-11 rounded-xl border border-dashed border-[var(--brand)]/30 text-[var(--brand)] text-[0.875rem] font-semibold cursor-pointer hover:border-[var(--brand)] hover:bg-[var(--brand)]/5 transition-colors flex items-center justify-center gap-2 bg-transparent"
          >
            <Plus size={18} />
            {bn ? 'নতুন ভূমিকা তৈরি করুন' : 'Create New Role'}
          </button>
        )}
      </div>
    </SettingsPanel>
  )
}
