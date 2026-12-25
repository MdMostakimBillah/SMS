import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import type { Notification, NotificationCategory } from '@/store/notificationStore'

const CATEGORY_LABELS: Record<NotificationCategory, { label: string; labelBn: string }> = {
  system: { label: 'Software & Updates', labelBn: 'সফটওয়্যার ও সিস্টেম আপডেট' },
  billing: { label: 'Monthly Payment & Billing', labelBn: 'মাসিক পেমেন্ট ও বিলিং' },
  academic: { label: 'Academic & Operations', labelBn: 'একাডেমিক ও কার্যক্রম' },
  general: { label: 'General Announcement', labelBn: 'সাধারণ ঘোষণা' },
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
 * Minimal pop-up window for reading notification details and taking action.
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

  const catConf = CATEGORY_LABELS[notification.category || 'general'] || CATEGORY_LABELS.general
  const displayTitle =
    (bn ? notification.titleBn || notification.title : notification.title || notification.titleBn) || ''
  const secondaryTitle =
    notification.titleBn && notification.title && notification.titleBn !== notification.title
      ? bn
        ? notification.title
        : notification.titleBn
      : ''
  const displayMessage =
    (bn ? notification.messageBn || notification.message : notification.message || notification.messageBn) || ''

  const scopeLabel =
    notification.targetType === 'specific'
      ? bn
        ? 'নির্দিষ্ট প্রতিষ্ঠান'
        : 'Targeted'
      : bn
        ? 'সকল প্রতিষ্ঠান'
        : 'All Institutes'

  const formattedDate = new Date(notification.createdAt).toLocaleString(bn ? 'bn-BD' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 sm:p-6 modal-backdrop-animate"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-[var(--surface)] rounded-[1.25rem] w-[36rem] max-w-[94vw] max-h-[88vh] flex flex-col shadow-2xl border border-[var(--border)] px-8 py-7 modal-card-animate"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Metadata + Close */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="text-[0.8125rem] text-[var(--text-muted)] flex items-center gap-1.5 flex-wrap">
              <span>{bn ? catConf.labelBn : catConf.label}</span>
              <span>·</span>
              <span>{scopeLabel}</span>
              <span>·</span>
              <span className="tabular-nums">{formattedDate}</span>
            </div>

            <h2 className="text-[1.375rem] font-bold tracking-[-0.02em] text-[var(--text-primary)] leading-snug m-0">
              {displayTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={bn ? 'বন্ধ করুন' : 'Close'}
            title={bn ? 'বন্ধ করুন' : 'Close'}
            className="w-8 h-8 -mr-2 -mt-1.5 rounded-lg bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] flex items-center justify-center cursor-pointer transition-colors shrink-0 border-none"
          >
            <X size={16} />
          </button>
        </div>

        {/* Clean Reading Body */}
        <div className="flex-1 overflow-y-auto mt-5 space-y-3.5">
          {secondaryTitle && (
            <div className="text-[0.875rem] text-[var(--text-muted)] leading-relaxed">
              {secondaryTitle}
            </div>
          )}

          <div className="text-[0.9375rem] text-[var(--text-primary)] leading-[1.65] whitespace-pre-wrap select-text">
            {displayMessage}
          </div>

          {notification.targetType === 'specific' &&
            notification.targetInstitutionNames &&
            notification.targetInstitutionNames.length > 0 && (
              <div className="text-[0.75rem] text-[var(--text-muted)]">
                {bn ? 'প্রাপক: ' : 'Recipients: '}
                {notification.targetInstitutionNames.join(', ')}
              </div>
            )}

          {notification.link && onNavigate && (
            <div className="pt-1">
              <button
                type="button"
                title={notification.link}
                onClick={() => {
                  onClose()
                  onNavigate(notification.link!)
                }}
                className="text-[0.875rem] font-medium text-[var(--brand)] hover:underline bg-transparent border-none p-0 cursor-pointer inline-flex items-center gap-1"
              >
                {bn ? 'পেজে যান →' : 'Go to page →'}
              </button>
            </div>
          )}
        </div>

        {/* Minimal Borderless Footer */}
        <div className="mt-7 flex items-center gap-6 flex-wrap">
          <button
            type="button"
            onClick={() => onToggleRead(notification.id)}
            className="bg-transparent border-none p-0 text-[0.8125rem] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            {notification.read
              ? bn
                ? 'অপঠিত করুন'
                : 'Mark unread'
              : bn
                ? 'পঠিত করুন'
                : 'Mark read'}
          </button>

          {onEdit && (
            <button
              type="button"
              onClick={() => {
                onClose()
                onEdit(notification)
              }}
              className="bg-transparent border-none p-0 text-[0.8125rem] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title={bn ? 'সম্পাদনা' : 'Edit'}
            >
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
              className="bg-transparent border-none p-0 text-[0.8125rem] font-medium text-[var(--red)] hover:opacity-80 transition-opacity cursor-pointer"
              title={bn ? 'মুছুন' : 'Delete'}
            >
              {bn ? 'মুছুন' : 'Delete'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
