import React from 'react'

export interface ToggleSwitchProps {
  /** Whether the switch is currently ON. */
  checked: boolean
  /** Callback invoked with the next boolean state on toggle. */
  onChange?: (next: boolean) => void
  /** Disables interaction and softens visual prominence while keeping contrast intact. */
  disabled?: boolean
  /** Size preset: 'md' (2.75rem x 1.5rem, default) or 'sm' (2.25rem x 1.25rem). */
  size?: 'sm' | 'md'
  /** Accessible label for screen readers. */
  ariaLabel?: string
  /** Optional tooltip title. */
  title?: string
  /** Additional utility classes for positioning. */
  className?: string
  /** Render a visual-only non-interactive <span> when wrapped inside a <label> or <button>. */
  asSpan?: boolean
}

const SIZE_CLASSES = {
  md: {
    track: 'w-[2.75rem] h-[1.5rem]',
    thumb: 'w-[1.25rem] h-[1.25rem]',
    onTranslate: 'translate-x-[1.375rem]',
    offTranslate: 'translate-x-[0.125rem]',
  },
  sm: {
    track: 'w-[2.25rem] h-[1.25rem]',
    thumb: 'w-[1rem] h-[1rem]',
    onTranslate: 'translate-x-[1.125rem]',
    offTranslate: 'translate-x-[0.125rem]',
  },
} as const

/**
 * Accessible pill toggle switch using rem-scaled geometry and theme-aware contrast
 * so every switch remains crisp and visible across light, dark, and custom themes.
 */
export const ToggleSwitch = React.memo(function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  size = 'md',
  ariaLabel,
  title,
  className = '',
  asSpan = false,
}: ToggleSwitchProps) {
  const s = SIZE_CLASSES[size]

  const trackCls = [
    'relative inline-flex items-center shrink-0 rounded-full p-0 border',
    'transition-colors duration-200 ease-in-out select-none',
    s.track,
    checked
      ? 'bg-[var(--brand)] border-transparent'
      : 'bg-[var(--toggle-off,#cbd5e1)] border-black/10 dark:border-white/15',
    disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer',
    !asSpan
      ? 'appearance-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/40 focus-visible:ring-offset-1'
      : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  const thumbCls = [
    'pointer-events-none block rounded-full bg-white transition-transform duration-200 ease-in-out',
    'shadow-[0_1px_3px_rgba(0,0,0,0.28)] ring-1 ring-black/5',
    s.thumb,
    checked ? s.onTranslate : s.offTranslate,
  ].join(' ')

  if (asSpan) {
    return (
      <span aria-hidden="true" className={trackCls}>
        <span className={thumbCls} />
      </span>
    )
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        if (!disabled) onChange?.(!checked)
      }}
      className={trackCls}
    >
      <span className={thumbCls} />
    </button>
  )
})
