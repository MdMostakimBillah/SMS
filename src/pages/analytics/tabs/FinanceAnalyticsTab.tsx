import React from 'react'
import {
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
  Legend,
} from 'recharts'
import { toBnNum } from '@/lib/i18n'
import type { CategoryBreakdownPoint } from '../types'

interface FinanceAnalyticsTabProps {
  isBn: boolean
  methodBreakdown: CategoryBreakdownPoint[]
  expenseBreakdown: CategoryBreakdownPoint[]
  feeStructureCollection: Array<{ name: string; collected: number; expected: number }>
  totals: {
    feeCollected: number
    otherIncome: number
    storeSales: number
    expenses: number
  }
}

const tooltipStyle: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: '0.5rem',
  fontSize: '0.75rem',
  color: 'var(--text-primary)',
}

export const FinanceAnalyticsTab = React.memo(function FinanceAnalyticsTab({
  isBn,
  methodBreakdown,
  expenseBreakdown,
  feeStructureCollection,
  totals,
}: FinanceAnalyticsTabProps) {
  const fmt = (n: number) => (isBn ? toBnNum(n) : n.toLocaleString())
  const totalInflow = totals.feeCollected + totals.otherIncome + totals.storeSales

  return (
    <div className="space-y-4">
      {/* Mini Revenue Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: isBn ? 'ফি আদায়' : 'Fee Collected', value: totals.feeCollected, color: 'text-emerald-600 dark:text-emerald-400' },
          { label: isBn ? 'অন্যান্য আয়' : 'Other Income', value: totals.otherIncome, color: 'text-indigo-600 dark:text-indigo-400' },
          { label: isBn ? 'স্টোর বিক্রয়' : 'Store Sales', value: totals.storeSales, color: 'text-teal-600 dark:text-teal-400' },
          { label: isBn ? 'মোট ব্যয়' : 'Total Expenses', value: totals.expenses, color: 'text-rose-500' },
        ].map((card) => (
          <div key={card.label} className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-2xs">
            <div className="text-[0.6875rem] font-medium text-[var(--text-muted)]">{card.label}</div>
            <div className={`text-2xl font-extrabold tabular-nums mt-1.5 ${card.color}`}>
              ৳{fmt(card.value)}
            </div>
          </div>
        ))}
      </div>

      {/* Fee Structure Collection vs Expected */}
      <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {isBn ? 'ফি খাত অনুযায়ী আদায় বনাম লক্ষ্যমাত্রা' : 'Fee Structure Collection vs Target'}
          </h3>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {isBn ? 'মোট আয়:' : 'Total Inflow:'} ৳{fmt(totalInflow)}
          </span>
        </div>
        {feeStructureCollection.length > 0 ? (
          <div className="w-full h-64">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <BarChart data={feeStructureCollection}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                <Bar dataKey="expected" name={isBn ? 'নির্ধারিত' : 'Target'} fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="collected" name={isBn ? 'আদায়' : 'Collected'} fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-52 flex items-center justify-center text-xs text-[var(--text-muted)]">
            {isBn ? 'কোনো সক্রিয় ফি কাঠামো নেই' : 'No active fee structures configured'}
          </div>
        )}
      </div>

      {/* Pie Breakdown Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs min-w-0">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            {isBn ? 'পেমেন্ট মাধ্যম অনুযায়ী আয়' : 'Collections by Payment Method'}
          </h3>
          {methodBreakdown.length > 0 ? (
            <div className="w-full h-56">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <PieChart>
                  <Pie data={methodBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={44} outerRadius={72} paddingAngle={3}>
                    {methodBreakdown.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-[var(--text-muted)]">
              {isBn ? 'নির্বাচিত সময়ে কোনো পেমেন্ট নেই' : 'No payments recorded in this date range'}
            </div>
          )}
        </div>

        <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs min-w-0">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            {isBn ? 'খরচের খাতভিত্তিক বিভাজন' : 'Expense Breakdown by Category'}
          </h3>
          {expenseBreakdown.length > 0 ? (
            <div className="w-full h-56">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <PieChart>
                  <Pie data={expenseBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={44} outerRadius={72} paddingAngle={3}>
                    {expenseBreakdown.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-[var(--text-muted)]">
              {isBn ? 'নির্বাচিত সময়ে কোনো খরচ রেকর্ড নেই' : 'No expenses logged in this date range'}
            </div>
          )}
        </div>
      </div>
    </div>
  )
})
