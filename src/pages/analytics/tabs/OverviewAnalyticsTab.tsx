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
import { BookOpen, Bus, Building2, ShoppingBag } from 'lucide-react'
import { toBnNum } from '@/lib/i18n'
import type {
  ClassEnrollmentPoint,
  MonthlyCashflowPoint,
  CategoryBreakdownPoint,
} from '../types'

interface OverviewAnalyticsTabProps {
  isBn: boolean
  cashflow: MonthlyCashflowPoint[]
  classEnrollment: ClassEnrollmentPoint[]
  staffByDept: CategoryBreakdownPoint[]
  facilitySummary: {
    booksCount: number
    borrowedCount: number
    transportStudents: number
    hostelStudents: number
    storeSalesCount: number
  }
}

const tooltipStyle: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: '0.5rem',
  fontSize: '0.75rem',
  color: 'var(--text-primary)',
}

export const OverviewAnalyticsTab = React.memo(function OverviewAnalyticsTab({
  isBn,
  cashflow,
  classEnrollment,
  staffByDept,
  facilitySummary,
}: OverviewAnalyticsTabProps) {
  const fmt = (n: number) => (isBn ? toBnNum(n) : n.toLocaleString())

  return (
    <div className="space-y-4">
      {/* Row 1: Cashflow + Class Enrollment */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {isBn ? '৬ মাসের আয় ও ব্যয় প্রবাহ' : '6-Month Cashflow (Income vs Expense)'}
            </h3>
            <span className="text-[0.6875rem] text-[var(--text-muted)]">
              {isBn ? 'টাকা (৳)' : 'Amount (৳)'}
            </span>
          </div>
          <div className="w-full h-64">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <BarChart data={cashflow}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                <Bar dataKey="income" name={isBn ? 'আয়' : 'Income'} fill="#22c55e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name={isBn ? 'খরচ' : 'Expense'} fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {isBn ? 'শ্রেণিভিত্তিক শিক্ষার্থী ও জেন্ডার' : 'Enrollment & Gender by Class'}
            </h3>
            <span className="text-[0.6875rem] text-[var(--text-muted)]">
              {isBn ? 'সক্রিয় শিক্ষার্থী' : 'Active students'}
            </span>
          </div>
          {classEnrollment.length > 0 ? (
            <div className="w-full h-64">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <BarChart data={classEnrollment}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                  <Bar dataKey="male" stackId="a" name={isBn ? 'ছাত্র' : 'Male'} fill="#6366f1" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="female" stackId="a" name={isBn ? 'ছাত্রী' : 'Female'} fill="#14b8a6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-xs text-[var(--text-muted)]">
              {isBn ? 'কোনো ভর্তি তথ্য পাওয়া যায়নি' : 'No student enrollment data found'}
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Staff by Department + Campus Facilities Utilization */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs min-w-0">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            {isBn ? 'বিভাগভিত্তিক শিক্ষক ও স্টাফ' : 'Staff by Department'}
          </h3>
          {staffByDept.length > 0 ? (
            <div className="w-full h-52">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <PieChart>
                  <Pie data={staffByDept} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={42} outerRadius={70} paddingAngle={3}>
                    {staffByDept.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '0.6875rem' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-52 flex items-center justify-center text-xs text-[var(--text-muted)]">
              {isBn ? 'কোনো স্টাফ তথ্য নেই' : 'No active staff records'}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs min-w-0">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            {isBn ? 'প্রতিষ্ঠানিক সেবা ও ব্যবহার' : 'Campus Facilities & Operations Snapshot'}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              {
                icon: <BookOpen size={16} />,
                color: 'var(--brand)',
                label: isBn ? 'লাইব্রেরি বই' : 'Library Books',
                value: fmt(facilitySummary.booksCount),
                sub: `${fmt(facilitySummary.borrowedCount)} ${isBn ? 'ধার নেওয়া' : 'borrowed'}`,
              },
              {
                icon: <Bus size={16} />,
                color: 'var(--teal)',
                label: isBn ? 'পরিবহন সুবিধা' : 'Transport Riders',
                value: fmt(facilitySummary.transportStudents),
                sub: isBn ? 'নিবন্ধিত শিক্ষার্থী' : 'Assigned students',
              },
              {
                icon: <Building2 size={16} />,
                color: 'var(--purple)',
                label: isBn ? 'হোস্টেল আবাসিক' : 'Hostel Residents',
                value: fmt(facilitySummary.hostelStudents),
                sub: isBn ? 'সক্রিয় বরাদ্দ' : 'Active beds',
              },
              {
                icon: <ShoppingBag size={16} />,
                color: 'var(--amber)',
                label: isBn ? 'স্টোর লেনদেন' : 'Store Orders',
                value: fmt(facilitySummary.storeSalesCount),
                sub: isBn ? 'মোট বিক্রয় সংখ্যা' : 'Total sales',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[0.6875rem] font-medium text-[var(--text-secondary)] truncate">
                    {item.label}
                  </span>
                  <span style={{ color: item.color }}>{item.icon}</span>
                </div>
                <div className="text-2xl font-extrabold text-[var(--text-primary)] tabular-nums leading-none">
                  {item.value}
                </div>
                <div className="text-[0.6875rem] text-[var(--text-muted)]">{item.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
})
