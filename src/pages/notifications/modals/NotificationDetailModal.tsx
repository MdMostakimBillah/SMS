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
    bg: 'color-mix(in srgb, var(--brand) 10%, transparent)',
  },
  success: {
    label: 'Success',
    labelBn: 'সফল',
    icon: CheckCircle2,
    color: 'var(--green)',
    bg: 'color-mix(in srgb, var(--green) 10%, transparent)',
  },
  warning: {
    label: 'Warning',
    labelBn: 'সতর্কতা',
    icon: AlertTriangle,
    color: 'var(--orange)',
    bg: 'color-mix(in srgb, var(--orange) 10%, transparent)',
  },
  error: {
    label: 'Alert',
    labelBn: 'জরুরি',
    icon: XCircle,
    color: 'var(--red)',
    bg: 'color-mix(in srgb, var(--red) 10%, transparent)',
  },
}

const CATEGORY_CONFIG: Record<
  NotificationCategory,
  { label: string; labelBn: string; icon: typeof Sparkles }
> = {
  system: {
    label: 'Software & Updates',
    labelBn: 'সফটওয়্যার ও সিস্টেম আপডেট',
    icon: Sparkles,
  },
  billing: {
    label: 'Monthly Payment & Billing',
    labelBn: 'মাসিক পেমেন্ট ও বিলিং',
    icon: CreditCard,
  },
  academic: {
    label: 'Academic & Operations',
    labelBn: 'একাডেমিক ও কার্যক্রম',
    icon: GraduationCap,
  },
  general: {
    label: 'General Announcement',
    labelBn: 'সাধারণ ঘোষণা',
    icon: Megaphone,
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
 * Wide, minimal pop-up window for reading notification content and taking action.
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
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 sm:p-6 modal-backdrop-animate"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-[var(--surface)] rounded-2xl w-[54rem] max-w-[94vw] max-h-[88vh] flex flex-col shadow-2xl border border-[var(--border)] overflow-hidden modal-card-animate"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Header */}
        <div className="px-7 py-5 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
              style={{ background: typeConf.bg, color: typeConf.color }}
            >
              <typeConf.icon size={18} />
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap text-[0.75rem] text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--text-primary)]">
                  {bn ? catConf.labelBn : catConf.label}
                </span>
                <span>·</span>
                <span>{bn ? typeConf.labelBn : typeConf.label}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  {notification.targetType === 'specific' && <Building2 size={11} />}
                  {scopeLabel}
                </span>
              </div>

              <h2 className="text-[1.125rem] font-semibold tracking-[-0.015em] text-[var(--text-primary)] leading-snug m-0">
                {displayTitle}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={bn ? 'বন্ধ করুন' : 'Close'}
            title={bn ? 'বন্ধ করুন' : 'Close'}
            className="w-8 h-8 rounded-lg bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] flex items-center justify-center cursor-pointer transition-colors shrink-0 border-none"
          >
            <X size={16} />
          </button>
        </div>

        {/* Clean Reading Body */}
        <div className="flex-1 overflow-y-auto px-7 py-6 space-y-5">
          {/* Sender & Timestamp Line */}
          <div className="pb-3.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-[0.75rem] text-[var(--text-secondary)]">
            <div className="flex items-center gap-2">
              <span>{bn ? 'প্রেরক:' : 'From'}</span>
              <span className="font-medium text-[var(--text-primary)]">{senderDisplayName}</span>
              {notification.senderRole && (
                <span className="px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[0.6875rem] text-[var(--text-secondary)]">
                  {notification.senderRole}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 tabular-nums">
              <Clock size={12} />
              <span>
                {new Date(notification.createdAt).toLocaleString(bn ? 'bn-BD' : 'en-GB', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
            </div>
          </div>

          {/* Targeted Institutions (inline chips) */}
          {notification.targetType === 'specific' &&
            notification.targetInstitutionNames &&
            notification.targetInstitutionNames.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[0.75rem]">
                <span className="text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                  <Building2 size={13} />
                  {bn ? 'টার্গেট প্রতিষ্ঠান:' : 'Recipients:'}
                </span>
                {notification.targetInstitutionNames.map((name, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-primary)] text-[0.75rem]"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}

          {/* Optional Bilingual Secondary Title */}
          {notification.titleBn &&
            notification.title &&
            notification.titleBn !== notification.title && (
              <div className="text-[0.8125rem] text-[var(--text-secondary)]">
                {bn ? notification.title : notification.titleBn}
              </div>
            )}

          {/* Main Message */}
          <div className="text-[0.9375rem] text-[var(--text-primary)] leading-[1.7] whitespace-pre-wrap select-text">
            {displayMessage}
          </div>

          {/* Minimal Attached Action Strip */}
          {notification.link && (
            <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between gap-4 flex-wrap">
              <div className="min-w-0 flex items-center gap-2 text-[0.8125rem]">
                <span className="text-[var(--text-secondary)] shrink-0">
                  {bn ? 'সংযুক্ত পেজ:' : 'Link:'}
                </span>
                <span className="font-mono text-[var(--text-primary)] truncate max-w-md sm:max-w-lg">
                  {notification.link}
                </span>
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
        <div className="px-7 py-3.5 border-t border-[var(--border)] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleRead(notification.id)}
              className="h-8 px-3 rounded-lg border border-[var(--border)] bg-transparent hover:bg-[var(--surface-2)] text-[0.75rem] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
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
                className="h-8 px-3 rounded-lg border border-[var(--border)] bg-transparent hover:bg-[var(--surface-2)] text-[0.75rem] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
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
                className="h-8 px-3 rounded-lg border border-red-500/25 bg-transparent hover:bg-red-500/10 text-red-500 inline-flex items-center gap-1.5 transition-colors cursor-pointer text-[0.75rem] font-medium"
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
