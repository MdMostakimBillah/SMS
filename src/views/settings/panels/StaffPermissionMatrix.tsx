import React, { useState } from 'react'
import { Check, ChevronDown, ChevronRight, RotateCcw, Shield } from 'lucide-react'
import { usePermissionStore, type RolePerm, type StaffPerm, type DataScope } from '@/store/permissionStore'
import { PERMISSION_TREE, DATA_SCOPE_OPTIONS, getPermissionNode, type PermissionAction, type PermissionNode } from '@/lib/permissionConfig'
import { ClassTeacherAssignmentBadge } from '../components/ClassTeacherAssignmentBadge'

interface Props {
  bn: boolean
  member: StaffPerm
  role: RolePerm | null | undefined
  roles: RolePerm[]
  canManageRoles: boolean
}

const ACTION_LABELS: Record<PermissionAction, { en: string; bn: string }> = {
  view: { en: 'View', bn: 'দেখা' },
  create: { en: 'Create', bn: 'তৈরি' },
  edit: { en: 'Edit', bn: 'সম্পাদনা' },
  delete: { en: 'Delete', bn: 'মুছা' },
  approve: { en: 'Approve', bn: 'অনুমোদন' },
  reject: { en: 'Reject', bn: 'প্রত্যাখ্যান' },
  print: { en: 'Print', bn: 'প্রিন্ট' },
  export: { en: 'Export', bn: 'এক্সপোর্ট' },
  import: { en: 'Import', bn: 'ইমপোর্ট' },
  download: { en: 'Download', bn: 'ডাউনলোড' },
  publish: { en: 'Publish', bn: 'প্রকাশ' },
  manage: { en: 'Manage', bn: 'পরিচালনা' },
  configure: { en: 'Configure', bn: 'সেটআপ' },
}

const CORE_COLS: PermissionAction[] = ['view', 'create', 'edit', 'delete']

function collectLeafKeys(fullKey: string): string[] {
  const node = getPermissionNode(fullKey)
  if (!node || !node.children || node.children.length === 0) return [fullKey]
  return node.children.flatMap((c) => collectLeafKeys(`${fullKey}.${c.key}`))
}

