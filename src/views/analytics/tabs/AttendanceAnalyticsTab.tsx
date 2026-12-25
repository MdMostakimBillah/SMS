import React from 'react'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts'
import { toBnNum } from '@/lib/i18n'
import type { AttendanceTrendPoint, ClassAttendanceRow } from '../types'

interface AttendanceAnalyticsTabProps {
  isBn: boolean
  trend: AttendanceTrendPoint[]
  classBreakdown: ClassAttendanceRow[]
  staffSummary: {
    present: number
    absent: number
    onLeave: number
    rate: number
  }
}

const tooltipStyle: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: '0.5rem',
  fontSize: '0.75rem',
  color: 'var(--text-primary)',
}

export const AttendanceAnalyticsTab = React.memo(function AttendanceAnalyticsTab({
  isBn,
  trend,
  classBreakdown,
  staffSummary,
}: AttendanceAnalyticsTabProps) {
  const fmt = (n: number) => (isBn ? toBnNum(n) : n.toLocaleString())

  return (
    <div className="space-y-4">
      <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {isBn ? 'দৈনিক উপস্থিতির প্রবণতা (%)' : 'Daily Student Attendance Trend (%)'}
          </h3>
          <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
            <span>
              {isBn ? 'শিক্ষক উপস্থিতি:' : 'Staff Rate:'}{' '}
              <strong className="text-[var(--brand)] tabular-nums">{fmt(staffSummary.rate)}%</strong>
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span>
              {isBn ? 'উপস্থিত:' : 'Present:'} {fmt(staffSummary.present)} /{' '}
              {isBn ? 'অনুপস্থিত:' : 'Absent:'} {fmt(staffSummary.absent)}
            </span>
          </div>
        </div>

        {trend.length > 0 ? (
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} domain={[0, 100]} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                <Line
                  type="monotone"
                  dataKey="rate"
                  name={isBn ? 'উপস্থিতির হার (%)' : 'Attendance Rate (%)'}
                  stroke="#6366f1"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-56 flex items-center justify-center text-xs text-[var(--text-muted)]">
            {isBn ? 'নির্বাচিত সময়ে কোনো উপস্থিতি রেকর্ড পাওয়া যায়নি' : 'No attendance records logged in this date range'}
          </div>
        )}
      </div>

      {/* Class-wise Attendance Table */}
      <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {isBn ? 'শ্রেণিভিত্তিক উপস্থিতির পরিসংখ্যান' : 'Class-wise Attendance Summary'}
          </h3>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {fmt(classBreakdown.length)} {isBn ? 'টি শ্রেণি' : 'classes'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--bg-secondary)] border-b border-[var(--border)] text-[var(--text-secondary)]">
                <th className="py-2.5 px-4 font-semibold">{isBn ? 'শ্রেণি' : 'Class'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{isBn ? 'শিক্ষার্থী' : 'Students'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{isBn ? 'উপস্থিত' : 'Present'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{isBn ? 'অনুপস্থিত' : 'Absent'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{isBn ? 'ছুটি' : 'On Leave'}</th>
                <th className="py-2.5 px-4 font-semibold text-right">{isBn ? 'হার (%)' : 'Rate (%)'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {classBreakdown.length > 0 ? (
                classBreakdown.map((row) => (
                  <tr key={row.className} className="hover:bg-[var(--bg-secondary)]/50 transition-colors">
                    <td className="py-2.5 px-4 font-medium text-[var(--text-primary)]">{row.className}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">{fmt(row.totalStudents)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">{fmt(row.presentMarks)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-rose-500 font-medium">{fmt(row.absentMarks)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-amber-600 dark:text-amber-400">{fmt(row.leaveMarks)}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold text-[var(--text-primary)]">
                      {fmt(row.rate)}%
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--text-muted)]">
                    {isBn ? 'কোনো শ্রেণির তথ্য নেই' : 'No class attendance records available'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
})
