import React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { chartTooltipStyle, type MonthlyIncomeProgressSummary, type MonthlyDailyIncomePoint } from '../types'

interface Props {
  isBn: boolean
  isMobile: boolean
  canReadFinance: boolean
  progress: MonthlyIncomeProgressSummary
  cardStyle: React.CSSProperties
  sectionHead?: (color: string) => React.ReactNode
  onPrevMonth?: () => void
  onNextMonth?: () => void
}

function formatCurrencyCompact(value: number): string {
  if (value >= 1000000) return `৳${(value / 1000000).toFixed(1)}M`
  if (value >= 1000) return `৳${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`
  return `৳${value}`
}

interface CustomTooltipProps {
  active?: boolean
  payload?: Array<{ payload: MonthlyDailyIncomePoint }>
  isBn: boolean
}

const CustomIncomeTooltip: React.FC<CustomTooltipProps> = ({ active, payload, isBn }) => {
  if (!active || !payload || !payload.length) return null
  const pt = payload[0].payload

  return (
    <div style={chartTooltipStyle}>
      <div
        className="font-mono"
        style={{ fontSize: '0.6875rem', color: 'var(--text-secondary)', marginBottom: '0.25rem', fontVariantNumeric: 'tabular-nums' }}
      >
        {pt.dateStr}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontVariantNumeric: 'tabular-nums' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-primary)' }}>
          <span style={{ width: '0.375rem', height: '0.375rem', borderRadius: '50%', background: 'var(--brand)', flexShrink: 0 }} />
          <span>{isBn ? 'আয়: ' : 'Income: '}৳{pt.amount.toLocaleString()}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
          <span style={{ width: '0.375rem', height: '0.375rem', borderRadius: '50%', background: 'var(--red)', flexShrink: 0 }} />
          <span>{isBn ? 'ব্যয়: ' : 'Expense: '}৳{(pt.expenseAmount || 0).toLocaleString()}</span>
        </div>
      </div>
    </div>
  )
}

export const MonthlyIncomeProgressChart: React.FC<Props> = ({
  isBn,
  isMobile,
  canReadFinance,
  progress,
  cardStyle,
  onPrevMonth,
  onNextMonth,
}) => {
  if (!canReadFinance) return null

  const chartData = progress.days.map((d) => ({
    ...d,
    plotAmount: d.isFuture ? null : d.amount,
    plotExpense: d.isFuture ? null : d.expenseAmount,
  }))

  const navBtnStyle = (disabled: boolean): React.CSSProperties => ({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '1.75rem',
    height: '1.75rem',
    borderRadius: '0.375rem',
    border: 'none',
    background: 'transparent',
    color: disabled ? 'var(--dash-muted, var(--text-muted))' : 'var(--text-secondary)',
    opacity: disabled ? 0.45 : 1,
    cursor: disabled ? 'not-allowed' : 'pointer',
    padding: 0,
  })

  return (
    <div className="gsap-fade-up dash-surface" style={cardStyle}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: isMobile ? 'flex-start' : 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <div style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-primary)' }}>
            {isBn ? 'মাসিক আয় ও দৈনিক সংগ্রহের অগ্রগতি' : 'Monthly Income & Daily Collection Progress'}
          </div>
          <div
            className="font-mono"
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginTop: '0.25rem',
              fontSize: '0.6875rem',
              color: 'var(--dash-muted, var(--text-secondary))',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>
              {isBn ? 'মোট আয়' : 'Month'}: <strong style={{ color: 'var(--text-primary)', fontWeight: 500 }}>৳{progress.monthTotal.toLocaleString()}</strong>
            </span>
            <span>·</span>
            <span>
              {isBn ? 'মোট ব্যয়' : 'Expense'}: <strong style={{ color: 'var(--text-primary)', fontWeight: 500 }}>৳{progress.monthExpenseTotal.toLocaleString()}</strong>
            </span>
            <span>·</span>
            <span>
              {isBn ? 'দৈনিক গড়' : 'Daily avg'}: <strong style={{ color: 'var(--text-primary)', fontWeight: 500 }}>৳{progress.dailyAverage.toLocaleString()}</strong>
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem' }}>
              <span style={{ width: '0.5rem', height: '0.5rem', borderRadius: '50%', background: 'var(--brand)' }} />
              <span>{isBn ? 'আয়' : 'Income'}</span>
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem' }}>
              <span style={{ width: '0.5rem', height: '0.5rem', borderRadius: '50%', background: 'var(--red)' }} />
              <span>{isBn ? 'ব্যয়' : 'Expense'}</span>
            </span>
          </div>

          {(onPrevMonth || onNextMonth) && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '0.125rem',
                borderRadius: '0.5rem',
                border: '1px solid var(--border)',
                background: 'var(--bg-secondary)',
              }}
            >
              <button
                type="button"
                className="dash-focus"
                aria-label={isBn ? 'আগের মাস' : 'Previous month'}
                onClick={onPrevMonth}
                style={navBtnStyle(false)}
              >
                <ChevronLeft size={14} strokeWidth={1.5} />
              </button>
              <span
                className="font-mono"
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                  minWidth: '6.5rem',
                  textAlign: 'center',
                  padding: '0 0.25rem',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {progress.monthLabel}
              </span>
              <button
                type="button"
                className="dash-focus"
                aria-label={isBn ? 'পরের মাস' : 'Next month'}
                disabled={progress.isCurrentMonth}
                onClick={onNextMonth}
                style={navBtnStyle(progress.isCurrentMonth)}
              >
                <ChevronRight size={14} strokeWidth={1.5} />
              </button>
            </div>
          )}
        </div>
      </div>

      <div style={{ width: '100%', height: isMobile ? 200 : 256 }}>
        <ResponsiveContainer width="100%" height={isMobile ? 200 : 256} minWidth={0} minHeight={0}>
          <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.7} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: 'var(--dash-muted, var(--text-muted))', fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={false}
              tickLine={false}
              interval={isMobile ? 2 : 0}
            />
            <YAxis
              domain={[0, (max: number) => (max > 0 ? Math.ceil(max * 1.15) : 1000)]}
              allowDecimals={false}
              tickFormatter={formatCurrencyCompact}
              tick={{ fontSize: 11, fill: 'var(--dash-muted, var(--text-muted))', fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomIncomeTooltip isBn={isBn} />} />
            <Area
              type="monotone"
              dataKey="plotAmount"
              name={isBn ? 'আয়' : 'Income'}
              stroke="var(--brand)"
              strokeWidth={2}
              fill="var(--brand)"
              fillOpacity={0.12}
              dot={false}
              activeDot={{ r: 4, fill: 'var(--brand)', stroke: 'var(--surface)', strokeWidth: 2 }}
              connectNulls={false}
            />
            <Area
              type="monotone"
              dataKey="plotExpense"
              name={isBn ? 'ব্যয়' : 'Expense'}
              stroke="var(--red)"
              strokeWidth={1.75}
              fill="var(--red)"
              fillOpacity={0.05}
              dot={false}
              activeDot={{ r: 4, fill: 'var(--red)', stroke: 'var(--surface)', strokeWidth: 2 }}
              connectNulls={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