export const StaffPermissionMatrix = React.memo(function StaffPermissionMatrix({
  bn,
  member,
  role,
  roles,
  canManageRoles,
}: Props) {
  const { setStaffRole, setStaffDataScope, toggleOverrideAction, setOverrideAll, clearOverrides, getEffectivePerm } = usePermissionStore()
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const effectiveDataScope: DataScope = member.dataScope || role?.dataScope || 'all'

  const toggleExpand = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const isAllEnabled = (fullKey: string): boolean => {
    const leaves = collectLeafKeys(fullKey)
    return leaves.length > 0 && leaves.every((lk) => {
      const node = getPermissionNode(lk)
      if (!node) return false
      const eff = getEffectivePerm(member.id, lk)
      return node.actions.every((a) => eff[a])
    })
  }

  const isCoreChecked = (fullKey: string, action: PermissionAction): { all: boolean; some: boolean; supported: boolean } => {
    const leaves = collectLeafKeys(fullKey)
    const supporting = leaves.filter((lk) => getPermissionNode(lk)?.actions.includes(action))
    if (supporting.length === 0) return { all: false, some: false, supported: false }
    const checkedCount = supporting.filter((lk) => getEffectivePerm(member.id, lk)[action]).length
    return {
      all: checkedCount === supporting.length,
      some: checkedCount > 0 && checkedCount < supporting.length,
      supported: true,
    }
  }

  const toggleGroupAction = (fullKey: string, action: PermissionAction, nextVal: boolean) => {
    if (!canManageRoles) return
    const leaves = collectLeafKeys(fullKey)
    for (const lk of leaves) {
      const node = getPermissionNode(lk)
      if (node?.actions.includes(action)) {
        toggleOverrideAction(member.id, lk, action, nextVal)
      }
    }
    const parentNode = getPermissionNode(fullKey)
    if (parentNode?.actions.includes(action)) {
      toggleOverrideAction(member.id, fullKey, action, nextVal)
    }
  }

  const renderNode = (node: PermissionNode, parentKey = '', depth = 0): React.ReactNode => {
    const fullKey = parentKey ? `${parentKey}.${node.key}` : node.key
    const hasChildren = Boolean(node.children && node.children.length > 0)
    const isExpanded = expanded.has(fullKey)
    const eff = getEffectivePerm(member.id, fullKey)
    const allChecked = isAllEnabled(fullKey)
    const extraActions = node.actions.filter((a) => !CORE_COLS.includes(a))

    return (
      <div key={fullKey}>
        <div
          className="grid grid-cols-[1fr_42px_42px_42px_42px_44px] gap-1 px-3 py-2 items-center hover:bg-[var(--bg-secondary)]/70 transition-colors"
          style={{ paddingLeft: `${0.75 + depth * 1}rem` }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggleExpand(fullKey)}
                aria-label={isExpanded ? 'Collapse' : 'Expand'}
                className="p-0.5 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] bg-transparent border-none cursor-pointer shrink-0"
              >
                {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>
            ) : (
              <span className="w-5 shrink-0" />
            )}
            <span className={`truncate ${depth === 0 ? 'text-[0.75rem] font-semibold text-[var(--text-primary)]' : 'text-[0.6875rem] text-[var(--text-secondary)]'}`}>
              {bn ? node.labelBn : node.label}
            </span>
          </div>

          {CORE_COLS.map((action) => {
            const state = hasChildren
              ? isCoreChecked(fullKey, action)
              : { all: eff[action], some: false, supported: node.actions.includes(action) }

            if (!state.supported) {
              return <div key={action} className="text-center text-[0.625rem] text-[var(--text-muted)] opacity-30">—</div>
            }

            return (
              <div key={action} className="flex justify-center">
                <button
                  type="button"
                  disabled={!canManageRoles}
                  aria-label={`${node.label} ${action}`}
                  onClick={() => (hasChildren ? toggleGroupAction(fullKey, action, !state.all) : toggleOverrideAction(member.id, fullKey, action, !state.all))}
                  className={`w-6 h-6 rounded-md flex items-center justify-center border transition-colors ${
                    canManageRoles ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                  } ${
                    state.all
                      ? 'bg-[var(--brand)] border-[var(--brand)] text-white'
                      : state.some
                        ? 'bg-[var(--brand)]/20 border-[var(--brand)]/40 text-[var(--brand)]'
                        : 'bg-[var(--bg-primary)] border-[var(--border)] text-transparent hover:border-[var(--brand)]/50'
                  }`}
                >
                  {state.all ? <Check size={12} /> : state.some ? <span className="w-2 h-0.5 bg-[var(--brand)] rounded" /> : null}
                </button>
              </div>
            )
          })}

          <div className="flex justify-center">
            <button
              type="button"
              disabled={!canManageRoles}
              onClick={() => setOverrideAll(member.id, fullKey, !allChecked)}
              className={`px-1.5 py-0.5 rounded text-[0.5625rem] font-semibold border transition-colors ${
                canManageRoles ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
              } ${
                allChecked
                  ? 'bg-[var(--green)]/15 border-[var(--green)]/30 text-[var(--green)]'
                  : 'bg-[var(--bg-primary)] border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--brand)]'
              }`}
            >
              {bn ? 'সব' : 'All'}
            </button>
          </div>
        </div>

        {!hasChildren && extraActions.length > 0 && (
          <div
            className="flex flex-wrap gap-1.5 pb-2 pr-3"
            style={{ paddingLeft: `${2.25 + depth * 1}rem` }}
          >
            {extraActions.map((act) => {
              const active = eff[act]
              return (
                <button
                  key={act}
                  type="button"
                  disabled={!canManageRoles}
                  onClick={() => toggleOverrideAction(member.id, fullKey, act, !active)}
                  className={`px-2 py-0.5 rounded-full text-[0.625rem] font-medium border transition-colors ${
                    canManageRoles ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                  } ${
                    active
                      ? 'bg-[var(--brand)]/15 border-[var(--brand)]/40 text-[var(--brand)]'
                      : 'bg-[var(--bg-primary)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {bn ? ACTION_LABELS[act].bn : ACTION_LABELS[act].en}
                </button>
              )
            })}
          </div>
        )}

        {hasChildren && isExpanded && node.children!.map((child) => renderNode(child, fullKey, depth + 1))}
      </div>
    )
  }

  return (
    <div className="border-t border-[var(--border)]/50 pt-4 space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Shield size={16} className="text-[var(--brand)]" />
          <span className="text-[0.875rem] font-semibold text-[var(--text-primary)]">
            {bn ? `${member.staffNameBn || member.staffName} — অনুমতি নিয়ন্ত্রণ` : `${member.staffName} — Permissions`}
          </span>
        </div>
        {member.overrides.length > 0 && canManageRoles && (
          <button
            type="button"
            onClick={() => clearOverrides(member.id)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.6875rem] text-[var(--text-secondary)] hover:text-[var(--brand)] cursor-pointer"
          >
            <RotateCcw size={11} />
            {bn ? 'রোল ডিফল্টে ফিরুন' : 'Reset to Role'}
          </button>
        )}
      </div>

      {/* Role & Data Scope Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-[0.6875rem] font-medium text-[var(--text-muted)] mb-1 block">
            {bn ? 'ভূমিকা (Role)' : 'Assigned Role'}
          </label>
          <select
            value={member.roleId}
            disabled={!canManageRoles}
            onChange={(e) => setStaffRole(member.id, e.target.value)}
            className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-[0.8125rem] text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
          >
            <option value="">{bn ? 'ভূমিকা নির্বাচন করুন...' : 'Select a role...'}</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {bn ? r.nameBn || r.name : r.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-[0.6875rem] font-medium text-[var(--text-muted)] mb-1 block">
            {bn ? 'ডেটা অ্যাক্সেস স্কোপ' : 'Data Access Scope'}
          </label>
          <select
            value={member.dataScope || ''}
            disabled={!canManageRoles}
            onChange={(e) => setStaffDataScope(member.id, (e.target.value || undefined) as DataScope | undefined)}
            aria-label={bn ? 'ডেটা অ্যাক্সেস স্কোপ' : 'Data Access Scope'}
            className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-[0.8125rem] text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
          >
            <option value="">
              {bn
                ? `ভূমিকা অনুযায়ী (${DATA_SCOPE_OPTIONS.find((o) => o.value === (role?.dataScope || 'all'))?.labelBn || 'সকল তথ্য'})`
                : `Inherit from role (${DATA_SCOPE_OPTIONS.find((o) => o.value === (role?.dataScope || 'all'))?.label || 'All Data'})`}
            </option>
            {DATA_SCOPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {bn ? opt.labelBn : opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {(effectiveDataScope === 'own_class' || member.roleId === 'role-class_teacher') && (
        <div className="p-3 rounded-xl border border-[var(--brand)]/20 bg-[var(--brand-light)]/20">
          <div className="text-[0.75rem] font-semibold text-[var(--text-primary)] mb-1">
            {bn ? 'শ্রেণি শিক্ষক নির্ধারণ (শুধু এই শ্রেণির শিক্ষার্থী ও ফি স্ট্যাটাস দেখবে)' : 'Class Teacher Assignment (Limits access to assigned class students & fee status)'}
          </div>
          <ClassTeacherAssignmentBadge
            teacherId={member.staffId}
            bn={bn}
            canEdit={canManageRoles}
          />
        </div>
      )}

      {role && (
        <p className="text-[0.6875rem] text-[var(--text-muted)]">
          {bn
            ? 'নিচের চেকবক্সে ক্লিক করে এই কর্মচারীর জন্য আলাদাভাবে পরিদর্শন ও অ্যাকশন অনুমতি দিন বা পরিবর্তন করুন।'
            : 'Toggle checkboxes below to grant or customize module visit & action permissions for this employee.'}
        </p>
      )}

      {/* Interactive Permission Matrix */}
      <div className="rounded-xl border border-[var(--border)] overflow-hidden bg-[var(--bg-primary)]">
        <div className="grid grid-cols-[1fr_42px_42px_42px_42px_44px] gap-1 px-3 py-2 bg-[var(--bg-tertiary)] text-[0.625rem] font-semibold text-[var(--text-muted)] uppercase">
          <div>{bn ? 'মডিউল / পৃষ্ঠা' : 'Module / Page'}</div>
          <div className="text-center">{bn ? 'দেখা' : 'View'}</div>
          <div className="text-center">{bn ? 'তৈরি' : 'Add'}</div>
          <div className="text-center">{bn ? 'এডিট' : 'Edit'}</div>
          <div className="text-center">{bn ? 'মুছা' : 'Del'}</div>
          <div className="text-center">{bn ? 'সব' : 'All'}</div>
        </div>
        <div className="divide-y divide-[var(--border)] max-h-[45vh] overflow-y-auto">
          {PERMISSION_TREE.map((node) => renderNode(node))}
        </div>
      </div>
    </div>
  )
})
