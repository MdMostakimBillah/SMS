import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useNavPath } from '@/hooks/useNavPath'
import {
  GraduationCap,
  Users,
  UserCheck,
  UserX,
  MessageSquare,
  Cake,
  Gift,
  CreditCard,
  AlertTriangle,
} from 'lucide-react'
import { BirthdayListModal } from '../modals/BirthdayListModal'
import { formatSoftwarePaymentDate } from '../hooks/useDashboardStats'
import { KpiStatCard } from './KpiStatCard'
import type {
  TeacherAttendanceTodaySummary,
  MessageStatSummary,
  BirthdayPersonItem,
  SubscriptionStatusSummary,
} from '../types'

interface Props {
  isBn: boolean
  isMobile: boolean
  isTablet: boolean
  section?: 'teachers' | 'engagement' | 'all'
  totalTeachers: number
  maleTeachers: number
  femaleTeachers: number
  teacherAttendanceToday: TeacherAttendanceTodaySummary
  messageStats: MessageStatSummary
  todayStudentBirthdays: BirthdayPersonItem[]
  todayTeacherBirthdays: BirthdayPersonItem[]
  softwareLastPaymentDate?: string | null
  subscriptionStatus?: SubscriptionStatusSummary
  canReadTeachers: boolean
  canReadAttendance: boolean
  canReadMessages: boolean
  canReadStudents: boolean
  canReadSettings?: boolean
  col4: string
  col3?: string
  gap: string
}

interface StatCardConfig {
  key: string
  label: string
  value: string | number
  icon: React.ReactNode
  valueColor?: string
  onClick: () => void
}

