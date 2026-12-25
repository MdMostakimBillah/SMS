import type { ReactNode } from 'react'
import { StatCard } from '@/components/shared/StatCard'

interface StatsRowProps {
  stats: {
    label: string
    value: number
    icon: ReactNode
    color?: string
  }[]
}

export function StatsRow({ stats }: StatsRowProps) {
  return (
    <div className="grid grid-cols-3 gap-2.5 mb-4">
      {stats.map((s, i) => (
        <StatCard key={i} label={s.label} value={s.value} icon={s.icon} />
      ))}
    </div>
  )
}
