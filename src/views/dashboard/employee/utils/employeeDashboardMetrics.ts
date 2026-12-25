import type { DayAttendance, AttendanceStatus } from '@/store/attendanceStore'
import type { Teacher, Subject } from '@/pages/teachers/types'
import type { ClassInfo, ClassRoutine, RoutineSlot } from '@/store/classStore'
import type { Assignment } from '@/store/assignmentStore'
import type {
  HomeworkRecord,
  DailyReport,
  IncrementRecord,
  BonusRecord,
  PromotionRecord,
  HRRecommendation,
} from '@/store/hrStore'

export type AttendancePeriod = '7d' | 'month' | '30d'

export interface EmployeeDailyPoint {
  date: string
  label: string
  status: AttendanceStatus | 'holiday' | 'unmarked'
  statusLabel: string
  isLate: boolean
  checkIn: string
  checkOut: string
  onTimeVal: number
  lateVal: number
  absentVal: number
  leaveVal: number
  score: number
}

export interface EmployeeAttendanceLog {
  date: string
  status: AttendanceStatus
  isLate: boolean
  checkIn: string
  checkOut: string
  method: string
  note?: string
}

export interface EmployeeMonthlyAttPoint {
  month: string
  label: string
  rate: number
  present: number
  absent: number
  leave: number
}

export interface EmployeeAttendanceMetrics {
  presentDays: number
  onTimeDays: number
  lateDays: number
  absentDays: number
  leaveDays: number
  totalWorkingDays: number
  attendanceRate: number
  punctualityRate: number
  dailySeries: EmployeeDailyPoint[]
  monthlyTrend: EmployeeMonthlyAttPoint[]
  statusBreakdown: Array<{ name: string; value: number; color: string }>
  recentLogs: EmployeeAttendanceLog[]
}

export interface EmployeeRoutineItem {
  dayIdx: number
  dayLabel: string
  periodNumber: number
  timeRange: string
  className: string
  sectionName: string
  subjectName: string
}

export interface EmployeePerformanceMetrics {
  attendanceRate: number
  hwRate: number
  repRate: number
  avgStudentScore: number
  compositeScore: number
  totalWeeklyClasses: number
  submittedHwCount: number
  submittedReportsCount: number
  breakdownBars: Array<{ key: string; label: string; value: number; color: string }>
  weeklyClasses: EmployeeRoutineItem[]
  increments: IncrementRecord[]
  bonuses: BonusRecord[]
  promotions: PromotionRecord[]
  recommendations: HRRecommendation[]
}

const ROUTINE_DAY_NAMES = [
  { en: 'Saturday', bn: 'শনিবার' },
  { en: 'Sunday', bn: 'রবিবার' },
  { en: 'Monday', bn: 'সোমবার' },
  { en: 'Tuesday', bn: 'মঙ্গলবার' },
  { en: 'Wednesday', bn: 'বুধবার' },
  { en: 'Thursday', bn: 'বৃহস্পতিবার' },
  { en: 'Friday', bn: 'শুক্রবার' },
]

function toIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function parseMinutes(timeStr?: string): number | null {
  if (!timeStr) return null
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

function isAfterShiftStart(checkIn?: string, shiftInTime?: string): boolean {
  const inMin = parseMinutes(checkIn)
  const expectedMin = parseMinutes(shiftInTime)
  if (inMin === null || expectedMin === null) return false
  // 10-minute grace window
  return inMin > expectedMin + 10
}

export function computeEmployeeAttendanceMetrics(params: {
  employeeId: string
  shiftInTime?: string
  attendance: Record<string, Record<string, DayAttendance>>
  period: AttendancePeriod
  isBn: boolean
  now?: Date
}): EmployeeAttendanceMetrics {
  const { employeeId, shiftInTime, attendance, period, isBn, now = new Date() } = params
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let start: Date

  if (period === '7d') {
    start = new Date(end)
    start.setDate(end.getDate() - 6)
  } else if (period === 'month') {
    start = new Date(end.getFullYear(), end.getMonth(), 1)
  } else {
    start = new Date(end)
    start.setDate(end.getDate() - 29)
  }

  let presentDays = 0
  let onTimeDays = 0
  let lateDays = 0
  let absentDays = 0
  let leaveDays = 0
  let totalWorkingDays = 0
  const dailySeries: EmployeeDailyPoint[] = []

  const cursor = new Date(start)
  while (cursor <= end) {
    const dateStr = toIsoDate(cursor)
    const isWeeklyHoliday = cursor.getDay() === 5 // Friday in BD
    const rec = employeeId ? attendance[dateStr]?.[employeeId] : undefined
    const label = cursor.toLocaleDateString(isBn ? 'bn-BD' : 'en-US', { day: 'numeric', month: 'short' })

    if (isWeeklyHoliday && !rec) {
      dailySeries.push({
        date: dateStr,
        label,
        status: 'holiday',
        statusLabel: isBn ? 'সাপ্তাহিক ছুটি' : 'Holiday',
        isLate: false,
        checkIn: '-',
        checkOut: '-',
        onTimeVal: 0,
        lateVal: 0,
        absentVal: 0,
        leaveVal: 0,
        score: 0,
      })
      cursor.setDate(cursor.getDate() + 1)
      continue
    }

    totalWorkingDays++
    const inPunch = rec?.punches?.find((p) => p.type === 'in') || rec?.punches?.[0]
    const outPunch = [...(rec?.punches || [])].reverse().find((p) => p.type === 'out')
    const checkIn = inPunch?.time || '-'
    const checkOut = outPunch?.time || '-'

    if (rec?.status === 'present') {
      presentDays++
      const late = isAfterShiftStart(inPunch?.time, shiftInTime)
      if (late) lateDays++
      else onTimeDays++

      dailySeries.push({
        date: dateStr,
        label,
        status: 'present',
        statusLabel: late ? (isBn ? 'বিলম্বে উপস্থিত' : 'Late') : (isBn ? 'উপস্থিত' : 'Present'),
        isLate: late,
        checkIn,
        checkOut,
        onTimeVal: late ? 0 : 1,
        lateVal: late ? 1 : 0,
        absentVal: 0,
        leaveVal: 0,
        score: late ? 80 : 100,
      })
    } else if (rec?.status === 'absent') {
      absentDays++
      dailySeries.push({
        date: dateStr,
        label,
        status: 'absent',
        statusLabel: isBn ? 'অনুপস্থিত' : 'Absent',
        isLate: false,
        checkIn: '-',
        checkOut: '-',
        onTimeVal: 0,
        lateVal: 0,
        absentVal: 1,
        leaveVal: 0,
        score: 0,
      })
    } else if (rec?.status === 'on-leave') {
      leaveDays++
      dailySeries.push({
        date: dateStr,
        label,
        status: 'on-leave',
        statusLabel: isBn ? 'ছুটিতে' : 'On Leave',
        isLate: false,
        checkIn: '-',
        checkOut: '-',
        onTimeVal: 0,
        lateVal: 0,
        absentVal: 0,
        leaveVal: 1,
        score: 50,
      })
    } else {
      dailySeries.push({
        date: dateStr,
        label,
        status: 'unmarked',
        statusLabel: isBn ? 'চিহ্নিত নয়' : 'Unmarked',
        isLate: false,
        checkIn: '-',
        checkOut: '-',
        onTimeVal: 0,
        lateVal: 0,
        absentVal: 0,
        leaveVal: 0,
        score: 0,
      })
    }

    cursor.setDate(cursor.getDate() + 1)
  }

  const markedTotal = presentDays + absentDays + leaveDays
  const denominator = markedTotal > 0 ? markedTotal : totalWorkingDays
  const attendanceRate = denominator > 0 ? Math.round((presentDays / denominator) * 100) : 0
  const punctualityRate = presentDays > 0 ? Math.round((onTimeDays / presentDays) * 100) : 0

  // Last 6 months trend for this specific employee
  const monthlyTrend: EmployeeMonthlyAttPoint[] = []
  for (let offset = 5; offset >= 0; offset--) {
    const mDate = new Date(now.getFullYear(), now.getMonth() - offset, 1)
    const monthKey = `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, '0')}`
    const monthLabel = mDate.toLocaleDateString(isBn ? 'bn-BD' : 'en-US', { month: 'short' })
    let mPresent = 0
    let mAbsent = 0
    let mLeave = 0

    for (const [ds, dayMap] of Object.entries(attendance)) {
      if (!ds.startsWith(monthKey)) continue
      const rec = employeeId ? dayMap[employeeId] : undefined
      if (!rec) continue
      if (rec.status === 'present') mPresent++
      else if (rec.status === 'absent') mAbsent++
      else if (rec.status === 'on-leave') mLeave++
    }
    const mTotal = mPresent + mAbsent + mLeave
    const rate = mTotal > 0 ? Math.round((mPresent / mTotal) * 100) : 0
    monthlyTrend.push({
      month: monthKey,
      label: monthLabel,
      rate,
      present: mPresent,
      absent: mAbsent,
      leave: mLeave,
    })
  }

  // Recent marked attendance logs (latest 15)
  const recentLogs: EmployeeAttendanceLog[] = Object.entries(attendance)
    .filter(([, dayMap]) => Boolean(employeeId && dayMap[employeeId]))
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 15)
    .map(([date, dayMap]) => {
      const rec = dayMap[employeeId]!
      const inPunch = rec.punches?.find((p) => p.type === 'in') || rec.punches?.[0]
      const outPunch = [...(rec.punches || [])].reverse().find((p) => p.type === 'out')
      return {
        date,
        status: rec.status,
        isLate: rec.status === 'present' && isAfterShiftStart(inPunch?.time, shiftInTime),
        checkIn: inPunch?.time || '-',
        checkOut: outPunch?.time || '-',
        method: inPunch?.method || 'manual',
        note: rec.note,
      }
    })

  const statusBreakdown = [
    { name: isBn ? 'সময়মতো উপস্থিত' : 'On Time', value: onTimeDays, color: '#10b981' },
    { name: isBn ? 'বিলম্বে উপস্থিত' : 'Late', value: lateDays, color: '#f59e0b' },
    { name: isBn ? 'অনুপস্থিত' : 'Absent', value: absentDays, color: '#ef4444' },
    { name: isBn ? 'ছুটিতে' : 'On Leave', value: leaveDays, color: '#6366f1' },
  ].filter((item) => item.value > 0)

  return {
    presentDays,
    onTimeDays,
    lateDays,
    absentDays,
    leaveDays,
    totalWorkingDays,
    attendanceRate,
    punctualityRate,
    dailySeries,
    monthlyTrend,
    statusBreakdown,
    recentLogs,
  }
}

