import React from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { Award, BookOpen, ShieldCheck, ArrowUpRight, TrendingUp, Calendar } from 'lucide-react'
import { chartTooltipStyle } from '@/pages/dashboard/types'
import { toBnNum } from '@/lib/i18n'
import type { EmployeePerformanceMetrics } from '../utils/employeeDashboardMetrics'

export interface AuthorizedModuleItem {
  key: string
  path: string
  label: string
  labelBn: string
  actions: string[]
}

interface Props {
  isBn: boolean
  navBase: string
  performance: EmployeePerformanceMetrics
  authorizedModules: AuthorizedModuleItem[]
}

export const EmployeePerformanceSection = React.memo(function EmployeePerformanceSection({
  isBn,
  navBase,
  performance,
  authorizedModules,
}: Props) {
  const navigate = useNavigate()
  const num = (v: number | string) => (isBn ? toBnNum(v) : String(v))

  return (
    <div className="space-y-3.5">
      {/* Row 1: Performance Chart + Class Schedule */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        {/* Performance Metrics Bar Chart */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[0.75rem] p-3.5 sm:p-4 shadow-[var(--shadow-xs)]">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-[0.1875rem] h-[0.875rem] rounded-[0.125rem] bg-[#8b5cf6] shrink-0" />
              <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)] m-0">
                {isBn ? 'আমার কর্মদক্ষতা মূল্যায়ন' : 'My Performance Metrics'}
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[0.375rem] bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-primary)] text-[0.6875rem] font-semibold tabular-nums">
              <TrendingUp size={12} className="text-[#8b5cf6]" />
              {num(performance.compositeScore)}%
            </span>
          </div>

          <div className="w-full h-[12.5rem]">
            <ResponsiveContainer width="100%" height={200} minWidth={0} minHeight={0}>
              <BarChart data={performance.breakdownBars} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip
                  contentStyle={chartTooltipStyle}
                  formatter={(value: unknown) => [`${value}%`, isBn ? 'স্কোর' : 'Score']}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} barSize={30}>
                  {performance.breakdownBars.map((bar) => (
                    <Cell key={bar.key} fill={bar.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2 pt-2.5 border-t border-[var(--border)]/60 text-center">
            <div>
              <div className="text-[0.9375rem] font-bold text-[var(--text-primary)]">{num(performance.submittedHwCount)}</div>
              <div className="text-[0.6875rem] text-[var(--text-muted)]">{isBn ? 'হোমওয়ার্ক' : 'Homework'}</div>
            </div>
            <div>
              <div className="text-[0.9375rem] font-bold text-[var(--text-primary)]">{num(performance.submittedReportsCount)}</div>
              <div className="text-[0.6875rem] text-[var(--text-muted)]">{isBn ? 'দৈনিক রিপোর্ট' : 'Reports'}</div>
            </div>
            <div>
              <div className="text-[0.9375rem] font-bold text-[var(--text-primary)]">{num(performance.avgStudentScore)}%</div>
              <div className="text-[0.6875rem] text-[var(--text-muted)]">{isBn ? 'শিক্ষার্থী গড়' : 'Class Avg'}</div>
            </div>
          </div>
        </div>

        {/* My Teaching Schedule */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[0.75rem] p-3.5 sm:p-4 shadow-[var(--shadow-xs)] flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-[0.1875rem] h-[0.875rem] rounded-[0.125rem] bg-[#f59e0b] shrink-0" />
              <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)] m-0">
                {isBn ? 'সাপ্তাহিক ক্লাস রুটিন' : 'My Class Schedule'}
              </h3>
            </div>
            <span className="text-[0.6875rem] text-[var(--text-muted)]">
              {num(performance.totalWeeklyClasses)} {isBn ? 'টি ক্লাস/সপ্তাহ' : 'classes/wk'}
            </span>
          </div>

          {performance.weeklyClasses.length > 0 ? (
            <div className="divide-y divide-[var(--border)] max-h-[15.5rem] overflow-y-auto">
              {performance.weeklyClasses.map((slot, idx) => (
                <div key={`${slot.dayIdx}-${slot.periodNumber}-${idx}`} className="py-2 flex items-center justify-between gap-2 text-[0.75rem]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Calendar size={13} className="text-amber-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--text-primary)] truncate">
                        {slot.subjectName} — {slot.className}{slot.sectionName ? ` (${slot.sectionName})` : ''}
                      </div>
                      <div className="text-[0.6875rem] text-[var(--text-muted)]">
                        {slot.dayLabel} · {slot.timeRange}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center text-[0.75rem] text-[var(--text-muted)]">
              <BookOpen size={24} className="opacity-35 mb-2" />
              <span>{isBn ? 'রুটিনে এখনো কোনো ক্লাস নির্ধারিত নেই' : 'No routine classes assigned yet'}</span>
            </div>
          )}
        </div>
      </div>

      {/* HR Increments / Bonuses / Recommendations */}
      {(performance.increments.length > 0 || performance.bonuses.length > 0 || performance.promotions.length > 0 || performance.recommendations.length > 0) && (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[0.75rem] p-3.5 sm:p-4 shadow-[var(--shadow-xs)]">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-[0.1875rem] h-[0.875rem] rounded-[0.125rem] bg-[#10b981] shrink-0" />
            <Award size={14} className="text-emerald-500" />
            <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)] m-0">
              {isBn ? 'পদোন্নতি, বোনাস ও এইচআর রেকর্ড' : 'HR Growth, Bonuses & Increments'}
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[0.75rem]">
            <div className="p-3 rounded-[0.625rem] bg-[var(--bg-secondary)] border border-[var(--border)]">
              <div className="text-[1.125rem] font-semibold text-emerald-600">{num(performance.increments.length)}</div>
              <div className="text-[0.6875rem] text-[var(--text-muted)]">{isBn ? 'বেতন বৃদ্ধি' : 'Salary Increments'}</div>
            </div>
            <div className="p-3 rounded-[0.625rem] bg-[var(--bg-secondary)] border border-[var(--border)]">
              <div className="text-[1.125rem] font-semibold text-[var(--brand)]">{num(performance.bonuses.length)}</div>
              <div className="text-[0.6875rem] text-[var(--text-muted)]">{isBn ? 'বোনাস প্রদান' : 'Bonuses Awarded'}</div>
            </div>
            <div className="p-3 rounded-[0.625rem] bg-[var(--bg-secondary)] border border-[var(--border)]">
              <div className="text-[1.125rem] font-semibold text-purple-600">{num(performance.promotions.length)}</div>
              <div className="text-[0.6875rem] text-[var(--text-muted)]">{isBn ? 'পদোন্নতি' : 'Promotions'}</div>
            </div>
          </div>
        </div>
      )}

      {/* Authorized Modules & Quick Actions granted by Institution Admin */}
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[0.75rem] p-3.5 sm:p-4 shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-[0.1875rem] h-[0.875rem] rounded-[0.125rem] bg-[var(--brand)] shrink-0" />
            <ShieldCheck size={14} className="text-[var(--brand)] shrink-0" />
            <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)] m-0">
              {isBn ? 'অনুমোদিত মডিউল ও কার্যক্রম' : 'My Authorized Modules & Actions'}
            </h3>
          </div>
          <span className="text-[0.6875rem] text-[var(--text-muted)]">
            {num(authorizedModules.length)} {isBn ? 'টি মডিউল অনুমোদিত' : 'modules granted'}
          </span>
        </div>

        {authorizedModules.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {authorizedModules.map((mod) => (
              <button
                key={mod.key}
                type="button"
                onClick={() => navigate(`${navBase}${mod.path}`)}
                className="p-3 rounded-[0.625rem] border border-[var(--border)] bg-[var(--bg-secondary)] hover:border-[var(--brand)]/50 text-left cursor-pointer transition-all group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[0.8125rem] font-semibold text-[var(--text-primary)] group-hover:text-[var(--brand)]">
                    {isBn ? mod.labelBn : mod.label}
                  </span>
                  <ArrowUpRight size={14} className="text-[var(--text-muted)] group-hover:text-[var(--brand)] shrink-0" />
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {mod.actions.map((act) => (
                    <span
                      key={act}
                      className="px-1.5 py-0.5 rounded-[0.25rem] bg-[var(--brand)]/10 text-[var(--brand)] text-[0.625rem] font-medium capitalize"
                    >
                      {act}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="p-3.5 rounded-[0.625rem] bg-[var(--bg-secondary)] border border-dashed border-[var(--border)] text-center text-[0.75rem] text-[var(--text-muted)]">
            {isBn
              ? 'প্রতিষ্ঠানের অ্যাডমিন এখনো আপনাকে অতিরিক্ত মডিউল অ্যাক্সেস দেননি। অনুমোদন দেওয়ার পর এখানে সব মডিউল দেখা যাবে।'
              : 'Institution admin has not assigned extra modules yet. Once granted permissions by admin, authorized pages and actions will appear here.'}
          </div>
        )}
      </div>
    </div>
  )
})
