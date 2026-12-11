import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useNavPath } from '@/hooks/useNavPath'
import { Users, GraduationCap, Wallet } from 'lucide-react'
import { KpiStatCard } from './KpiStatCard'

interface Props {
  isBn: boolean
  isMobile: boolean
  totalStudents: number
  approvedStudents: number
  maleStudents: number
  femaleStudents: number
  totalTeacherSalary: number
  canReadStudents: boolean
  canReadTeachers: boolean
  col4: string
  gap: string
}

export const StatsRow: React.FC<Props> = ({
  isBn,
  isMobile,
  totalStudents,
  approvedStudents,
  maleStudents,
  femaleStudents,
  totalTeacherSalary,
  canReadStudents,
  canReadTeachers,
  col4,
  gap,
}) => {
  const navigate = useNavigate()
  const nav = useNavPath()

  const statItems = [
    ...(canReadStudents
      ? [
          {
            label: isBn ? 'মোট ছাত্র' : 'Total Students',
            value: totalStudents,
            icon: <Users size={16} strokeWidth={1.5} />,
            path: '/students/all',
          },
          {
            label: isBn ? 'সক্রিয় ছাত্র' : 'Active Students',
            value: approvedStudents,
            icon: <GraduationCap size={16} strokeWidth={1.5} />,
            meta: totalStudents > 0 ? `${Math.round((approvedStudents / totalStudents) * 100)}%` : undefined,
            path: '/students/all',
          },
          {
            label: isBn ? 'ছাত্র (ছেলে/মেয়ে)' : 'M/F Students',
            value: `${maleStudents}/${femaleStudents}`,
            icon: <Users size={16} strokeWidth={1.5} />,
            path: '/students/all',
          },
        ]
      : []),
    ...(canReadTeachers
      ? [
          {
            label: isBn ? 'কর্মচারী বেতন' : 'Employee Salary',
            value: `৳${totalTeacherSalary.toLocaleString()}`,
            icon: <Wallet size={16} strokeWidth={1.5} />,
            path: '/payroll',
          },
        ]
      : []),
  ]

  if (statItems.length === 0) return null

  return (
    <div className="gsap-fade-up" style={{ display: 'grid', gridTemplateColumns: col4, gap }}>
      {statItems.map((s) => (
        <KpiStatCard
          key={s.label}
          label={s.label}
          value={s.value}
          icon={s.icon}
          meta={s.meta}
          isMobile={isMobile}
          onClick={() => navigate(nav(s.path))}
        />
      ))}
    </div>
  )
}