export function computeEmployeePerformanceMetrics(params: {
  employeeId: string
  teacher?: Teacher
  attendanceRate: number
  routines: ClassRoutine[]
  classes: ClassInfo[]
  subjects: Subject[]
  assignments: Assignment[]
  homeworkRecords: HomeworkRecord[]
  dailyReports: DailyReport[]
  increments: IncrementRecord[]
  bonuses: BonusRecord[]
  promotions: PromotionRecord[]
  recommendations: HRRecommendation[]
  isBn: boolean
}): EmployeePerformanceMetrics {
  const {
    employeeId,
    attendanceRate,
    routines,
    classes,
    subjects,
    assignments,
    homeworkRecords,
    dailyReports,
    increments,
    bonuses,
    promotions,
    recommendations,
    isBn,
  } = params

  const classMap = new Map(classes.map((c) => [c.id, c]))
  const subjectMap = new Map(subjects.map((s) => [s.id, s]))

  // Collect weekly classes taught by this teacher
  const weeklyClasses: EmployeeRoutineItem[] = []
  routines.forEach((routine) => {
    const cls = classMap.get(routine.classId)
    const className = cls ? (isBn ? cls.nameBn || cls.name : cls.name) : routine.classId
    const section = cls?.sections?.find((s) => s.id === routine.sectionId)
    const sectionName = section?.name || routine.sectionId || ''

    ;(routine.periods || []).forEach((daySlots: RoutineSlot[], dayIdx: number) => {
      ;(daySlots || []).forEach((slot: RoutineSlot & { periodNumber?: number; startTime?: string; endTime?: string }, slotIdx: number) => {
        if (slot.teacherId !== employeeId) return
        const sub = subjectMap.get(slot.subjectId)
        const subjectName = sub ? (isBn ? sub.nameBn || sub.name : sub.name) : slot.subjectId
        const dayInfo = ROUTINE_DAY_NAMES[dayIdx] || { en: `Day ${dayIdx + 1}`, bn: `দিন ${dayIdx + 1}` }
        const periodNumber = slot.periodNumber ?? slotIdx + 1
        weeklyClasses.push({
          dayIdx,
          dayLabel: isBn ? dayInfo.bn : dayInfo.en,
          periodNumber,
          timeRange: slot.startTime && slot.endTime ? `${slot.startTime} - ${slot.endTime}` : `#${periodNumber}`,
          className,
          sectionName,
          subjectName,
        })
      })
    })
  })
  weeklyClasses.sort((a, b) => a.dayIdx - b.dayIdx || a.periodNumber - b.periodNumber)

  // Homework / assignment activity
  const teacherAssignments = assignments.filter((a) => a.teacherId === employeeId)
  const teacherHwRecords = homeworkRecords.filter((h) => h.teacherId === employeeId)
  const submittedHwCount =
    teacherAssignments.filter((a) => a.status === 'active').length +
    teacherHwRecords.filter((h) => h.submitted).length
  const expectedHwTarget = Math.max(weeklyClasses.length, teacherAssignments.length + teacherHwRecords.length)
  const hwRate = expectedHwTarget > 0 ? Math.min(100, Math.round((submittedHwCount / expectedHwTarget) * 100)) : 0

  // Daily reports & average score
  const empReports = dailyReports.filter((r) => r.teacherId === employeeId)
  const submittedReportsCount = empReports.filter((r) => r.submitted).length
  const repRate = empReports.length > 0 ? Math.round((submittedReportsCount / empReports.length) * 100) : 0
  const scoredReports = empReports.filter((r) => r.submitted && r.avgScore > 0)
  const avgStudentScore =
    scoredReports.length > 0
      ? Math.round(scoredReports.reduce((sum, r) => sum + r.avgScore, 0) / scoredReports.length)
      : 0

  // Composite score combines active dimensions cleanly
  const activeMetrics = [
    { val: attendanceRate, weight: 0.4, active: true },
    { val: hwRate, weight: 0.25, active: expectedHwTarget > 0 },
    { val: repRate, weight: 0.2, active: empReports.length > 0 },
    { val: avgStudentScore, weight: 0.15, active: scoredReports.length > 0 },
  ].filter((m) => m.active)

  const totalWeight = activeMetrics.reduce((s, m) => s + m.weight, 0)
  const compositeScore =
    totalWeight > 0
      ? Math.round(activeMetrics.reduce((s, m) => s + m.val * (m.weight / totalWeight), 0))
      : attendanceRate

  const breakdownBars = [
    { key: 'attendance', label: isBn ? 'উপস্থিতি' : 'Attendance', value: attendanceRate, color: '#6366f1' },
    { key: 'homework', label: isBn ? 'হোমওয়ার্ক' : 'Homework', value: hwRate, color: '#10b981' },
    { key: 'reports', label: isBn ? 'রিপোর্ট' : 'Daily Reports', value: repRate, color: '#f59e0b' },
    { key: 'evaluation', label: isBn ? 'মূল্যায়ন' : 'Class Avg', value: avgStudentScore, color: '#06b6d4' },
    { key: 'overall', label: isBn ? 'সামগ্রিক স্কোর' : 'Overall', value: compositeScore, color: '#8b5cf6' },
  ]

  return {
    attendanceRate,
    hwRate,
    repRate,
    avgStudentScore,
    compositeScore,
    totalWeeklyClasses: weeklyClasses.length,
    submittedHwCount,
    submittedReportsCount,
    breakdownBars,
    weeklyClasses,
    increments: increments.filter((i) => i.teacherId === employeeId),
    bonuses: bonuses.filter((b) => b.teacherId === employeeId),
    promotions: promotions.filter((p) => p.teacherId === employeeId),
    recommendations: recommendations.filter((r) => r.teacherId === employeeId),
  }
}
