import React from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { CalendarCheck, Clock } from 'lucide-react'
import { chartTooltipStyle } from '@/pages/dashboard/types'
import { toBnNum } from '@/lib/i18n'
import type { AttendancePeriod, EmployeeAttendanceMetrics } from '../utils/employeeDashboardMetrics'

interface Props {
  isBn: boolean
  period: AttendancePeriod
  onPeriodChange: (p: AttendancePeriod) => void
  metrics: EmployeeAttendanceMetrics
}

const PERIOD_OPTIONS: Array<{ id: AttendancePeriod; en: string; bn: string }> = [
  { id: '7d', en: 'Last 7 Days', bn: '৭ দিন' },
  { id: 'month', en: 'This Month', bn: 'চলতি মাস' },
  { id: '30d', en: '30 Days', bn: '৩০ দিন' },
]

export const EmployeeAttendanceCharts = React.memo(function EmployeeAttendanceCharts({
  isBn,
  period,
  onPeriodChange,
  metrics,
}: Props) {
  const num = (v: number | string) => (isBn ? toBnNum(v) : String(v))

  return (
    <div className="space-y-3.5">
      {/* Row 1: Daily Attendance Bar Graph + Status Breakdown Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-3.5">
        {/* Daily Attendance Chart */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[0.75rem] p-3.5 sm:p-4 shadow-[var(--shadow-xs)]">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-[0.1875rem] h-[0.875rem] rounded-[0.125rem] bg-[var(--brand)] shrink-0" />
              <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)] m-0">
                {isBn ? 'আমার দৈনিক উপস্থিতি গ্রাফ' : 'My Daily Attendance Trend'}
              </h3>
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-[0.5rem] bg-[var(--bg-secondary)] border border-[var(--border)]">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPeriodChange(opt.id)}
                  className={`px-2 py-1 rounded-[0.375rem] text-[0.6875rem] font-medium border-none cursor-pointer transition-colors ${
                    period === opt.id
                      ? 'bg-[var(--brand)] text-white'
                      : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isBn ? opt.bn : opt.en}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full h-[13.5rem]">
            <ResponsiveContainer width="100%" height={216} minWidth={0} minHeight={0}>
              <BarChart data={metrics.dailySeries} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                  axisLine={false}
                  tickLine={false}
                  interval={period === '7d' ? 0 : 'preserveStartEnd'}
                />
                <YAxis
                  hide
                  domain={[0, 1]}
                />
                <Tooltip
                  contentStyle={chartTooltipStyle}
                  formatter={(_val, name) => [String(name ?? ''), isBn ? 'অবস্থা' : 'Status']}
                  labelFormatter={(label, payload) => {
                    const row = payload?.[0]?.payload
                    if (!row) return String(label)
                    const timeStr = row.checkIn !== '-' ? ` · ${isBn ? 'প্রবেশ' : 'In'}: ${row.checkIn}` : ''
                    return `${row.date} (${row.statusLabel}${timeStr})`
                  }}
                />
                <Bar dataKey="onTimeVal" stackId="att" fill="#10b981" name={isBn ? 'সময়মতো উপস্থিত' : 'On Time'} radius={[4, 4, 0, 0]} />
                <Bar dataKey="lateVal" stackId="att" fill="#f59e0b" name={isBn ? 'বিলম্বে উপস্থিত' : 'Late'} radius={[4, 4, 0, 0]} />
                <Bar dataKey="leaveVal" stackId="att" fill="#6366f1" name={isBn ? 'ছুটিতে' : 'On Leave'} radius={[4, 4, 0, 0]} />
                <Bar dataKey="absentVal" stackId="att" fill="#ef4444" name={isBn ? 'অনুপস্থিত' : 'Absent'} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2.5 flex items-center justify-between flex-wrap gap-2 text-[0.6875rem] text-[var(--text-muted)]">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#10b981]" /> {isBn ? 'সময়মতো' : 'On Time'} ({num(metrics.onTimeDays)})</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#f59e0b]" /> {isBn ? 'বিলম্বে' : 'Late'} ({num(metrics.lateDays)})</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#6366f1]" /> {isBn ? 'ছুটি' : 'Leave'} ({num(metrics.leaveDays)})</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#ef4444]" /> {isBn ? 'অনুপস্থিত' : 'Absent'} ({num(metrics.absentDays)})</span>
            </div>
            <span>{isBn ? 'মোট কার্যদিবস:' : 'Working Days:'} <strong className="text-[var(--text-primary)]">{num(metrics.totalWorkingDays)}</strong></span>
          </div>
        </div>

        {/* Status Distribution Donut */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[0.75rem] p-3.5 sm:p-4 shadow-[var(--shadow-xs)] flex flex-col">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-[0.1875rem] h-[0.875rem] rounded-[0.125rem] bg-[var(--brand)] shrink-0" />
            <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)] m-0">
              {isBn ? 'উপস্থিতির সারাংশ' : 'Attendance Breakdown'}
            </h3>
          </div>

          {metrics.statusBreakdown.length > 0 ? (
            <div className="flex-1 flex flex-col justify-between">
              <div className="w-full h-[11.25rem]">
                <ResponsiveContainer width="100%" height={180} minWidth={0} minHeight={0}>
                  <PieChart>
                    <Pie
                      data={metrics.statusBreakdown}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={68}
                      paddingAngle={3}
                    >
                      {metrics.statusBreakdown.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={chartTooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[0.6875rem]">
                {metrics.statusBreakdown.map((item) => (
                  <div key={item.name} className="flex items-center justify-between px-2 py-1 rounded-[0.375rem] bg-[var(--bg-secondary)]">
                    <span className="flex items-center gap-1.5 text-[var(--text-secondary)] truncate">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: item.color }} />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <strong className="text-[var(--text-primary)]">{num(item.value)}</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center text-[0.75rem] text-[var(--text-muted)]">
              <CalendarCheck size={24} className="opacity-35 mb-2" />
              <span>{isBn ? 'এই সময়ের মধ্যে কোনো উপস্থিতির রেকর্ড নেই' : 'No attendance records marked in this period'}</span>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: 6-Month Attendance Rate Graph + Recent Punch Log */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        {/* 6-Month Attendance % Chart */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[0.75rem] p-3.5 sm:p-4 shadow-[var(--shadow-xs)]">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-[0.1875rem] h-[0.875rem] rounded-[0.125rem] bg-[var(--brand)] shrink-0" />
              <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)] m-0">
                {isBn ? '৬ মাসের উপস্থিতির হার (%)' : '6-Month Attendance Rate (%)'}
              </h3>
            </div>
            <span className="text-[0.6875rem] text-[var(--text-muted)]">
              {isBn ? 'সময়ানুবর্তিতা:' : 'Punctuality:'}{' '}
              <strong className="text-[var(--text-primary)]">{num(metrics.punctualityRate)}%</strong>
            </span>
          </div>

          <div className="w-full h-[12rem]">
            <ResponsiveContainer width="100%" height={192} minWidth={0} minHeight={0}>
              <BarChart data={metrics.monthlyTrend} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip
                  contentStyle={chartTooltipStyle}
                  formatter={(value: unknown) => [`${value}%`, isBn ? 'উপস্থিতির হার' : 'Attendance Rate']}
                />
                <Bar dataKey="rate" fill="var(--brand)" radius={[6, 6, 0, 0]} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Punch / Attendance Log */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[0.75rem] p-3.5 sm:p-4 shadow-[var(--shadow-xs)]">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-[0.1875rem] h-[0.875rem] rounded-[0.125rem] bg-[var(--brand)] shrink-0" />
            <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)] m-0">
              {isBn ? 'সাম্প্রতিক উপস্থিতি ও পাঞ্চ লগ' : 'Recent Attendance & Punch Log'}
            </h3>
          </div>

          {metrics.recentLogs.length > 0 ? (
            <div className="divide-y divide-[var(--border)] max-h-[12rem] overflow-y-auto">
              {metrics.recentLogs.map((log) => (
                <div key={log.date} className="py-2 flex items-center justify-between gap-2 text-[0.75rem]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Clock size={13} className="text-[var(--text-muted)] shrink-0" />
                    <span className="font-mono font-medium text-[var(--text-primary)]">{log.date}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[0.625rem] font-semibold ${
                        log.status === 'present'
                          ? log.isLate
                            ? 'bg-amber-500/10 text-amber-600'
                            : 'bg-emerald-500/10 text-emerald-600'
                          : log.status === 'on-leave'
                            ? 'bg-indigo-500/10 text-indigo-600'
                            : 'bg-red-500/10 text-red-600'
                      }`}
                    >
                      {log.status === 'present'
                        ? log.isLate
                          ? isBn ? 'বিলম্বে' : 'Late'
                          : isBn ? 'উপস্থিত' : 'Present'
                        : log.status === 'on-leave'
                          ? isBn ? 'ছুটি' : 'On Leave'
                          : isBn ? 'অনুপস্থিত' : 'Absent'}
                    </span>
                  </div>
                  <div className="text-[0.6875rem] text-[var(--text-muted)] shrink-0">
                    {log.checkIn !== '-' ? `${log.checkIn}${log.checkOut !== '-' ? ` → ${log.checkOut}` : ''}` : log.method}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-10 text-center text-[0.75rem] text-[var(--text-muted)]">
              {isBn ? 'এখনো কোনো পাঞ্চ লগ নেই' : 'No attendance punch logs recorded yet'}
            </div>
          )}
        </div>
      </div>
    </div>
  )
})
