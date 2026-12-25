import React from 'react'
import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { selectCls } from '@/lib/styles'
import { toBnNum } from '@/lib/i18n'
import type { ExamConfig } from '@/store/examStore'
import type { GradeDistributionPoint, SubjectPerformanceRow } from '../types'

interface AcademicAnalyticsTabProps {
  isBn: boolean
  exams: ExamConfig[]
  selectedExamId: string
  onSelectExam: (id: string) => void
  gradeDist: GradeDistributionPoint[]
  subjectPerf: SubjectPerformanceRow[]
}

const tooltipStyle: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: '0.5rem',
  fontSize: '0.75rem',
  color: 'var(--text-primary)',
}

export const AcademicAnalyticsTab = React.memo(function AcademicAnalyticsTab({
  isBn,
  exams,
  selectedExamId,
  onSelectExam,
  gradeDist,
  subjectPerf,
}: AcademicAnalyticsTabProps) {
  const fmt = (n: number) => (isBn ? toBnNum(n) : n.toLocaleString())
  const hasGrades = gradeDist.some((g) => g.count > 0)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3.5 shadow-2xs">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {isBn ? 'পরীক্ষা ও বিষয়ভিত্তিক পারফরম্যান্স' : 'Examination & Subject Performance'}
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            {isBn ? 'গ্রেড বণ্টন ও বিষয়ভিত্তিক গড় ফলাফল' : 'Grade distribution & subject pass rates'}
          </p>
        </div>

        <select
          value={selectedExamId}
          onChange={(e) => onSelectExam(e.target.value)}
          aria-label={isBn ? 'পরীক্ষা নির্বাচন করুন' : 'Select Examination'}
          className={`${selectCls} min-w-[12rem]`}
        >
          <option value="all">{isBn ? 'সকল পরীক্ষা' : 'All Examinations'}</option>
          {exams.map((exam) => (
            <option key={exam.id} value={exam.id}>
              {isBn ? exam.nameBn || exam.name : exam.name}
            </option>
          ))}
        </select>
      </div>

      {/* Grade Distribution Chart */}
      <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
          {isBn ? 'গ্রেড বণ্টন (A+ থেকে F)' : 'Grade Distribution (A+ to F)'}
        </h3>
        {hasGrades ? (
          <div className="w-full h-64">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <BarChart data={gradeDist}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="grade" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name={isBn ? 'সংখ্যা' : 'Count'} radius={[4, 4, 0, 0]}>
                  {gradeDist.map((entry) => (
                    <Cell key={entry.grade} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-52 flex items-center justify-center text-xs text-[var(--text-muted)]">
            {isBn ? 'এখনও কোনো পরীক্ষার নম্বর এন্ট্রি হয়নি' : 'No exam marks entered for this selection'}
          </div>
        )}
      </div>

      {/* Subject Performance Table */}
      <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {isBn ? 'বিষয়ভিত্তিক গড় ও পাসের হার' : 'Subject Averages & Pass Rates'}
          </h3>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {fmt(subjectPerf.length)} {isBn ? 'টি বিষয়' : 'subjects'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--bg-secondary)] border-b border-[var(--border)] text-[var(--text-secondary)]">
                <th className="py-2.5 px-4 font-semibold">{isBn ? 'বিষয়' : 'Subject'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{isBn ? 'মূল্যায়িত' : 'Evaluated'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{isBn ? 'গড় নম্বর' : 'Avg Marks'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{isBn ? 'সর্বোচ্চ' : 'Highest'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{isBn ? 'গড় (%)' : 'Avg %'}</th>
                <th className="py-2.5 px-4 font-semibold text-right">{isBn ? 'পাসের হার' : 'Pass Rate'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {subjectPerf.length > 0 ? (
                subjectPerf.map((row) => (
                  <tr key={row.subjectId} className="hover:bg-[var(--bg-secondary)]/50 transition-colors">
                    <td className="py-2.5 px-4 font-medium text-[var(--text-primary)]">{row.subjectName}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">{fmt(row.evaluatedCount)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-primary)]">
                      {row.avgMarks} / {row.avgFull}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-indigo-600 dark:text-indigo-400 font-medium">{fmt(row.highest)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">{fmt(row.avgPct)}%</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                      {fmt(row.passRate)}%
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--text-muted)]">
                    {isBn ? 'বিষয়ভিত্তিক ফলাফল পাওয়া যায়নি' : 'No subject performance data available'}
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
