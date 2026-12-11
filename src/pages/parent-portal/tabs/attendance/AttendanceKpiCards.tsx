import React from 'react'
import {
  Calendar,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  TrendingUp,
} from 'lucide-react'
import { StatCard } from '@/components/shared/StatCard'

interface AttendanceKpiCardsProps {
  isBn: boolean
  workingDays?: number
  presentDays?: number
  absentDays?: number
  lateDays?: number
  leaveDays?: number
  attendanceRate?: string
}

export const AttendanceKpiCards = React.memo(function AttendanceKpiCards({
  isBn,
  workingDays = 0,
  presentDays = 0,
  absentDays = 0,
  lateDays = 0,
  leaveDays = 0,
  attendanceRate = '0.0%',
}: AttendanceKpiCardsProps) {
  const cards = [
    {
      icon: Calendar,
      label: isBn ? 'মোট কর্মদিবস' : 'Working Days',
      value: String(workingDays),
      color: 'var(--brand)',
    },
    {
      icon: CheckCircle2,
      label: isBn ? 'উপস্থিত দিন' : 'Present Days',
      value: String(presentDays),
      color: 'var(--brand)',
    },
    {
      icon: XCircle,
      label: isBn ? 'অনুপস্থিত' : 'Absent Days',
      value: String(absentDays),
      color: 'var(--brand)',
    },
    {
      icon: Clock,
      label: isBn ? 'দেরিতে প্রবেশ' : 'Late Days',
      value: String(lateDays),
      color: 'var(--brand)',
    },
    {
      icon: FileText,
      label: isBn ? 'ছুটি ভোগ' : 'Leave Days',
      value: String(leaveDays),
      color: 'var(--brand)',
    },
    {
      icon: TrendingUp,
      label: isBn ? 'উপস্থিতির হার' : 'Attendance Rate',
      value: attendanceRate,
      color: 'var(--brand)',
    },
  ]

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      {cards.map((card) => (
        <StatCard
          key={card.label}
          label={card.label}
          value={card.value}
          icon={<card.icon size={15} />}
        />
      ))}
    </div>
  )
})
