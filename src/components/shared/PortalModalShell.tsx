import React, { useCallback, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

interface PortalModalShellProps {
  open: boolean
  title: string
  subtitle?: string
  icon?: React.ReactNode
  iconBgClass?: string
  iconStyle?: React.CSSProperties
  accentColor?: string
  titleId: string
  onClose: () => void
  closeLabel: string
  maxWidthClass?: string
  panelClassName?: string
  headerExtra?: React.ReactNode
  children: React.ReactNode
}

/**
 * Accessible portal dialog with Escape-to-close, body scroll locking, and focus trapping.
 */
export const PortalModalShell = React.memo(function PortalModalShell({
  open,
  title,
  subtitle,
  icon,
  iconBgClass = 'bg-[var(--bg-secondary)] text-[var(--text-primary)]',
  iconStyle,
  accentColor,
  titleId,
  onClose,
  closeLabel,
  maxWidthClass = 'max-w-lg',
  panelClassName = '',
  headerExtra,
  children,
}: PortalModalShellProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose])

  useEffect(() => {
    if (!open || !containerRef.current) return
    const preferredField = containerRef.current.querySelector<HTMLElement>(
      'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])'
    )
    const fallbackBtn = containerRef.current.querySelector<HTMLElement>('button:not([disabled])')
    ;(preferredField || fallbackBtn)?.focus()
  }, [open])

  const handleTrap = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return
    const list = e.currentTarget.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
    if (!list.length) return
    const first = list[0]
    const last = list[list.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }, [])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] w-screen h-screen min-h-[100dvh] flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={containerRef}
        onKeyDown={handleTrap}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} rounded-2xl border border-[var(--border)] shadow-2xl my-auto relative z-10 overflow-hidden animate-in zoom-in-95 duration-150 ${panelClassName}`}
        style={{ background: 'var(--bg-primary, #1e1e2d)' }}
      >
        {accentColor && (
          <div className="h-[2px] w-full" style={{ backgroundColor: accentColor }} />
        )}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div className="flex items-center gap-3 min-w-0">
              {icon && (
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-[var(--border)] ${iconBgClass}`}
                  style={iconStyle}
                >
                  {icon}
                </div>
              )}
              <div className="min-w-0">
                <h3
                  id={titleId}
                  className="text-[1rem] font-semibold text-[var(--text-primary)] m-0 leading-snug"
                >
                  {title}
                </h3>
                {subtitle && (
                  <p className="text-[0.75rem] text-[var(--text-muted)] m-0 mt-0.5 truncate">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {headerExtra}
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                title={closeLabel}
                className="w-8 h-8 rounded-lg hover:bg-[var(--bg-secondary)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] border-none bg-transparent cursor-pointer transition-colors"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {children}
        </div>
      </div>
    </div>,
    document.body
  )
})
