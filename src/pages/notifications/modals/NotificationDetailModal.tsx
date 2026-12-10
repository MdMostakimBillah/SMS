import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  X,
  Clock,
  Sparkles,
  CreditCard,
  GraduationCap,
  Megaphone,
  Eye,
  EyeOff,
  Trash2,
  Edit3,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Info,
  XCircle,
  Building2,
} from 'lucide-react'
import type { Notification, NotificationType, NotificationCategory } from '@/store/notificationStore'

const TYPE_CONFIG: Record<
  NotificationType,
  { label: string; labelBn: string; icon: typeof Info; color: string; bg: string }
> = {
  info: {
    label: 'Info',
    labelBn: 'তথ্য',
    icon: Info,
    color: 'var(--brand)',
    bg: 'color-mix(in srgb, var(--brand) 12%, transparent)',
  },
  success: {
    label: 'Success',
    labelBn: 'সফল',
    icon: CheckCircle2,
    color: 'var(--green)',
    bg: 'color-mix(in srgb, var(--green) 12%, transparent)',
  },
  warning: {
    label: 'Warning',
    labelBn: 'সতর্কতা',
    icon: AlertTriangle,
    color: 'var(--orange)',
    bg: 'color-mix(in srgb, var(--orange) 12%, transparent)',
  },
  error: {
    label: 'Alert',
    labelBn: 'জরুরি',
    icon: XCircle,
    color: 'var(--red)',
    bg: 'color-mix(in srgb, var(--red) 12%, transparent)',
  },
}

const CATEGORY_CONFIG: Record<
  NotificationCategory,
  { label: string; labelBn: string; icon: typeof Sparkles; color: string }
> = {
  system: {
    label: 'Software & Updates',
    labelBn: 'সফটওয়্যার ও সিস্টেম আপডেট',
    icon: Sparkles,
    color: 'var(--brand)',
  },
  billing: {
    label: 'Monthly Payment & Billing',
    labelBn: 'মাসিক পেমেন্ট ও বিলিং',
    icon: CreditCard,
    color: '#D12053',
  },
  academic: {
    label: 'Academic & Operations',
    labelBn: 'একাডেমিক ও কার্যক্রম',
    icon: GraduationCap,
    color: 'var(--teal)',
  },
  general: {
    label: 'General Announcement',
    labelBn: 'সাধারণ ঘোষণা',
    icon: Megaphone,
    color: 'var(--purple)',
  },
}

interface Props {
  notification: Notification
  onClose: () => void
  onToggleRead: (id: string) => void
  onDelete?: (id: string) => void
  onEdit?: (item: Notification) => void
  onNavigate?: (link: string) => void
  bn: boolean
}

/**
 * Minimal, quiet pop-up window for reading notification details and acting on links.
 */
