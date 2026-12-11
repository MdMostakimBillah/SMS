import React from 'react'

export interface KpiStatCardProps {
  label: string
  value: string | number
  icon: React.ReactNode
  meta?: string
  valueColor?: string
  isMobile?: boolean
  onClick?: () => void
}

/**
 * Shared dashboard KPI stat card following the hairline ledger aesthetic.
 * Renders a native button when interactive so keyboard focus works cleanly.
 */
export const KpiStatCard: React.FC<KpiStatCardProps> = ({
  label,
  value,
  icon,
  meta,
  valueColor,
  isMobile = false,
  onClick,
}) => {
  const sharedStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.75rem',
    width: '100%',
    padding: isMobile ? '0.75rem 1rem' : '1rem',
    cursor: onClick ? 'pointer' : 'default',
  }

  const content = (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0, flex: 1 }}>
        <div
          style={{
            width: '1.5rem',
            height: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--dash-muted, var(--text-secondary))',
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: isMobile ? '1.125rem' : '1.25rem',
              fontWeight: 500,
              color: valueColor || 'var(--text-primary)',
              lineHeight: 1.15,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {value}
          </div>
          <div
            style={{
              fontSize: '0.75rem',
              color: 'var(--text-secondary)',
              marginTop: '0.25rem',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {label}
          </div>
        </div>
      </div>
      {meta && (
        <span
          className="font-mono"
          style={{
            fontSize: '0.6875rem',
            color: 'var(--dash-muted, var(--text-muted))',
            fontVariantNumeric: 'tabular-nums',
            flexShrink: 0,
          }}
        >
          {meta}
        </span>
      )}
    </>
  )

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="dash-kpi" style={sharedStyle}>
        {content}
      </button>
    )
  }

  return (
    <div className="dash-surface" style={sharedStyle}>
      {content}
    </div>
  )
}
