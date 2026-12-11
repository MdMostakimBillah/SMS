import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useNavPath } from '@/hooks/useNavPath'
import { DollarSign, Wallet, CalendarDays, AlertTriangle } from 'lucide-react'
import { KpiStatCard } from './KpiStatCard'
import type { FinanceStatSummary } from '../types'

interface Props {
  isBn: boolean
  isMobile: boolean
  stats: FinanceStatSummary
  canReadFinance: boolean
  col4: string
  gap: string
}

export const FinanceCards: React.FC<Props> = ({
  isBn,
  isMobile,
  stats,
  canReadFinance,
  col4,
  gap,
}) => {
  const navigate = useNavigate()
  const nav = useNavPath()

  if (!canReadFinance) return null

  const items = [
    {
      label: isBn ? 'আজকের আয়' : "Today's Income",
      value: `৳${stats.todayIncome.toLocaleString()}`,
      icon: <DollarSign size={16} strokeWidth={1.5} />,
    },
    {
      label: isBn ? 'প্রত্যাশিত আয়' : 'Expected Income',
      value: `৳${stats.totalExpected.toLocaleString()}`,
      icon: <Wallet size={16} strokeWidth={1.5} />,
    },
    {
      label: isBn ? 'মাসের আয়' : 'Month Income',
      value: `৳${stats.monthIncome.toLocaleString()}`,
      icon: <CalendarDays size={16} strokeWidth={1.5} />,
    },
    {
      label: isBn ? 'মাসের বকেয়া' : 'Month Due',
      value: `৳${stats.monthDue.toLocaleString()}`,
      icon: <AlertTriangle size={16} strokeWidth={1.5} />,
      valueColor: stats.monthDue > 0 ? 'var(--red)' : undefined,
    },
  ]

  return (
    <div className="gsap-fade-up" style={{ display: 'grid', gridTemplateColumns: col4, gap }}>
      {items.map((s) => (
        <KpiStatCard
          key={s.label}
          label={s.label}
          value={s.value}
          icon={s.icon}
          valueColor={s.valueColor}
          isMobile={isMobile}
          onClick={() => navigate(nav('/finance'))}
        />
      ))}
    </div>
  )
}