export const OverviewStatsCards: React.FC<Props> = ({
  isBn,
  isMobile,
  isTablet,
  section = 'all',
  totalTeachers,
  maleTeachers,
  femaleTeachers,
  teacherAttendanceToday,
  messageStats,
  todayStudentBirthdays,
  todayTeacherBirthdays,
  softwareLastPaymentDate,
  subscriptionStatus,
  canReadTeachers,
  canReadAttendance,
  canReadMessages,
  canReadStudents,
  canReadSettings,
  col4,
  col3,
  gap,
}) => {
  const navigate = useNavigate()
  const nav = useNavPath()
  const [birthdayModal, setBirthdayModal] = useState<{
    title: string
    list: BirthdayPersonItem[]
    listPath: string
  } | null>(null)

  const teacherCards: StatCardConfig[] =
    section === 'engagement'
      ? []
      : [
          ...(canReadTeachers
            ? [
                {
                  key: 'total-teachers',
                  label: isBn ? 'মোট শিক্ষক' : 'Total Teachers',
                  value: totalTeachers,
                  icon: <GraduationCap size={16} strokeWidth={1.5} />,
                  onClick: () => navigate(nav('/teachers')),
                },
                {
                  key: 'mf-teachers',
                  label: isBn ? 'শিক্ষক (পুরুষ/মহিলা)' : 'M/F Teachers',
                  value: `${maleTeachers}/${femaleTeachers}`,
                  icon: <Users size={16} strokeWidth={1.5} />,
                  onClick: () => navigate(nav('/teachers')),
                },
              ]
            : []),
          ...(canReadAttendance || canReadTeachers
            ? [
                {
                  key: 'present-teachers-today',
                  label: isBn ? 'আজ উপস্থিত শিক্ষক' : 'Present Teachers Today',
                  value: teacherAttendanceToday.present,
                  icon: <UserCheck size={16} strokeWidth={1.5} />,
                  onClick: () => navigate(nav('/attendance')),
                },
                {
                  key: 'absent-teachers-today',
                  label: isBn ? 'আজ অনুপস্থিত শিক্ষক' : 'Absent Teachers Today',
                  value: teacherAttendanceToday.absent,
                  icon: <UserX size={16} strokeWidth={1.5} />,
                  valueColor: teacherAttendanceToday.absent > 0 ? 'var(--red)' : undefined,
                  onClick: () => navigate(nav('/attendance')),
                },
              ]
            : []),
        ]

  const engagementCards: StatCardConfig[] =
    section === 'teachers'
      ? []
      : [
          ...(canReadMessages
            ? [
                {
                  key: 'message-quantity',
                  label: isBn ? 'মোট বার্তা' : 'Messages Quantity',
                  value: messageStats.totalMessages,
                  icon: <MessageSquare size={16} strokeWidth={1.5} />,
                  onClick: () => navigate(nav('/messages')),
                },
              ]
            : []),
          ...(canReadStudents
            ? [
                {
                  key: 'student-birthdays-today',
                  label: isBn ? 'আজ ছাত্রদের জন্মদিন' : 'Student Birthdays Today',
                  value: todayStudentBirthdays.length,
                  icon: <Cake size={16} strokeWidth={1.5} />,
                  onClick: () => {
                    if (todayStudentBirthdays.length > 0) {
                      setBirthdayModal({
                        title: isBn ? 'আজ যেসব শিক্ষার্থীর জন্মদিন' : "Today's Student Birthdays",
                        list: todayStudentBirthdays,
                        listPath: '/students/all',
                      })
                    } else {
                      navigate(nav('/students/all'))
                    }
                  },
                },
              ]
            : []),
          ...(canReadTeachers
            ? [
                {
                  key: 'teacher-birthdays-today',
                  label: isBn ? 'আজ শিক্ষকদের জন্মদিন' : 'Teacher Birthdays Today',
                  value: todayTeacherBirthdays.length,
                  icon: <Gift size={16} strokeWidth={1.5} />,
                  onClick: () => {
                    if (todayTeacherBirthdays.length > 0) {
                      setBirthdayModal({
                        title: isBn ? 'আজ যেসব শিক্ষকের জন্মদিন' : "Today's Teacher Birthdays",
                        list: todayTeacherBirthdays,
                        listPath: '/teachers',
                      })
                    } else {
                      navigate(nav('/teachers'))
                    }
                  },
                },
              ]
            : []),
          ...(canReadSettings !== false
            ? [
                {
                  key: 'software-last-payment-date',
                  label: isBn ? 'পরবর্তী পেমেন্ট বাকি' : 'Next Payment Due',
                  value:
                    subscriptionStatus?.formattedValue ||
                    formatSoftwarePaymentDate(softwareLastPaymentDate, isBn),
                  icon: subscriptionStatus?.isSuspended ? (
                    <AlertTriangle size={16} strokeWidth={1.5} />
                  ) : (
                    <CreditCard size={16} strokeWidth={1.5} />
                  ),
                  valueColor: subscriptionStatus?.isExpired || subscriptionStatus?.isSuspended ? 'var(--red)' : undefined,
                  onClick: () => navigate(nav('/settings?panel=subscription-payment')),
                },
              ]
            : []),
        ]

  const renderCard = (s: StatCardConfig) => (
    <KpiStatCard
      key={s.key}
      label={s.label}
      value={s.value}
      icon={s.icon}
      valueColor={s.valueColor}
      isMobile={isMobile}
      onClick={s.onClick}
    />
  )

  if (teacherCards.length === 0 && engagementCards.length === 0) return null

  const teacherCols =
    teacherCards.length < 4 && !isMobile && !isTablet
      ? `repeat(${teacherCards.length}, 1fr)`
      : col4
  const engagementCols =
    engagementCards.length < 4 && !isMobile && !isTablet
      ? col3 || `repeat(${engagementCards.length}, 1fr)`
      : col4

  return (
    <>
      {teacherCards.length > 0 && (
        <div
          className="gsap-fade-up"
          style={{ display: 'grid', gridTemplateColumns: teacherCols, gap }}
        >
          {teacherCards.map(renderCard)}
        </div>
      )}

      {engagementCards.length > 0 && (
        <div
          className="gsap-fade-up"
          style={{ display: 'grid', gridTemplateColumns: engagementCols, gap }}
        >
          {engagementCards.map(renderCard)}
        </div>
      )}

      {birthdayModal && (
        <BirthdayListModal
          isBn={isBn}
          title={birthdayModal.title}
          list={birthdayModal.list}
          onClose={() => setBirthdayModal(null)}
          onViewDirectory={() => {
            const target = birthdayModal.listPath
            setBirthdayModal(null)
            navigate(nav(target))
          }}
          onSendWishes={() => {
            setBirthdayModal(null)
            navigate(nav('/messages'))
          }}
        />
      )}
    </>
  )
}
