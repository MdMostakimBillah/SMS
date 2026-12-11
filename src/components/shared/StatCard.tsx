import React from 'react'

export interface StatCardProps {
  label: React.ReactNode
  value: React.ReactNode
  icon: React.ReactNode
  sub?: React.ReactNode
  isMobile?: boolean
  onClick?: () => void
  className?: string
  style?: React.CSSProperties
  trailing?: React.ReactNode
}

/**
 * Shared KPI/summary stat card matching the dashboard card design.
 * Uses a clean surface, subtle hairline border, and single `--brand` icon accent.
 */
export const StatCard = React.memo(function StatCard({
  label,
  value,
  icon,
  sub,
  isMobile = false,
  onClick,
  className = '',
  style,
  trailing,
}: StatCardProps) {
  return (
    <div
      onClick={onClick}
      className={`dash-card flex items-center justify-between gap-[0.75rem] ${className}`.trim()}
      style={{
        padding: isMobile ? '0.75rem 0.875rem' : '0.875rem 1rem',
        cursor: onClick ? 'pointer' : 'default',
        ...style,
      }}
    >
      <div className="flex items-center gap-[0.75rem] min-w-0 flex-1">
        <div
          style={{
            width: '2rem',
            height: '2rem',
            borderRadius: '0.375rem',
            background: 'transparent',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--brand)',
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <div
            style={{
              fontSize: isMobile ? '1rem' : '1.125rem',
              fontWeight: 700,
              color: 'var(--text-primary)',
              lineHeight: 1.2,
            }}
          >
            {value}
          </div>
          <div
            style={{
              fontSize: '0.6875rem',
              color: 'var(--text-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {label}
          </div>
          {sub && (
            <div
              style={{
                fontSize: '0.625rem',
                color: 'var(--text-muted)',
                marginTop: '0.125rem',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {sub}
            </div>
          )}
        </div>
      </div>
      {trailing}
    </div>
  )
})
