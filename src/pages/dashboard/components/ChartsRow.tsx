import React from 'react'
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { chartTooltipStyle } from '../types'

interface Props {
  isBn: boolean
  isMobile: boolean
  weeklyTrend: Array<{ name: string; students: number; teachers: number }>
  classDist: Array<{ name: string; value: number }>
  statusData: Array<{ name: string; value: number; color: string }>
  cardStyle: React.CSSProperties
  sectionHead?: (color: string) => React.ReactNode
  col3: string
  gap: string
}

export const ChartsRow: React.FC<Props> = ({
  isBn,
  isMobile,
  weeklyTrend,
  classDist,
  statusData,
  cardStyle,
  col3,
  gap,
}) => {
  const totalStatus = statusData.reduce((acc, curr) => acc + curr.value, 0)
  const hasStatusData = totalStatus > 0
  const maxClassVal = classDist.reduce((m, c) => (c.value > m ? c.value : m), 0)

  return (
    <div className="gsap-fade-up" style={{ display: 'grid', gridTemplateColumns: col3, gap }}>
      {/* Enrollment Trend (Lead Chart) */}
      <div className="dash-surface" style={cardStyle}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
          }}
        >
          <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-primary)' }}>
            {isBn ? 'সাপ্তাহিক ভর্তি' : 'Weekly Enrollment'}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.6875rem', color: 'var(--text-secondary)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              <span style={{ width: '0.375rem', height: '0.375rem', borderRadius: '50%', background: 'var(--brand)' }} />
              {isBn ? 'ছাত্র' : 'Students'}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              <span style={{ width: '0.375rem', height: '0.375rem', borderRadius: '50%', background: 'var(--dash-muted, var(--text-muted))' }} />
              {isBn ? 'শিক্ষক' : 'Teachers'}
            </span>
          </div>
        </div>
        <div style={{ width: '100%', height: isMobile ? 168 : 208 }}>
          <ResponsiveContainer width="100%" height={isMobile ? 168 : 208} minWidth={0} minHeight={0}>
            <LineChart data={weeklyTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.7} vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: 'var(--dash-muted, var(--text-muted))', fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: 'var(--dash-muted, var(--text-muted))', fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip contentStyle={chartTooltipStyle} />
              <Line
                type="monotone"
                dataKey="students"
                stroke="var(--brand)"
                strokeWidth={2}
                dot={{ r: 3, fill: 'var(--brand)' }}
                name={isBn ? 'ছাত্র' : 'Students'}
              />
              <Line
                type="monotone"
                dataKey="teachers"
                stroke="var(--dash-muted, var(--text-secondary))"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                name={isBn ? 'শিক্ষক' : 'Teachers'}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Class Distribution — single leading accent bar, neutral step bars */}
      <div className="dash-surface" style={cardStyle}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
          }}
        >
          <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-primary)' }}>
            {isBn ? 'শ্রেণি অনুযায়ী' : 'By Class'}
          </span>
        </div>
        <div style={{ width: '100%', height: isMobile ? 168 : 208 }}>
          <ResponsiveContainer width="100%" height={isMobile ? 168 : 208} minWidth={0} minHeight={0}>
            <BarChart data={classDist.length > 0 ? classDist : [{ name: 'No data', value: 0 }]}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.7} vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: 'var(--dash-muted, var(--text-muted))', fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: 'var(--dash-muted, var(--text-muted))', fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip contentStyle={chartTooltipStyle} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {(classDist.length > 0 ? classDist : [{ name: 'No data', value: 0 }]).map(
                  (entry, i) => (
                    <Cell
                      key={i}
                      fill={
                        entry.value > 0 && entry.value === maxClassVal
                          ? 'var(--brand)'
                          : 'var(--border-2)'
                      }
                    />
                  )
                )}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Status Distribution */}
      <div className="dash-surface" style={cardStyle}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
          }}
        >
          <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-primary)' }}>
            {isBn ? 'অবস্থা' : 'Status'}
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '1rem',
            flexDirection: isMobile ? 'column' : 'row',
            minHeight: isMobile ? 168 : 208,
          }}
        >
          <div style={{ width: isMobile ? 120 : 128, height: isMobile ? 120 : 128 }}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <PieChart>
                <Pie
                  data={hasStatusData ? statusData : [{ name: isBn ? 'কোনো তথ্য নেই' : 'No Data', value: 1 }]}
                  cx="50%"
                  cy="50%"
                  innerRadius={30}
                  outerRadius={46}
                  dataKey="value"
                  paddingAngle={hasStatusData ? 2 : 0}
                  strokeWidth={0}
                >
                  {hasStatusData ? (
                    statusData.map((e, i) => (
                      <Cell key={i} fill={e.color} />
                    ))
                  ) : (
                    <Cell fill="var(--border)" />
                  )}
                </Pie>
                {hasStatusData && <Tooltip contentStyle={chartTooltipStyle} />}
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: 1 }}>
            {statusData.map((s) => (
              <div
                key={s.name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  fontSize: '0.75rem',
                }}
              >
                <div
                  style={{
                    width: '0.375rem',
                    height: '0.375rem',
                    borderRadius: '50%',
                    background: s.color,
                    flexShrink: 0,
                  }}
                />
                <span style={{ color: 'var(--text-secondary)', flex: 1 }}>{s.name}</span>
                <span
                  className="font-mono"
                  style={{ fontWeight: 500, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}
                >
                  {s.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
