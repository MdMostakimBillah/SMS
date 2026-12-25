import React from 'react'
import {
  Briefcase,
  Building2,
  Clock,
  Calendar,
  Mail,
  Phone,
  Shield,
  KeyRound,
  Settings,
  GraduationCap,
  Droplets,
  AlertCircle,
  BookOpen,
  IdCard,
} from 'lucide-react'
import { StaffAvatar } from '@/components/shared/StaffAvatar'
import { useWindowSize } from '@/hooks/useWindowSize'
import type { Teacher, Department, Subject } from '@/pages/teachers/types'
import type { UserAccount } from '@/store/userAccountStore'
import type { RolePerm } from '@/store/permissionStore'
import type { User } from '@/contexts/AuthContext'

interface Props {
  isBn: boolean
  user: User
  teacher?: Teacher
  department?: Department
  subjects: Subject[]
  account?: UserAccount
  role: RolePerm | null
  permittedModuleCount: number
  onChangePassword: () => void
  onOpenSettings: () => void
}

export const EmployeeProfileCard = React.memo(function EmployeeProfileCard({
  isBn,
  user,
  teacher,
  department,
  subjects,
  account,
  role,
  permittedModuleCount,
  onChangePassword,
  onOpenSettings,
}: Props) {
  const { isDesktop } = useWindowSize()
  const displayName = teacher
    ? isBn
      ? teacher.nameBn || teacher.nameEn
      : teacher.nameEn
    : user.name || (isBn ? 'কর্মচারী' : 'Employee')

  const positionName = teacher?.designation || (role ? (isBn ? role.nameBn || role.name : role.name) : user.role)
  const deptName = department ? (isBn ? department.nameBn || department.name : department.name) : account?.department || ''
  const employeeId = teacher?.id || account?.staffId || account?.username || user.staffId || user.id
  const status = teacher?.status || 'active'
  const email = teacher?.email || account?.email || user.email
  const phone = teacher?.phone || account?.phone || ''

  const teacherSubjects = teacher?.subjectIds?.length
    ? subjects.filter((s) => teacher.subjectIds.includes(s.id))
    : []

  const isDefaultPassword = account ? !account.passwordChangedByUser : false

  const statusMeta =
    status === 'on-leave'
      ? {
          dot: 'bg-amber-500',
          badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
          label: isBn ? 'ছুটিতে' : 'On Leave',
        }
      : status === 'inactive'
        ? {
            dot: 'bg-red-500',
            badge: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20',
            label: isBn ? 'নিষ্ক্রিয়' : 'Inactive',
          }
        : {
            dot: 'bg-emerald-500',
            badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
            label: isBn ? 'সক্রিয়' : 'Active',
          }

  return (
    <aside
      aria-label={isBn ? 'কর্মচারী প্রোফাইল কার্ড' : 'Employee Profile Card'}
      className="bg-[var(--surface)] border border-[var(--border)] rounded-[0.75rem] p-3.5 sm:p-4 shadow-[var(--shadow-xs)] flex flex-col justify-between gap-3.5"
      style={
        isDesktop
          ? {
              position: 'sticky',
              top: 0,
              height: 'calc(100vh - 6.375rem)',
              overflowY: 'auto',
            }
          : undefined
      }
    >
      <div className="space-y-3.5">
      {/* Top Banner + Avatar */}
      <div className="flex flex-col items-center text-center pb-3.5 border-b border-[var(--border)]">
        <div className="relative mb-2.5">
          {teacher?.photo ? (
            <img
              src={teacher.photo}
              alt={displayName}
              className="w-16 h-16 rounded-[0.625rem] object-cover border border-[var(--border)] bg-[var(--bg-secondary)]"
            />
          ) : (
            <StaffAvatar
              name={teacher?.nameEn || displayName}
              id={employeeId}
              gender={teacher?.gender}
              sizeCls="w-16 h-16"
              roundedCls="rounded-[0.625rem]"
              className="border border-[var(--border)]"
            />
          )}
          <span
            className={`absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-[var(--surface)] ${statusMeta.dot}`}
          />
        </div>

        <h2 className="text-[0.9375rem] font-semibold text-[var(--text-primary)] leading-snug">
          {displayName}
        </h2>

        {/* Position & Status */}
        <div className="mt-1.5 flex items-center justify-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[0.375rem] bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--brand)] text-[0.6875rem] font-semibold">
            <Briefcase size={11} />
            <span>{positionName}</span>
          </span>
          <span className={`inline-flex items-center px-2 py-0.5 rounded-[0.375rem] border text-[0.6875rem] font-medium ${statusMeta.badge}`}>
            {statusMeta.label}
          </span>
        </div>

        {/* Username / Employee ID pill */}
        <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[0.375rem] bg-[var(--bg-secondary)] border border-[var(--border)] text-[0.6875rem]">
          <IdCard size={12} className="text-[var(--brand)]" />
          <span className="text-[var(--text-muted)]">{isBn ? 'আইডি / ইউজারনেম:' : 'ID / Username:'}</span>
          <code className="font-mono font-semibold text-[var(--text-primary)]">{employeeId}</code>
        </div>
      </div>

      {/* Default password reminder */}
      {isDefaultPassword && (
        <div className="p-2.5 rounded-[0.625rem] bg-amber-500/8 border border-amber-500/25 flex items-start gap-2">
          <AlertCircle size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="text-[0.75rem] font-semibold text-amber-800 dark:text-amber-300">
              {isBn ? 'ডিফল্ট পাসওয়ার্ড সক্রিয়' : 'Default Password Active'}
            </div>
            <p className="text-[0.6875rem] text-amber-700/90 dark:text-amber-300/80 mt-0.5 leading-relaxed">
              {isBn
                ? 'নিরাপত্তার জন্য অ্যাডমিনের দেওয়া ডিফল্ট পাসওয়ার্ড পরিবর্তন করুন।'
                : 'Please change the admin-set default password to your own personal password.'}
            </p>
            <button
              type="button"
              onClick={onChangePassword}
              className="mt-1.5 text-[0.6875rem] font-semibold text-amber-800 dark:text-amber-200 underline bg-transparent border-none p-0 cursor-pointer"
            >
              {isBn ? 'এখনই পাসওয়ার্ড পরিবর্তন করুন →' : 'Change Password Now →'}
            </button>
          </div>
        </div>
      )}

      {/* Detailed Metadata Rows */}
      <div className="space-y-2.5 text-[0.75rem]">
        {deptName && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)] flex items-center gap-1.5">
              <Building2 size={13} />
              {isBn ? 'বিভাগ' : 'Department'}
            </span>
            <span className="font-medium text-[var(--text-primary)] text-right">{deptName}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--text-muted)] flex items-center gap-1.5">
            <Shield size={13} />
            {isBn ? 'অ্যাক্সেস রোল' : 'Access Role'}
          </span>
          <span className="font-medium text-[var(--text-primary)] text-right">
            {role
              ? `${isBn ? role.nameBn || role.name : role.name} (${permittedModuleCount})`
              : isBn ? 'কর্মচারী পোর্টাল' : 'Employee Portal'}
          </span>
        </div>

        {(teacher?.inTime || teacher?.outTime) && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)] flex items-center gap-1.5">
              <Clock size={13} />
              {isBn ? 'ডিউটি সময়' : 'Duty Shift'}
            </span>
            <span className="font-medium text-[var(--text-primary)]">
              {teacher.inTime || '08:00'} – {teacher.outTime || '14:00'}
            </span>
          </div>
        )}

        {teacher?.joiningDate && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)] flex items-center gap-1.5">
              <Calendar size={13} />
              {isBn ? 'যোগদান' : 'Joined'}
            </span>
            <span className="font-medium text-[var(--text-primary)]">{teacher.joiningDate}</span>
          </div>
        )}

        {teacher?.qualification && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)] flex items-center gap-1.5">
              <GraduationCap size={13} />
              {isBn ? 'যোগ্যতা' : 'Qualification'}
            </span>
            <span className="font-medium text-[var(--text-primary)] text-right truncate max-w-[11rem]">
              {teacher.qualification}
            </span>
          </div>
        )}

        {teacher?.bloodGroup && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)] flex items-center gap-1.5">
              <Droplets size={13} />
              {isBn ? 'রক্তের গ্রুপ' : 'Blood Group'}
            </span>
            <span className="font-semibold text-red-500">{teacher.bloodGroup}</span>
          </div>
        )}

        {phone && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)] flex items-center gap-1.5">
              <Phone size={13} />
              {isBn ? 'ফোন' : 'Phone'}
            </span>
            <span className="font-medium text-[var(--text-primary)]">{phone}</span>
          </div>
        )}

        {email && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)] flex items-center gap-1.5">
              <Mail size={13} />
              {isBn ? 'ইমেইল' : 'Email'}
            </span>
            <span className="font-medium text-[var(--text-primary)] truncate max-w-[11.5rem]">{email}</span>
          </div>
        )}
      </div>

      {/* Subjects */}
      {teacherSubjects.length > 0 && (
        <div className="pt-3 border-t border-[var(--border)]">
          <div className="text-[0.6875rem] font-semibold text-[var(--text-muted)] mb-2 flex items-center gap-1.5">
            <BookOpen size={12} />
            <span>{isBn ? 'নির্ধারিত বিষয়সমূহ' : 'Assigned Subjects'}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {teacherSubjects.map((sub) => (
              <span
                key={sub.id}
                className="px-2 py-0.5 rounded-[0.375rem] text-[0.6875rem] font-medium bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)]"
              >
                {isBn ? sub.nameBn || sub.name : sub.name}
              </span>
            ))}
          </div>
        </div>
      )}

      </div>

      {/* Action Buttons anchored at bottom of full-height panel */}
      <div className="pt-3 border-t border-[var(--border)] flex flex-col gap-2 shrink-0">
        <button
          type="button"
          onClick={onChangePassword}
          className="w-full h-8 rounded-[0.5rem] bg-[var(--brand)] text-white text-[0.75rem] font-semibold border-none cursor-pointer hover:opacity-90 transition-opacity flex items-center justify-center gap-1.5"
        >
          <KeyRound size={13} />
          <span>{isBn ? 'আমার পাসওয়ার্ড পরিবর্তন' : 'Change My Password'}</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full h-8 rounded-[0.5rem] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.75rem] font-medium border border-[var(--border)] cursor-pointer hover:border-[var(--brand)]/40 transition-colors flex items-center justify-center gap-1.5"
        >
          <Settings size={13} />
          <span>{isBn ? 'অ্যাকাউন্ট সেটিংস' : 'Account Settings'}</span>
        </button>
      </div>
    </aside>
  )
})
