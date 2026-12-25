import React from 'react'
import {
  CalendarCheck,
  BookOpen,
  Calendar,
  CreditCard,
  CheckCircle2,
} from 'lucide-react'
import type { StudentDayRoutine } from '../../types'

interface OverviewKpiCardsProps {
  attendanceRate: string
  todayRoutine?: StudentDayRoutine
  pendingHomeworkCount: number
  totalDue: number
  onNavigateTab: (tab: any) => void
  isBn: boolean
}

export const OverviewKpiCards = React.memo(function OverviewKpiCards({
  attendanceRate,
  todayRoutine,
  pendingHomeworkCount,
  totalDue,
  onNavigateTab,
  isBn,
}: OverviewKpiCardsProps) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {/* Attendance */}
      <div
        onClick={() => onNavigateTab('attendance')}
        className="dash-card p-4 cursor-pointer"
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-[var(--text-secondary)] font-medium">
            {isBn ? 'উপস্থিতির হার' : 'Attendance Rate'}
          </span>
          <div className="w-8 h-8 rounded-[0.375rem] text-[var(--brand)] flex items-center justify-center">
            <CalendarCheck size={16} />
          </div>
        </div>
        <div className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] tabular-nums">{attendanceRate}</div>
        <p className="text-[0.6875rem] text-[var(--text-secondary)] mt-1 flex items-center gap-1 font-medium">
          <CheckCircle2 size={12} className="text-[var(--brand)]" />
          <span>{isBn ? 'নিয়মিত উপস্থিতি' : 'Active Attendance'}</span>
        </p>
      </div>

      {/* Today's Classes */}
      <div
        onClick={() => onNavigateTab('routine')}
        className="dash-card p-4 cursor-pointer"
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-[var(--text-secondary)] font-medium">
            {isBn ? 'আজকের ক্লাস' : "Today's Classes"}
          </span>
          <div className="w-8 h-8 rounded-[0.375rem] text-[var(--brand)] flex items-center justify-center">
            <Calendar size={16} />
          </div>
        </div>
        <div className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] tabular-nums">
          {todayRoutine?.isWeekend ? (isBn ? 'ছুটি' : 'Holiday') : todayRoutine?.periods?.length || 0}
        </div>
        <p className="text-[0.6875rem] text-[var(--text-secondary)] mt-1 truncate">
          {todayRoutine?.isWeekend
            ? (isBn ? 'আজ সাপ্তাহিক ছুটি' : 'Weekly Holiday')
            : `${isBn ? todayRoutine?.dayNameBn : todayRoutine?.dayNameEn} • ${isBn ? 'রুটিন দেখুন' : 'View Timetable'}`}
        </p>
      </div>

      {/* Pending Homework */}
      <div
        onClick={() => onNavigateTab('homework')}
        className="dash-card p-4 cursor-pointer"
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-[var(--text-secondary)] font-medium">
            {isBn ? 'বাকি হোমওয়ার্ক' : 'Pending Tasks'}
          </span>
          <div className="w-8 h-8 rounded-[0.375rem] text-[var(--brand)] flex items-center justify-center">
            <BookOpen size={16} />
          </div>
        </div>
        <div className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] tabular-nums">
          {pendingHomeworkCount}
        </div>
        <p className="text-[0.6875rem] text-[var(--text-secondary)] mt-1 font-medium">
          {pendingHomeworkCount > 0
            ? (isBn ? 'জমা দেওয়া বাকি' : 'Needs Submission')
            : (isBn ? 'সব কাজ সম্পন্ন' : 'All Tasks Done')}
        </p>
      </div>

      {/* Due Fees */}
      <div
        onClick={() => onNavigateTab('fees')}
        className="dash-card p-4 cursor-pointer"
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-[var(--text-secondary)] font-medium">
            {isBn ? 'মোট বকেয়া ফি' : 'Outstanding Fees'}
          </span>
          <div className="w-8 h-8 rounded-[0.375rem] text-[var(--brand)] flex items-center justify-center">
            <CreditCard size={16} />
          </div>
        </div>
        <div className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] tabular-nums">
          ৳{totalDue.toLocaleString()}
        </div>
        <p className="text-[0.6875rem] text-[var(--text-secondary)] mt-1 font-medium truncate">
          {totalDue > 0 ? (isBn ? 'অনলাইন পেমেন্ট করুন' : 'Pay Online Now') : (isBn ? 'কোনো বকেয়া নেই' : 'Clear Balance')}
        </p>
      </div>
    </div>
  )
})