export function NotificationDetailModal({
  notification,
  onClose,
  onToggleRead,
  onDelete,
  onEdit,
  onNavigate,
  bn,
}: Props) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const typeConf = TYPE_CONFIG[notification.type] || TYPE_CONFIG.info
  const catConf = CATEGORY_CONFIG[notification.category || 'general'] || CATEGORY_CONFIG.general
  const senderDisplayName =
    notification.sender || (notification.category === 'system' ? 'Super Admin' : 'Admin')
  const displayTitle =
    (bn ? notification.titleBn || notification.title : notification.title || notification.titleBn) ||
    ''
  const displayMessage =
    (bn
      ? notification.messageBn || notification.message
      : notification.message || notification.messageBn) || ''

  const scopeLabel =
    notification.targetType === 'specific'
      ? bn
        ? 'নির্দিষ্ট প্রতিষ্ঠান'
        : 'Targeted'
      : bn
        ? 'সকল প্রতিষ্ঠান'
        : 'All Institutes'

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 modal-backdrop-animate"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-[var(--surface)] rounded-2xl w-[34rem] max-w-[95vw] max-h-[88vh] flex flex-col shadow-2xl border border-[var(--border)] overflow-hidden modal-card-animate"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Header */}
        <div className="px-6 pt-5 pb-4 border-b border-[var(--border)] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
              style={{ background: typeConf.bg, color: typeConf.color }}
            >
              <typeConf.icon size={19} />
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap text-[0.75rem]">
                <span
                  className="inline-flex items-center gap-1 font-medium px-2 py-0.5 rounded-md"
                  style={{
                    background: `color-mix(in srgb, ${catConf.color} 12%, transparent)`,
                    color: catConf.color,
                  }}
                >
                  <catConf.icon size={11} />
                  {bn ? catConf.labelBn : catConf.label}
                </span>

                <span className="text-[var(--text-secondary)]">·</span>

                <span className="font-medium text-[var(--text-secondary)]">
                  {bn ? typeConf.labelBn : typeConf.label}
                </span>

                <span className="text-[var(--text-secondary)]">·</span>

                <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                  {notification.targetType === 'specific' && <Building2 size={11} />}
                  {scopeLabel}
                </span>
              </div>

              <h2 className="text-[1.0625rem] font-semibold tracking-[-0.015em] text-[var(--text-primary)] leading-snug m-0">
                {displayTitle}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={bn ? 'বন্ধ করুন' : 'Close'}
            title={bn ? 'বন্ধ করুন' : 'Close'}
            className="w-8 h-8 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        {/* Clean Editorial Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {/* Quiet inline sender + timestamp metadata */}
          <div className="pb-3.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-[0.75rem]">
            <div className="flex items-center gap-2">
              <span className="text-[var(--text-secondary)]">{bn ? 'প্রেরক:' : 'From'}</span>
              <span className="font-medium text-[var(--text-primary)]">{senderDisplayName}</span>
              {notification.senderRole && (
                <span className="px-2 py-0.5 rounded-md text-[0.6875rem] font-medium bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-secondary)]">
                  {notification.senderRole}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[var(--text-secondary)] text-[0.75rem] tabular-nums">
              <Clock size={12} />
              <span>
                {new Date(notification.createdAt).toLocaleString(bn ? 'bn-BD' : 'en-GB', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
            </div>
          </div>

          {/* Targeted Institutions list (quiet chips when applicable) */}
          {notification.targetType === 'specific' &&
            notification.targetInstitutionNames &&
            notification.targetInstitutionNames.length > 0 && (
              <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] flex items-start gap-2.5">
                <Building2 size={15} className="text-[var(--brand)] shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-[0.75rem] font-medium text-[var(--text-secondary)]">
                    {bn ? 'টার্গেট প্রতিষ্ঠান' : 'Targeted Institutions'}
                  </div>
                  <div className="text-[0.75rem] text-[var(--text-primary)] font-medium mt-1.5 flex flex-wrap gap-1.5">
                    {notification.targetInstitutionNames.map((name, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border)] text-[var(--text-primary)] text-[0.6875rem] font-medium"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

          {/* Optional Bilingual Secondary Title */}
          {notification.titleBn &&
            notification.title &&
            notification.titleBn !== notification.title && (
              <div className="text-[0.75rem] text-[var(--text-secondary)]">
                {bn ? notification.title : notification.titleBn}
              </div>
            )}

          {/* Main Message Body */}
          <div className="text-[0.875rem] text-[var(--text-primary)] leading-[1.65] whitespace-pre-wrap select-text">
            {displayMessage}
          </div>

          {/* Attached Action Link */}
          {notification.link && (
            <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="text-[0.75rem] font-medium text-[var(--text-secondary)] mb-0.5">
                  {bn ? 'সংযুক্ত পেজ' : 'Attached link'}
                </div>
                <div className="text-[0.75rem] font-mono text-[var(--text-primary)] truncate max-w-xs sm:max-w-md">
                  {notification.link}
                </div>
              </div>

              {onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onNavigate(notification.link!)
                  }}
                  className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[0.75rem] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer border-none shrink-0"
                >
                  <ExternalLink size={13} />
                  {bn ? 'পেজে যান' : 'Go to Page'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Minimal Footer */}
        <div className="px-6 py-3.5 border-t border-[var(--border)] bg-[var(--surface-2)]/50 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleRead(notification.id)}
              className="h-8 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] hover:bg-[var(--surface-2)] text-[0.75rem] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {notification.read ? <EyeOff size={13} /> : <Eye size={13} />}
              {notification.read
                ? bn
                  ? 'অপঠিত করুন'
                  : 'Mark Unread'
                : bn
                  ? 'পঠিত করুন'
                  : 'Mark Read'}
            </button>

            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onEdit(notification)
                }}
                className="h-8 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] hover:bg-[var(--surface-2)] text-[0.75rem] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                title={bn ? 'সম্পাদনা' : 'Edit'}
              >
                <Edit3 size={13} />
                {bn ? 'সম্পাদনা' : 'Edit'}
              </button>
            )}

            {onDelete && (
              <button
                type="button"
                onClick={() => {
                  onDelete(notification.id)
                  onClose()
                }}
                className="h-8 px-3 rounded-lg border border-red-500/25 bg-red-500/10 hover:bg-red-500/15 text-red-600 dark:text-red-400 inline-flex items-center gap-1.5 transition-colors cursor-pointer text-[0.75rem] font-medium"
                title={bn ? 'মুছুন' : 'Delete'}
              >
                <Trash2 size={13} />
                {bn ? 'মুছুন' : 'Delete'}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-primary)] text-[0.75rem] font-medium transition-colors cursor-pointer"
          >
            {bn ? 'বন্ধ করুন' : 'Close'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
