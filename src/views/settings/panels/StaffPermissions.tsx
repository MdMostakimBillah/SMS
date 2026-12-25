import { useState, useMemo, useEffect } from 'react'
import { SettingsPanel } from '../components/SettingsPanel'
import {
  Users,
  Plus,
  Trash2,
  Check,
  Shield,
  Eye,
  EyeOff,
  Copy,
  Search,
  KeyRound,
  Lock,
  Unlock,
  RotateCcw,
} from 'lucide-react'
import { usePermissionStore } from '@/store/permissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useUserAccountStore } from '@/store/userAccountStore'
import { useClassStore } from '@/store/classStore'
import { getSlug } from '@/lib/storage'
import { isLocalComputerMode } from '@/lib/storageMode'
import { authApi } from '@/lib/api'
import { useAuth } from '@/contexts/AuthContext'
import { usePermission } from '@/hooks/usePermission'
import { StaffPermissionMatrix } from './StaffPermissionMatrix'
import {
  assignEmployeesToRoles,
  isStaffCategory,
  resolveActiveSchoolTarget,
  resolveDefaultRoleIdForEmployee,
} from '@/lib/employeeRoleSync'

interface Props {
  isBn: boolean
  onBack: () => void
}

export function StaffPermissionsPanel({ isBn, onBack }: Props) {
  const bn = isBn
  const { user } = useAuth()
  const teachers = useTeacherStore((s) => s.teachers)
  const departments = useTeacherStore((s) => s.departments)
  const institution = useClassStore((s) => s.institution)
  const { canManage, canEdit, canCreate, isAdmin } = usePermission()
  const canManageRoles = isAdmin || canManage('settings.roles') || canEdit('settings.roles') || canCreate('settings.roles')

  const {
    roles,
    staffPermissions,
    assignStaffToRole,
    removeStaff,
    setStaffPassword,
    ensurePresetRoles,
    getStaffPermCount,
  } = usePermissionStore()

  const {
    accounts,
    defaultEmployeePassword,
    setDefaultEmployeePassword,
    setEmployeePasswordByStaffId,
    toggleAccountStatus,
    syncFromTeachers,
  } = useUserAccountStore()

  // Ensure standard roles, permissions, teachers, classes, and teacher login accounts exist
  useEffect(() => {
    const target = resolveActiveSchoolTarget(user?.schoolId)
    void usePermissionStore.getState().syncFromServer(target)
    void useTeacherStore.getState().syncFromServer(target)
    void useClassStore.getState().syncFromServer(target)
  }, [user?.schoolId])

  useEffect(() => {
    if (roles.length === 0) {
      ensurePresetRoles()
    }
    if (teachers.length > 0) {
      const slug = getSlug() || 'default'
      syncFromTeachers(teachers, { id: slug, name: institution?.name || 'Institution', slug }, departments)
    }
  }, [roles.length, teachers, departments, institution?.name, ensurePresetRoles, syncFromTeachers])

  const [selectedStaff, setSelectedStaff] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [newTeacherId, setNewTeacherId] = useState('')
  const [newRoleId, setNewRoleId] = useState('')
  const [showPassword, setShowPassword] = useState<Record<string, boolean>>({})
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  // Admin default password configuration state
  const [defaultPwInput, setDefaultPwInput] = useState(defaultEmployeePassword || '123456')
  const [showDefaultPw, setShowDefaultPw] = useState(false)
  const [applyToExistingUnchanged, setApplyToExistingUnchanged] = useState(true)
  const [defaultPwSaved, setDefaultPwSaved] = useState(false)

  // Inline per-employee password editor
  const [editingPwFor, setEditingPwFor] = useState<string | null>(null)
  const [customPwValue, setCustomPwValue] = useState('')
  const [quickRoleMap, setQuickRoleMap] = useState<Record<string, string>>({})

  useEffect(() => {
    setDefaultPwInput(defaultEmployeePassword || '123456')
  }, [defaultEmployeePassword])

  const availableTeachers = useMemo(() => {
    const assignedIds = new Set(staffPermissions.filter((s) => Boolean(s.roleId)).map((s) => s.staffId))
    return teachers.filter((t) => !assignedIds.has(t.id))
  }, [teachers, staffPermissions])

  const filteredStaff = useMemo(() => {
    if (!search.trim()) return staffPermissions
    const q = search.toLowerCase()
    return staffPermissions.filter(
      (s) =>
        s.staffName.toLowerCase().includes(q) ||
        s.staffNameBn.includes(q) ||
        s.staffId.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
    )
  }, [staffPermissions, search])

  const getEmployeeAccount = (staffId: string) =>
    accounts.find((a) => a.staffId === staffId || a.studentId === staffId || a.id === `acc-tch-${staffId}`)

  const syncServerStaffPassword = (staffId: string, pw: string, name?: string, email?: string) => {
    if (!isLocalComputerMode()) {
      void authApi.setStaffPassword({ staffId, password: pw, name, email }).catch(() => {})
    }
  }

  const handleSaveDefaultPassword = () => {
    const clean = defaultPwInput.trim()
    if (!clean) return
    setDefaultEmployeePassword(clean, applyToExistingUnchanged)
    if (applyToExistingUnchanged) {
      teachers.forEach((t) => {
        const acc = getEmployeeAccount(t.id)
        if (!acc?.passwordChangedByUser) {
          syncServerStaffPassword(t.id, clean, t.nameEn, t.email)
        }
      })
    }
    setDefaultPwSaved(true)
    setTimeout(() => setDefaultPwSaved(false), 2500)
  }

  const handleAdd = () => {
    if (!newTeacherId || !newRoleId) return
    const teacher = teachers.find((t) => t.id === newTeacherId)
    if (!teacher) return
    const slug = getSlug() || 'default'
    syncFromTeachers([teacher], { id: slug, name: institution?.name || 'Institution', slug }, departments)
    const defPw = defaultEmployeePassword || '123456'

    const id = assignStaffToRole({
      staffId: teacher.id,
      staffName: teacher.nameEn,
      staffNameBn: teacher.nameBn,
      roleId: newRoleId,
      email: teacher.email,
      defaultPassword: defPw,
    })
    syncServerStaffPassword(teacher.id, defPw, teacher.nameEn, teacher.email)
    setNewTeacherId('')
    setNewRoleId('')
    setShowAdd(false)
    setSelectedStaff(id)
  }

  const handleQuickAssignEmployee = (teacherId: string) => {
    const teacher = teachers.find((t) => t.id === teacherId)
    if (!teacher) return
    const targetRoleId = quickRoleMap[teacherId] || resolveDefaultRoleIdForEmployee(teacher, roles)
    if (!targetRoleId) return
    const ids = assignEmployeesToRoles([teacher], targetRoleId)
    if (ids[0]) setSelectedStaff(ids[0])
  }

  const handleAssignAllUnassigned = () => {
    if (availableTeachers.length === 0) return
    const ids = assignEmployeesToRoles(availableTeachers)
    if (ids[0] && !selectedStaff) setSelectedStaff(ids[0])
  }

  const handleDelete = (id: string) => {
    removeStaff(id)
    if (selectedStaff === id) setSelectedStaff(null)
  }

  const copyCredentials = (username: string, password: string, id: string) => {
    navigator.clipboard?.writeText(`${username} / ${password}`).catch(() => {})
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 1500)
  }

  const handleSaveCustomPassword = (staffPermId: string, staffId: string) => {
    const clean = customPwValue.trim()
    if (!clean) return
    setStaffPassword(staffPermId, clean)
    setEmployeePasswordByStaffId(staffId, clean, true)
    const teacher = teachers.find((t) => t.id === staffId)
    syncServerStaffPassword(staffId, clean, teacher?.nameEn, teacher?.email)
    setEditingPwFor(null)
    setCustomPwValue('')
  }

  const handleResetToDefault = (staffPermId: string, staffId: string) => {
    const def = defaultEmployeePassword || '123456'
    setStaffPassword(staffPermId, def)
    setEmployeePasswordByStaffId(staffId, def, true)
    const teacher = teachers.find((t) => t.id === staffId)
    syncServerStaffPassword(staffId, def, teacher?.nameEn, teacher?.email)
  }

  const selectedMember = staffPermissions.find((s) => s.id === selectedStaff)
  const selectedRole = selectedMember ? roles.find((r) => r.id === selectedMember.roleId) : null

  return (
    <SettingsPanel title="Staff Access & Credentials" titleBn="স্টাফ অ্যাক্সেস ও পাসওয়ার্ড" isBn={bn} onBack={onBack}>
      <div className="space-y-4">
        <p className="text-[0.8125rem] text-[var(--text-muted)]">
          {bn
            ? 'প্রতিটি কর্মচারীর ইউজারনেম হলো তাদের নিজস্ব এমপ্লয়ি আইডি। ডিফল্ট পাসওয়ার্ড সেট করুন ও অনুমতি নির্ধারণ করুন।'
            : 'Every employee logs in with their own Employee ID as username. Set the default password and grant module permissions.'}
        </p>

        {/* Institution Default Employee Password */}
        {canManageRoles && (
          <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] space-y-2.5">
            <div className="flex items-center gap-2">
              <KeyRound size={15} className="text-[var(--brand)] shrink-0" />
              <span className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                {bn ? 'ডিফল্ট কর্মচারী পাসওয়ার্ড (অ্যাডমিন সেটিংস)' : 'Institution Default Employee Password'}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type={showDefaultPw ? 'text' : 'password'}
                  value={defaultPwInput}
                  onChange={(e) => setDefaultPwInput(e.target.value)}
                  placeholder={bn ? 'ডিফল্ট পাসওয়ার্ড লিখুন...' : 'Enter default password...'}
                  aria-label={bn ? 'ডিফল্ট কর্মচারী পাসওয়ার্ড' : 'Default employee password'}
                  className="w-full h-9 pl-3 pr-9 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-[0.8125rem] font-mono text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
                />
                <button
                  type="button"
                  onClick={() => setShowDefaultPw((p) => !p)}
                  aria-label={bn ? 'পাসওয়ার্ড দেখুন' : 'Toggle default password visibility'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-none cursor-pointer"
                >
                  {showDefaultPw ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              <button
                type="button"
                onClick={handleSaveDefaultPassword}
                disabled={!defaultPwInput.trim()}
                className="h-9 px-3.5 rounded-lg bg-[var(--brand)] text-white text-[0.75rem] font-semibold border-none cursor-pointer disabled:opacity-50 hover:opacity-90 flex items-center justify-center gap-1.5 shrink-0"
              >
                {defaultPwSaved ? <Check size={14} /> : <KeyRound size={13} />}
                {defaultPwSaved
                  ? bn ? 'সংরক্ষিত!' : 'Saved!'
                  : bn ? 'ডিফল্ট সংরক্ষণ' : 'Save Default'}
              </button>
            </div>
            <label className="flex items-center gap-2 text-[0.6875rem] text-[var(--text-muted)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={applyToExistingUnchanged}
                onChange={(e) => setApplyToExistingUnchanged(e.target.checked)}
                className="accent-[var(--brand)]"
              />
              {bn
                ? 'যারা এখনো পাসওয়ার্ড পরিবর্তন করেননি তাদের অ্যাকাউন্টেও প্রয়োগ করুন'
                : 'Apply to existing employees who have not changed their own password yet'}
            </label>
          </div>
        )}

        {/* Search */}
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={bn ? 'নাম বা আইডি দিয়ে খুঁজুন...' : 'Search by name or employee ID...'}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.8125rem] text-[var(--text-primary)] outline-none focus:border-[var(--brand)] placeholder:text-[var(--text-muted)] transition-colors"
          />
        </div>

        {/* Staff List */}
        <div className="space-y-2">
          {filteredStaff.map((member) => {
            const role = roles.find((r) => r.id === member.roleId)
            const teacher = teachers.find((t) => t.id === member.staffId)
            const account = getEmployeeAccount(member.staffId)
            const loginUsername = account?.username || member.staffId
            const displayPassword = account?.password || member.defaultPassword || defaultEmployeePassword || '123456'
            const isChangedByEmp = Boolean(account?.passwordChangedByUser)
            const isLocked = account?.status === 'locked'
            const isEditingThisPw = editingPwFor === member.id

            return (
              <div
                key={member.id}
                className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  selectedStaff === member.id
                    ? 'border-[var(--brand)]/40 bg-[var(--brand-light)]/25'
                    : 'border-[var(--border)] bg-[var(--bg-secondary)] hover:border-[var(--brand)]/25'
                }`}
                onClick={() => setSelectedStaff(member.id)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      role?.isSystemRole ? 'bg-[var(--brand)]/10' : 'bg-purple-500/10'
                    }`}>
                      <Users size={18} className={role?.isSystemRole ? 'text-[var(--brand)]' : 'text-purple-500'} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[0.8125rem] font-semibold text-[var(--text-primary)] truncate">
                          {bn ? (member.staffNameBn || member.staffName) : (member.staffName || member.staffNameBn)}
                        </span>
                        {teacher?.designation && (
                          <span className="text-[0.625rem] px-1.5 py-0.5 rounded bg-[var(--bg-primary)] border border-[var(--border)] text-[var(--text-secondary)]">
                            {teacher.designation}
                          </span>
                        )}
                        {isLocked && (
                          <span className="text-[0.625rem] px-1.5 py-0.5 rounded bg-red-500/10 text-[var(--red)] font-medium">
                            {bn ? 'লক' : 'Locked'}
                          </span>
                        )}
                      </div>
                      <div className="text-[0.6875rem] text-[var(--text-muted)] flex items-center gap-2 flex-wrap mt-0.5">
                        <span>
                          {bn ? 'ইউজারনেম:' : 'Username:'}{' '}
                          <code className="font-mono font-semibold text-[var(--text-primary)]">{loginUsername}</code>
                        </span>
                        <span>•</span>
                        <span>{role ? (bn ? role.nameBn || role.name : role.name) : bn ? 'ভূমিকা নেই' : 'No role'}</span>
                        <span>•</span>
                        <span>{getStaffPermCount(member.id)} {bn ? 'মডিউল' : 'modules'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setShowPassword((prev) => ({ ...prev, [member.id]: !prev[member.id] }))
                      }}
                      title={bn ? 'পাসওয়ার্ড দেখুন' : 'Show password'}
                      className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer bg-transparent border-none"
                    >
                      {showPassword[member.id] ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        copyCredentials(loginUsername, displayPassword, member.id)
                      }}
                      title={bn ? 'লগইন তথ্য কপি' : 'Copy ID & Password'}
                      className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--brand)] cursor-pointer bg-transparent border-none"
                    >
                      {copiedId === member.id ? <Check size={14} className="text-[var(--green)]" /> : <Copy size={14} />}
                    </button>
                    {canManageRoles && account && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          toggleAccountStatus(account.id)
                        }}
                        title={isLocked ? (bn ? 'আনলক করুন' : 'Unlock account') : (bn ? 'লক করুন' : 'Lock account')}
                        className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--amber)] cursor-pointer bg-transparent border-none"
                      >
                        {isLocked ? <Unlock size={14} /> : <Lock size={14} />}
                      </button>
                    )}
                    {canManageRoles && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDelete(member.id)
                        }}
                        title={bn ? 'অ্যাক্সেস সরান' : 'Remove access'}
                        className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--red)] cursor-pointer bg-transparent border-none"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {showPassword[member.id] && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-2.5 px-3 py-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-[0.625rem] text-[var(--text-muted)] flex items-center gap-2">
                        <span>{bn ? 'লগইন পাসওয়ার্ড' : 'Login Password'}</span>
                        <span className={`px-1.5 py-0.2 rounded text-[0.5625rem] font-medium ${
                          isChangedByEmp
                            ? 'bg-emerald-500/10 text-emerald-600'
                            : 'bg-amber-500/10 text-amber-600'
                        }`}>
                          {isChangedByEmp
                            ? bn ? 'কর্মচারী পরিবর্তিত' : 'Changed by employee'
                            : bn ? 'অ্যাডমিন ডিফল্ট' : 'Admin default'}
                        </span>
                      </div>
                      {isEditingThisPw ? (
                        <div className="flex items-center gap-1.5 mt-1">
                          <input
                            type="text"
                            value={customPwValue}
                            onChange={(e) => setCustomPwValue(e.target.value)}
                            placeholder={bn ? 'নতুন পাসওয়ার্ড' : 'New password'}
                            className="h-7 px-2 rounded border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.75rem] font-mono text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveCustomPassword(member.id, member.staffId)}
                            className="h-7 px-2.5 rounded bg-[var(--brand)] text-white text-[0.6875rem] font-semibold border-none cursor-pointer"
                          >
                            {bn ? 'সংরক্ষণ' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setEditingPwFor(null); setCustomPwValue('') }}
                            className="h-7 px-2 rounded bg-[var(--bg-secondary)] text-[var(--text-muted)] text-[0.6875rem] border border-[var(--border)] cursor-pointer"
                          >
                            {bn ? 'বাতিল' : 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <code className="text-[0.8125rem] font-mono text-[var(--text-primary)]">
                          {isChangedByEmp ? '••••••••' : displayPassword}
                        </code>
                      )}
                    </div>
                    {canManageRoles && !isEditingThisPw && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => { setEditingPwFor(member.id); setCustomPwValue(isChangedByEmp ? '' : displayPassword) }}
                          className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.6875rem] font-medium text-[var(--text-primary)] hover:border-[var(--brand)] cursor-pointer"
                        >
                          {bn ? 'পাসওয়ার্ড সেট' : 'Set Password'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetToDefault(member.id, member.staffId)}
                          className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.6875rem] font-medium text-[var(--text-secondary)] hover:text-[var(--brand)] cursor-pointer flex items-center gap-1"
                        >
                          <RotateCcw size={11} />
                          {bn ? 'ডিফল্ট রিসেট' : 'Reset Default'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Unassigned Teachers & Staff directory so existing institution staff/teachers appear immediately */}
        {canManageRoles && availableTeachers.length > 0 && (
          <div className="p-3.5 rounded-xl border border-amber-500/25 bg-amber-500/5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-[0.8125rem] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Users size={14} className="text-[var(--amber)]" />
                <span>
                  {bn
                    ? `অনির্ধারিত শিক্ষক ও স্টাফ (${availableTeachers.length})`
                    : `Unassigned Teachers & Staff (${availableTeachers.length})`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleAssignAllUnassigned}
                className="h-7 px-2.5 rounded-lg bg-[var(--brand)] text-white text-[0.6875rem] font-semibold border-none cursor-pointer hover:opacity-90"
              >
                {bn ? `সবাইকে অ্যাক্সেস দিন (${availableTeachers.length})` : `Add All to Roles (${availableTeachers.length})`}
              </button>
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {availableTeachers.map((t) => {
                const isStaff = isStaffCategory(t)
                const roleChoice = quickRoleMap[t.id] || resolveDefaultRoleIdForEmployee(t, roles)
                return (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[0.75rem] font-medium text-[var(--text-primary)] truncate">
                          {bn ? t.nameBn || t.nameEn : t.nameEn || t.nameBn}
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
                        {t.id}{t.designation ? ` · ${t.designation}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        value={roleChoice}
                        onChange={(e) => setQuickRoleMap((prev) => ({ ...prev, [t.id]: e.target.value }))}
                        aria-label={`Quick role for ${t.id}`}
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
                        onClick={() => handleQuickAssignEmployee(t.id)}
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

        {/* Add Staff */}
        {showAdd ? (
          <div className="p-4 rounded-xl border border-[var(--brand)]/30 bg-[var(--brand-light)]/25 space-y-3">
            <div>
              <label className="text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5 block">
                {bn ? 'শিক্ষক / কর্মচারী নির্বাচন' : 'Select Teacher / Employee'}
              </label>
              <select
                value={newTeacherId}
                onChange={(e) => setNewTeacherId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.8125rem] text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
              >
                <option value="">{bn ? 'নির্বাচন করুন...' : 'Select employee...'}</option>
                {availableTeachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {bn ? t.nameBn || t.nameEn : t.nameEn} — ID: {t.id} ({t.designation || 'Teacher'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5 block">
                {bn ? 'ভূমিকা (Role)' : 'Role'}
              </label>
              <select
                value={newRoleId}
                onChange={(e) => setNewRoleId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.8125rem] text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
              >
                <option value="">{bn ? 'ভূমিকা নির্বাচন করুন...' : 'Select role...'}</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>{bn ? r.nameBn || r.name : r.name}</option>
                ))}
              </select>
            </div>
            <div className="p-2.5 rounded-lg bg-blue-500/5 border border-blue-500/15 text-[0.6875rem] text-blue-600 dark:text-blue-400">
              {bn
                ? `ইউজারনেম হবে কর্মচারীর নিজস্ব আইডি এবং প্রাথমিক পাসওয়ার্ড: ${defaultEmployeePassword || '123456'}`
                : `Username will be the Employee ID, and initial password: ${defaultEmployeePassword || '123456'}`}
            </div>
            {canManageRoles && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setShowAdd(false); setNewTeacherId(''); setNewRoleId('') }}
                  className="flex-1 h-9 rounded-lg bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-medium border border-[var(--border)] cursor-pointer hover:bg-[var(--bg-tertiary)] transition-colors"
                >
                  {bn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleAdd}
                  disabled={!newTeacherId || !newRoleId}
                  className="flex-1 h-9 rounded-lg bg-[var(--brand)] text-white text-[0.8125rem] font-medium border-none cursor-pointer disabled:opacity-50 hover:opacity-90 transition-opacity"
                >
                  {bn ? 'যোগ করুন ও অনুমতি দিন' : 'Grant Access'}
                </button>
              </div>
            )}
          </div>
        ) : canManageRoles ? (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="w-full h-10 rounded-xl border border-dashed border-[var(--border)] text-[var(--text-muted)] text-[0.8125rem] font-medium cursor-pointer hover:border-[var(--brand)] hover:text-[var(--brand)] transition-colors flex items-center justify-center gap-2 bg-transparent"
          >
            <Plus size={16} />
            {bn ? 'কর্মচারীকে অ্যাক্সেস ও অনুমতি দিন' : 'Add Employee & Grant Permissions'}
          </button>
        ) : null}

        {/* Interactive Permission Editor */}
        {selectedMember ? (
          <StaffPermissionMatrix
            bn={bn}
            member={selectedMember}
            role={selectedRole}
            roles={roles}
            canManageRoles={canManageRoles}
          />
        ) : staffPermissions.length > 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-[var(--border)] text-center text-[0.75rem] text-[var(--text-muted)] flex items-center justify-center gap-2">
            <Shield size={15} className="text-[var(--brand)] opacity-70" />
            <span>
              {bn
                ? 'অনুমতি দেখতে বা পরিবর্তন করতে উপরের তালিকা থেকে একজন কর্মচারী নির্বাচন করুন।'
                : 'Select an employee above to view or customize their module & action permissions.'}
            </span>
          </div>
        ) : null}
      </div>
    </SettingsPanel>
  )
}
