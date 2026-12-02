export type AnalyticsTab = 'overview' | 'attendance' | 'academics' | 'finance'

export type DatePreset = '7d' | '30d' | 'month' | 'year'

export interface MonthlyCashflowPoint {
  monthKey: string
  label: string
  income: number
  expenses: number
  net: number
}

export interface ClassEnrollmentPoint {
  name: string
  students: number
  male: number
  female: number
}

export interface AttendanceTrendPoint {
  date: string
  label: string
  present: number
  absent: number
  onLeave: number
  rate: number
}

export interface ClassAttendanceRow {
  className: string
  totalStudents: number
  presentMarks: number
  absentMarks: number
  leaveMarks: number
  rate: number
}

export interface GradeDistributionPoint {
  grade: string
  count: number
  color: string
}

export interface SubjectPerformanceRow {
  subjectId: string
  subjectName: string
  evaluatedCount: number
  avgMarks: number
  avgFull: number
  avgPct: number
  passRate: number
  highest: number
}

export interface CategoryBreakdownPoint {
  name: string
  value: number
  color: string
}
