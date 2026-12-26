import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createNamespacedStorage, registerStoreReset, registerStoreLoad, getSlug } from '@/lib/storage'
import { markExplicitUserDelete, isRecentExplicitDelete } from '@/lib/vault/bridge'
import { examsApi } from '@/lib/api'

// ─── Types ───

export type ExamType = 'semester-1' | 'semester-2' | 'annual' | 'midterm' | 'final' | 'custom'

export interface ExamConfig {
  id: string
  name: string
  nameBn: string
  type: ExamType
  session: string
  startDate: string
  endDate: string
  isActive: boolean
  isPublished: boolean
  publishedAt: string | null
  publishedClasses: string[]
  createdAt: string
}

export interface SubExam {
  id: string
  name: string
  nameBn: string
  fullMarks: number
  passMarks: number
}

export interface SubjectMarkConfig {
  id: string
  examId: string
  classId: string
  subjectId: string
  fullMarks: number
  passMarks: number
  subExams: SubExam[]
}

export interface StudentMark {
  id: string
  examId: string
  studentId: string
  subjectId: string
  classId: string
  sectionId: string
  subExamMarks: Record<string, number>
  totalMarks: number
  grade: string
  enteredAt: string
  updatedAt: string
}

// ─── Step 2: Schedule & Routine ───

export interface ExamRoutine {
  id: string
  examId: string
  classId: string
  sectionId: string
  subjectId: string
  date: string
  startTime: string
  endTime: string
  roomNo: string
  status: 'upcoming' | 'in-progress' | 'completed'
  createdAt: string
}

// ─── Step 3: Room & Seat ───

export interface ExamRoom {
  id: string
  roomNo: string
  roomName: string
  capacity: number
  building: string
  floor: string
  isActive: boolean
}

export interface ExamSeatPlan {
  id: string
  examId: string
  roomId: string
  studentId: string
  classId: string
  sectionId: string
  seatNo: number
  roll: string
  assignedAt: string
}

export interface InvigilatorAssignment {
  id: string
  examId: string
  teacherId: string
  date: string
  shift: 'morning' | 'afternoon'
  /** 'room' = room/hall wise, 'class' = class/section wise */
  assignType: 'room' | 'class'
  /** Room ID (when assignType === 'room') */
  roomId: string
  /** Class section key like "8-A" (when assignType === 'class') */
  classSection: string
}

export interface ExamAttendance {
  id: string
  examId: string
  studentId: string
  classId: string
  sectionId: string
  date: string
  shift: 'morning' | 'afternoon'
  status: 'present' | 'absent' | 'late'
  scannedBy: string
  scannedAt: string
}

// ─── Step 4: OMR ───

export interface OMRConfig {
  id: string
  examId: string
  subjectId: string
  totalQuestions: number
  correctMark: number
  negativeMark: number
  optionCount: number
  sheetFormat: 'A' | 'B' | 'C' | 'D'
  createdAt: string
}

// ─── Step 7: Extra Marks ───

export interface ExtraMarkEntry {
  id: string
  examId: string
  studentId: string
  classId: string
  sectionId: string
  typeId: string
  marks: number
  maxMarks: number
  note: string
  createdAt: string
}

export interface ExtraMarkType {
  id: string
  name: string
  nameBn: string
  icon: string
  color: string
  defaultMaxMarks: number
  percentage: number
  isActive: boolean
}

// ─── Mark Adjustment (attendance-based) ───

export interface MarkAdjustment {
  id: string
  examId: string
  studentId: string
  classId: string
  sectionId: string
  totalDays: number
  presentDays: number
  attendancePct: number
  adjustmentMarks: number
  note: string
  createdAt: string
}

// ─── Step 9: Marksheet ───

export interface MarksheetConfig {
  id: string
  name: string
  nameBn: string
  examId: string
  sessionId: string
  headSubjectId: string
  workingDays: number
  schoolName: string
  schoolNameBn: string
  schoolAddress: string
  logo: string
  footer: string
  footerBn: string
  isPublished: boolean
  createdAt: string
}

// ─── Step 5: General Ability ───

export interface GeneralAbilityConfig {
  id: string
  examId: string
  name: string
  nameBn: string
  maxMarks: number
  description: string
}

// ─── Step 10: Grade Scale ───

export interface GradeScale {
  id: string
  name: string
  nameBn: string
  isActive: boolean
  grades: { grade: string; minPct: number; gpa: number; color: string }[]
}

// ─── Step 11: Working Days ───

export interface WorkingDaysConfig {
  id: string
  examId: string
  totalWorkingDays: number
  classId: string
}

// ─── Step 12: Student Promotion ───

export interface StudentPromotion {
  id: string
  examId: string
  studentId: string
  fromClass: string
  fromSection: string
  toClass: string
  toSection: string
  status: 'eligible' | 'promoted' | 'not-eligible' | 'detained'
  totalMarks: number
  obtainedMarks: number
  percentage: number
  grade: string
  promotedAt: string
  promotedBy: string
}

// ─── Step 13: Cumulative Marksheet ───

export interface CumulativeMarksheet {
  id: string
  name: string
  nameBn: string
  examIds: string[]
  sessionId: string
  classId: string
  isPublished: boolean
  createdAt: string
}

// ─── Step 14: Marks Entry Status ───

export interface MarksEntryStatus {
  id: string
  examId: string
  classId: string
  sectionId: string
  subjectId: string
  teacherId: string
  status: 'pending' | 'in-progress' | 'completed' | 'locked'
  totalStudents: number
  enteredCount: number
  lockedAt: string | null
}

// ─── OMR Template ───

export interface OMRTemplate {
  id: string
  name: string
  nameBn: string
  examId: string
  classId: string
  subjectId: string
  totalCopy: number
  // ── Institution ──
  institutionName: string
  institutionNameBn: string
  institutionAddress: string
  sessionName: string
  className: string
  classNameBn: string
  examName: string
  examNameBn: string
  subjectName: string
  subjectNameBn: string
  groupName: string
  groupNameBn: string
  sectionName: string
  themeColor: string
  serialNumber: string
  paperSize: 'A4' | 'Legal' | 'Letter'
  sheetFormat: 'A' | 'B' | 'C' | 'D'
  totalQuestions: number
  optionCount: number
  correctMark: number
  negativeMark: number
  subjects: { name: string; nameBn: string }[]
  // ── Student Info ──
  showStudentName: boolean
  showRollNo: boolean
  showStudentId: boolean
  showRegistrationNo: boolean
  showClass: boolean
  showSection: boolean
  showGroup: boolean
  showExamName: boolean
  showSubjectName: boolean
  showSubjectCode: boolean
  showSetCode: boolean
  showDate: boolean
  showStudentSignature: boolean
  showStudentPhoto: boolean
  // ── Identification ──
  showQRCode: boolean
  showBarcode: boolean
  showSerialNumber: boolean
  showSecurityCode: boolean
  showVerificationCode: boolean
  // ── Examination ──
  showTeacherCode: boolean
  showInvigilatorCode: boolean
  showRoomNumber: boolean
  showSeatNumber: boolean
  showAdditionalPaper: boolean
  showPresentAbsent: boolean
  showExaminerRemarks: boolean
  // ── Examiner ──
  showExaminerSection: boolean
  marksEntryStyle: 'abcd' | 'bn' | 'numbers' | 'custom'
  customMarksValues: string
  showExaminerSignature: boolean
  showHeadExaminerSignature: boolean
  showVerificationSignature: boolean
  showCheckedBy: boolean
  showVerifiedBy: boolean
  showTotalMarks: boolean
  showPracticalMarks: boolean
  showVivaMarks: boolean
  showInstructions: boolean
  // ── Meta ──
  isArchived: boolean
  isDefault: boolean
  version: number
  modifiedBy: string
  createdAt: string
  updatedAt: string
}

// ─── Demo Data ───


const defaultExtraMarkTypes: ExtraMarkType[] = [
  { id: 'EMT-001', name: 'Attendance', nameBn: 'উপস্থিতি', icon: 'ClipboardCheck', color: '#10b981', defaultMaxMarks: 10, percentage: 100, isActive: true },
  { id: 'EMT-002', name: 'Discipline', nameBn: 'শৃঙ্খলা', icon: 'Shield', color: '#3b82f6', defaultMaxMarks: 10, percentage: 100, isActive: true },
  { id: 'EMT-003', name: 'Homework', nameBn: 'হোমওয়ার্ক', icon: 'BookOpen', color: '#f59e0b', defaultMaxMarks: 20, percentage: 100, isActive: true },
]

import { getGradeLetter } from '@/lib/grades'

function computeGrade(marks: number, full: number): string {
  const pct = full > 0 ? (marks / full) * 100 : 0
  return getGradeLetter(pct)
}

// ─── Store ───

interface ExamState {
  examConfigs: ExamConfig[]
  subjectMarkConfigs: SubjectMarkConfig[]
  studentMarks: StudentMark[]
  routines: ExamRoutine[]
  rooms: ExamRoom[]
  seatPlans: ExamSeatPlan[]
  invigilators: InvigilatorAssignment[]
  omrConfigs: OMRConfig[]
  extraMarks: ExtraMarkEntry[]
  extraMarkTypes: ExtraMarkType[]
  marksheetConfigs: MarksheetConfig[]
  generalAbilities: GeneralAbilityConfig[]
  gradeScales: GradeScale[]
  workingDays: WorkingDaysConfig[]
  promotions: StudentPromotion[]
  cumulativeSheets: CumulativeMarksheet[]
  marksEntryStatuses: MarksEntryStatus[]
  omrTemplates: OMRTemplate[]
  attendances: ExamAttendance[]
  markAdjustments: MarkAdjustment[]

  serverSynced: boolean
  syncing: boolean
  syncError: string | null

  syncFromServer: (slugOrId?: string) => Promise<void>
  syncToServer: () => Promise<void>

  addExamConfig: (config: Omit<ExamConfig, 'id' | 'createdAt'>) => void
  updateExamConfig: (id: string, data: Partial<ExamConfig>) => void
  deleteExamConfig: (id: string) => void
  toggleExamActive: (id: string) => void
  toggleExamPublished: (id: string) => void
  toggleClassPublished: (examId: string, className: string) => void

  upsertSubjectMarkConfig: (config: Omit<SubjectMarkConfig, 'id'>) => void
  deleteSubjectMarkConfig: (id: string) => void
  copyClassMarkConfig: (examId: string, fromClassId: string, toClassId: string) => void
  copyExamPlan: (fromExamId: string, toExamId: string) => void
  copySubjectConfig: (examId: string, classId: string, sourceSubjectId: string, targetSubjectIds: string[]) => void
  addSubExamToSubject: (configId: string, subExam: Omit<SubExam, 'id'>) => void
  removeSubExam: (configId: string, subExamId: string) => void
  updateSubExam: (configId: string, subExamId: string, data: Partial<SubExam>) => void

  saveStudentMark: (mark: Omit<StudentMark, 'id' | 'grade'>) => void
  saveBulkStudentMarks: (marks: Omit<StudentMark, 'id' | 'grade'>[]) => void
  deleteStudentMark: (id: string) => void
  getStudentMarksForExam: (examId: string, classId: string, sectionId: string, subjectId: string) => StudentMark[]

  addRoutine: (routine: Omit<ExamRoutine, 'id' | 'createdAt'>) => void
  updateRoutine: (id: string, data: Partial<ExamRoutine>) => void
  deleteRoutine: (id: string) => void
  bulkAddRoutines: (routines: Omit<ExamRoutine, 'id' | 'createdAt'>[]) => void

  addRoom: (room: Omit<ExamRoom, 'id'>) => void
  bulkAddRooms: (rooms: Omit<ExamRoom, 'id'>[]) => void
  updateRoom: (id: string, data: Partial<ExamRoom>) => void
  deleteRoom: (id: string) => void

  addSeatPlan: (plan: Omit<ExamSeatPlan, 'id' | 'assignedAt'>) => void
  removeSeatPlan: (id: string) => void
  autoAssignSeats: (examId: string, classId: string, sectionId: string, studentIds: string[], rooms: string[]) => void

  addInvigilator: (inv: Omit<InvigilatorAssignment, 'id'>) => void
  removeInvigilator: (id: string) => void
  addAttendance: (att: Omit<ExamAttendance, 'id'>) => void
  removeAttendance: (id: string) => void

  upsertOMRConfig: (config: Omit<OMRConfig, 'id' | 'createdAt'>) => void
  deleteOMRConfig: (id: string) => void

  saveOMRTemplate: (template: Omit<OMRTemplate, 'id' | 'createdAt' | 'updatedAt' | 'version'>) => void
  updateOMRTemplate: (id: string, data: Partial<OMRTemplate>) => void
  deleteOMRTemplate: (id: string) => void
  duplicateOMRTemplate: (id: string, name: string) => void
  archiveOMRTemplate: (id: string) => void
  restoreOMRTemplate: (id: string) => void

  addExtraMark: (entry: Omit<ExtraMarkEntry, 'id' | 'createdAt'>) => void
  updateExtraMark: (id: string, data: Partial<ExtraMarkEntry>) => void
  deleteExtraMark: (id: string) => void
  bulkAddExtraMarks: (entries: Omit<ExtraMarkEntry, 'id' | 'createdAt'>[]) => void
  addExtraMarkType: (type: Omit<ExtraMarkType, 'id'>) => void
  updateExtraMarkType: (id: string, data: Partial<ExtraMarkType>) => void
  deleteExtraMarkType: (id: string) => void

  setMarkAdjustments: (adjustments: Omit<MarkAdjustment, 'id' | 'createdAt'>[]) => void
  clearMarkAdjustments: (examId: string, classId: string, sectionId: string) => void

  addMarksheetConfig: (config: Omit<MarksheetConfig, 'id' | 'createdAt'>) => void
  updateMarksheetConfig: (id: string, data: Partial<MarksheetConfig>) => void
  deleteMarksheetConfig: (id: string) => void
  toggleMarksheetPublished: (id: string) => void

  addGeneralAbility: (ability: Omit<GeneralAbilityConfig, 'id'>) => void
  updateGeneralAbility: (id: string, data: Partial<GeneralAbilityConfig>) => void
  deleteGeneralAbility: (id: string) => void

  addGradeScale: (scale: Omit<GradeScale, 'id'>) => void
  updateGradeScale: (id: string, data: Partial<GradeScale>) => void
  deleteGradeScale: (id: string) => void
  toggleGradeScaleActive: (id: string) => void

  addWorkingDays: (config: Omit<WorkingDaysConfig, 'id'>) => void
  updateWorkingDays: (id: string, data: Partial<WorkingDaysConfig>) => void

  addPromotion: (promo: Omit<StudentPromotion, 'id'>) => void
  updatePromotion: (id: string, data: Partial<StudentPromotion>) => void
  bulkPromote: (promotions: Omit<StudentPromotion, 'id'>[]) => void

  addCumulativeSheet: (sheet: Omit<CumulativeMarksheet, 'id' | 'createdAt'>) => void
  updateCumulativeSheet: (id: string, data: Partial<CumulativeMarksheet>) => void
  deleteCumulativeSheet: (id: string) => void
  toggleCumulativePublished: (id: string) => void

  updateMarksEntryStatus: (id: string, data: Partial<MarksEntryStatus>) => void
  addMarksEntryStatus: (entry: Omit<MarksEntryStatus, 'id'>) => void

  lockMarks: (examId: string, classId: string, sectionId: string, subjectId: string) => void
  unlockMarks: (examId: string, classId: string, sectionId: string, subjectId: string) => void

  importExamDataFromSession: (sourceSession: string, targetSession: string) => void
}

let serverSyncTimer: any = null
let marksSyncTimer: any = null
let attSyncTimer: any = null
const pendingDirtyMarkKeys = new Set<string>()
const pendingDirtyAttKeys = new Set<string>()

function markKey(examId: string, studentId: string, subjectId: string): string {
  return `${examId}|${studentId}|${subjectId}`
}

function attKey(examId: string, studentId: string, date: string, shift: string): string {
  return `${examId}|${studentId}|${date}|${shift || 'morning'}`
}

function queueMarksSync(get: () => ExamState) {
  try {
    if (marksSyncTimer) clearTimeout(marksSyncTimer)
    marksSyncTimer = setTimeout(async () => {
      marksSyncTimer = null
      const keys = Array.from(pendingDirtyMarkKeys)
      if (keys.length === 0) return
      const s = get()
      const byKey = new Map<string, StudentMark>()
      for (const m of s.studentMarks) {
        byKey.set(markKey(m.examId, m.studentId, m.subjectId), m)
      }
      const batch: StudentMark[] = []
      for (const k of keys) {
        const m = byKey.get(k)
        if (m) batch.push(m)
      }
      if (batch.length === 0) {
        pendingDirtyMarkKeys.clear()
        return
      }
      try {
        await examsApi.saveMarksBatch({ marks: batch })
        for (const m of batch) {
          const k = markKey(m.examId, m.studentId, m.subjectId)
          const current = byKey.get(k)
          if (!current || current.updatedAt === m.updatedAt) {
            pendingDirtyMarkKeys.delete(k)
          }
        }
      } catch {
        // Retain dirty keys for next save or offline recovery
      }
    }, 400)
  } catch {
    /* ignore */
  }
}

function queueAttendanceSync(get: () => ExamState) {
  try {
    if (attSyncTimer) clearTimeout(attSyncTimer)
    attSyncTimer = setTimeout(async () => {
      attSyncTimer = null
      const keys = Array.from(pendingDirtyAttKeys)
      if (keys.length === 0) return
      const s = get()
      const byKey = new Map<string, ExamAttendance>()
      for (const a of s.attendances) {
        byKey.set(attKey(a.examId, a.studentId, a.date, a.shift), a)
      }
      const batch: ExamAttendance[] = []
      for (const k of keys) {
        const a = byKey.get(k)
        if (a) batch.push(a)
      }
      if (batch.length === 0) {
        pendingDirtyAttKeys.clear()
        return
      }
      try {
        await examsApi.saveAttendanceBatch({ attendances: batch })
        for (const a of batch) {
          pendingDirtyAttKeys.delete(attKey(a.examId, a.studentId, a.date, a.shift))
        }
      } catch {
        // Retain dirty keys for retry
      }
    }, 400)
  } catch {
    /* ignore */
  }
}

/**
 * Syncs structural/configuration exam fields without touching `studentMarks` or `attendances`
 * so concurrent teachers entering marks or taking attendance are never overwritten.
 */
function queueServerSync(get: () => ExamState) {
  try {
    const state = get()
    if (
      !state.serverSynced &&
      state.examConfigs.length === 0 &&
      state.subjectMarkConfigs.length === 0 &&
      state.routines.length === 0 &&
      state.rooms.length === 0 &&
      state.seatPlans.length === 0 &&
      state.invigilators.length === 0 &&
      state.markAdjustments.length === 0 &&
      state.omrConfigs.length === 0 &&
      state.omrTemplates.length === 0 &&
      state.extraMarks.length === 0 &&
      state.extraMarkTypes.length === 0 &&
      state.marksheetConfigs.length === 0 &&
      state.generalAbilities.length === 0 &&
      state.gradeScales.length === 0 &&
      state.workingDays.length === 0 &&
      state.promotions.length === 0 &&
      state.cumulativeSheets.length === 0 &&
      state.marksEntryStatuses.length === 0
    ) {
      return
    }
    if (serverSyncTimer) clearTimeout(serverSyncTimer)
    serverSyncTimer = setTimeout(async () => {
      try {
        const s = get()
        const hasAnyData =
          s.examConfigs.length > 0 ||
          s.subjectMarkConfigs.length > 0 ||
          s.routines.length > 0 ||
          s.rooms.length > 0 ||
          s.seatPlans.length > 0 ||
          s.invigilators.length > 0 ||
          s.markAdjustments.length > 0 ||
          s.omrConfigs.length > 0 ||
          s.omrTemplates.length > 0 ||
          s.extraMarks.length > 0 ||
          s.extraMarkTypes.length > 0 ||
          s.marksheetConfigs.length > 0 ||
          s.generalAbilities.length > 0 ||
          s.gradeScales.length > 0 ||
          s.workingDays.length > 0 ||
          s.promotions.length > 0 ||
          s.cumulativeSheets.length > 0 ||
          s.marksEntryStatuses.length > 0

        if (!hasAnyData && !isRecentExplicitDelete()) {
          return
        }
        await examsApi.update({
          examConfigs: s.examConfigs,
          subjectMarkConfigs: s.subjectMarkConfigs,
          routines: s.routines,
          rooms: s.rooms,
          seatPlans: s.seatPlans,
          invigilators: s.invigilators,
          markAdjustments: s.markAdjustments,
          omrConfigs: s.omrConfigs,
          omrTemplates: s.omrTemplates,
          extraMarks: s.extraMarks,
          extraMarkTypes: s.extraMarkTypes,
          marksheetConfigs: s.marksheetConfigs,
          generalAbilities: s.generalAbilities,
          gradeScales: s.gradeScales,
          workingDays: s.workingDays,
          promotions: s.promotions,
          cumulativeSheets: s.cumulativeSheets,
          marksEntryStatuses: s.marksEntryStatuses,
        })
      } catch {
        // Warning only
      }
    }, 400)
  } catch {
    /* ignore */
  }
}

function mergeExamList<T extends { id: string }>(remote: T[] | undefined, local: T[] | undefined): T[] {
  if (!Array.isArray(remote) || remote.length === 0) return Array.isArray(local) ? local : []
  if (!Array.isArray(local) || local.length === 0) return remote
  const map = new Map<string, T>()
  for (const item of local) {
    if (item && item.id) map.set(item.id, item)
  }
  for (const item of remote) {
    if (item && item.id) map.set(item.id, item)
  }
  return Array.from(map.values())
}

function mergeMarks(remote: StudentMark[] | undefined, local: StudentMark[] | undefined): StudentMark[] {
  if (!Array.isArray(remote) || remote.length === 0) return Array.isArray(local) ? local : []
  if (!Array.isArray(local) || local.length === 0) return remote
  const map = new Map<string, StudentMark>()
  for (const m of local) {
    if (m) {
      map.set(markKey(m.examId, m.studentId, m.subjectId), m)
    }
  }
  for (const m of remote) {
    if (m) {
      const k = markKey(m.examId, m.studentId, m.subjectId)
      if (pendingDirtyMarkKeys.has(k)) continue
      const existing = map.get(k)
      if (!existing || !existing.updatedAt || (m.updatedAt && m.updatedAt >= existing.updatedAt)) {
        map.set(k, m)
      }
    }
  }
  return Array.from(map.values())
}

function mergeAttendances(remote: ExamAttendance[] | undefined, local: ExamAttendance[] | undefined): ExamAttendance[] {
  if (!Array.isArray(remote) || remote.length === 0) return Array.isArray(local) ? local : []
  if (!Array.isArray(local) || local.length === 0) return remote
  const map = new Map<string, ExamAttendance>()
  for (const a of local) {
    if (a) map.set(attKey(a.examId, a.studentId, a.date, a.shift), a)
  }
  for (const a of remote) {
    if (a) {
      const k = attKey(a.examId, a.studentId, a.date, a.shift)
      if (pendingDirtyAttKeys.has(k)) continue
      map.set(k, a)
    }
  }
  return Array.from(map.values())
}

function mergeSubMarkConfigs(remote: SubjectMarkConfig[] | undefined, local: SubjectMarkConfig[] | undefined): SubjectMarkConfig[] {
  if (!Array.isArray(remote) || remote.length === 0) return Array.isArray(local) ? local : []
  if (!Array.isArray(local) || local.length === 0) return remote
  const map = new Map<string, SubjectMarkConfig>()
  for (const s of local) {
    if (s) {
      const k = s.id || `${s.examId}_${s.classId}_${s.subjectId}`
      map.set(k, s)
    }
  }
  for (const s of remote) {
    if (s) {
      const k = s.id || `${s.examId}_${s.classId}_${s.subjectId}`
      map.set(k, s)
    }
  }
  return Array.from(map.values())
}

function onStateMutated(get: () => ExamState) {
  queueServerSync(get)
}

export const useExamStore = create<ExamState>()(
  persist(
    (set, get) => ({
      examConfigs: [],
      subjectMarkConfigs: [],
      studentMarks: [],
      routines: [],
      rooms: [],
      seatPlans: [],
      invigilators: [],
      attendances: [],
      markAdjustments: [],
      omrConfigs: [],
      extraMarks: [],
      extraMarkTypes: [],
      marksheetConfigs: [],
      generalAbilities: [],
      gradeScales: [],
      workingDays: [],
      promotions: [],
      cumulativeSheets: [],
      marksEntryStatuses: [],
      omrTemplates: [],

      serverSynced: false,
      syncing: false,
      syncError: null,

      syncFromServer: async (slugOrId?: string) => {
        const effectiveSlug = slugOrId || getSlug() || undefined
        set({ syncing: true, syncError: null })
        try {
          const res = await examsApi.get(effectiveSlug)
          if (res) {
            const hasAny =
              (Array.isArray(res.examConfigs) && res.examConfigs.length > 0) ||
              (Array.isArray(res.subjectMarkConfigs) && res.subjectMarkConfigs.length > 0) ||
              (Array.isArray(res.studentMarks) && res.studentMarks.length > 0) ||
              (Array.isArray(res.routines) && res.routines.length > 0) ||
              (Array.isArray(res.rooms) && res.rooms.length > 0) ||
              (Array.isArray(res.seatPlans) && res.seatPlans.length > 0) ||
              (Array.isArray(res.invigilators) && res.invigilators.length > 0) ||
              (Array.isArray(res.attendances) && res.attendances.length > 0) ||
              (Array.isArray(res.markAdjustments) && res.markAdjustments.length > 0) ||
              (Array.isArray(res.omrConfigs) && res.omrConfigs.length > 0) ||
              (Array.isArray(res.omrTemplates) && res.omrTemplates.length > 0) ||
              (Array.isArray(res.extraMarks) && res.extraMarks.length > 0) ||
              (Array.isArray(res.extraMarkTypes) && res.extraMarkTypes.length > 0) ||
              (Array.isArray(res.marksheetConfigs) && res.marksheetConfigs.length > 0) ||
              (Array.isArray(res.generalAbilities) && res.generalAbilities.length > 0) ||
              (Array.isArray(res.gradeScales) && res.gradeScales.length > 0) ||
              (Array.isArray(res.workingDays) && res.workingDays.length > 0) ||
              (Array.isArray(res.promotions) && res.promotions.length > 0) ||
              (Array.isArray(res.cumulativeSheets) && res.cumulativeSheets.length > 0) ||
              (Array.isArray(res.marksEntryStatuses) && res.marksEntryStatuses.length > 0)

            const state = get()
            if (hasAny) {
              set({
                examConfigs: mergeExamList(res.examConfigs, state.examConfigs),
                subjectMarkConfigs: mergeSubMarkConfigs(res.subjectMarkConfigs, state.subjectMarkConfigs),
                studentMarks: mergeMarks(res.studentMarks, state.studentMarks),
                routines: mergeExamList(res.routines, state.routines),
                rooms: mergeExamList(res.rooms, state.rooms),
                seatPlans: mergeExamList(res.seatPlans, state.seatPlans),
                invigilators: mergeExamList(res.invigilators, state.invigilators),
                attendances: mergeAttendances(res.attendances, state.attendances),
                markAdjustments: mergeExamList(res.markAdjustments, state.markAdjustments),
                omrConfigs: mergeExamList(res.omrConfigs, state.omrConfigs),
                omrTemplates: mergeExamList(res.omrTemplates, state.omrTemplates),
                extraMarks: mergeExamList(res.extraMarks, state.extraMarks),
                extraMarkTypes: mergeExamList(res.extraMarkTypes, state.extraMarkTypes),
                marksheetConfigs: mergeExamList(res.marksheetConfigs, state.marksheetConfigs),
                generalAbilities: mergeExamList(res.generalAbilities, state.generalAbilities),
                gradeScales: mergeExamList(res.gradeScales, state.gradeScales),
                workingDays: mergeExamList(res.workingDays, state.workingDays),
                promotions: mergeExamList(res.promotions, state.promotions),
                cumulativeSheets: mergeExamList(res.cumulativeSheets, state.cumulativeSheets),
                marksEntryStatuses: mergeExamList(res.marksEntryStatuses, state.marksEntryStatuses),
                serverSynced: true,
                syncing: false,
                syncError: null,
              })
            } else if (
              state.examConfigs.length > 0 ||
              state.subjectMarkConfigs.length > 0 ||
              state.studentMarks.length > 0 ||
              state.routines.length > 0 ||
              state.rooms.length > 0 ||
              state.seatPlans.length > 0 ||
              state.invigilators.length > 0 ||
              state.attendances.length > 0 ||
              state.markAdjustments.length > 0 ||
              state.omrConfigs.length > 0 ||
              state.omrTemplates.length > 0 ||
              state.extraMarks.length > 0 ||
              state.extraMarkTypes.length > 0 ||
              state.marksheetConfigs.length > 0 ||
              state.generalAbilities.length > 0 ||
              state.gradeScales.length > 0 ||
              state.workingDays.length > 0 ||
              state.promotions.length > 0 ||
              state.cumulativeSheets.length > 0 ||
              state.marksEntryStatuses.length > 0
            ) {
              await examsApi.update({
                examConfigs: state.examConfigs,
                subjectMarkConfigs: state.subjectMarkConfigs,
                studentMarks: state.studentMarks,
                routines: state.routines,
                rooms: state.rooms,
                seatPlans: state.seatPlans,
                invigilators: state.invigilators,
                attendances: state.attendances,
                markAdjustments: state.markAdjustments,
                omrConfigs: state.omrConfigs,
                omrTemplates: state.omrTemplates,
                extraMarks: state.extraMarks,
                extraMarkTypes: state.extraMarkTypes,
                marksheetConfigs: state.marksheetConfigs,
                generalAbilities: state.generalAbilities,
                gradeScales: state.gradeScales,
                workingDays: state.workingDays,
                promotions: state.promotions,
                cumulativeSheets: state.cumulativeSheets,
                marksEntryStatuses: state.marksEntryStatuses,
                schoolId: effectiveSlug,
              })
              set({ serverSynced: true, syncing: false, syncError: null })
            } else {
              set({ serverSynced: true, syncing: false, syncError: null })
            }
          } else {
            set({ serverSynced: true, syncing: false, syncError: null })
          }
        } catch (err: any) {
          set({ syncing: false, syncError: err?.message || 'Failed to sync exams' })
        }
      },

      syncToServer: async () => {
        const s = get()
        set({ syncing: true, syncError: null })
        try {
          await examsApi.update({
            examConfigs: s.examConfigs,
            subjectMarkConfigs: s.subjectMarkConfigs,
            studentMarks: s.studentMarks,
            routines: s.routines,
            rooms: s.rooms,
            seatPlans: s.seatPlans,
            invigilators: s.invigilators,
            attendances: s.attendances,
            markAdjustments: s.markAdjustments,
            omrConfigs: s.omrConfigs,
            omrTemplates: s.omrTemplates,
            extraMarks: s.extraMarks,
            extraMarkTypes: s.extraMarkTypes,
            marksheetConfigs: s.marksheetConfigs,
            generalAbilities: s.generalAbilities,
            gradeScales: s.gradeScales,
            workingDays: s.workingDays,
            promotions: s.promotions,
            cumulativeSheets: s.cumulativeSheets,
            marksEntryStatuses: s.marksEntryStatuses,
          })
          set({ serverSynced: true, syncing: false, syncError: null })
        } catch (err: any) {
          set({ syncing: false, syncError: err?.message || 'Failed to sync exams to server' })
        }
      },

      // ─── Exam Config ───
      addExamConfig: (config) => {
        set((state) => ({
          examConfigs: [...state.examConfigs, { ...config, id: `EXAM-${Date.now()}`, isPublished: config.isPublished ?? false, publishedAt: config.publishedAt ?? null, publishedClasses: config.publishedClasses ?? [], createdAt: new Date().toISOString() }],
        }))
        onStateMutated(get)
      },
      updateExamConfig: (id, data) => {
        set((state) => ({
          examConfigs: state.examConfigs.map((e) => (e.id === id ? { ...e, ...data } : e)),
        }))
        onStateMutated(get)
      },
      deleteExamConfig: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          examConfigs: state.examConfigs.filter((e) => e.id !== id),
          subjectMarkConfigs: state.subjectMarkConfigs.filter((s) => s.examId !== id),
          studentMarks: state.studentMarks.filter((m) => m.examId !== id),
          routines: state.routines.filter((r) => r.examId !== id),
        }))
        onStateMutated(get)
      },
      toggleExamActive: (id) => {
        set((state) => ({
          examConfigs: state.examConfigs.map((e) => {
            if (e.id === id) return { ...e, isActive: !e.isActive }
            if (e.isActive) return { ...e, isActive: false }
            return e
          }),
        }))
        onStateMutated(get)
      },
      toggleExamPublished: (id) => {
        set((state) => ({
          examConfigs: state.examConfigs.map((e) =>
            e.id === id ? { ...e, isPublished: !e.isPublished, publishedAt: !e.isPublished ? new Date().toISOString() : null } : e
          ),
        }))
        onStateMutated(get)
      },
      toggleClassPublished: (examId, className) => {
        set((state) => ({
          examConfigs: state.examConfigs.map((e) => {
            if (e.id !== examId) return e
            const classes = e.publishedClasses || []
            const hasClass = classes.includes(className)
            const updated = hasClass ? classes.filter((c) => c !== className) : [...classes, className]
            return { ...e, publishedClasses: updated }
          }),
        }))
        onStateMutated(get)
      },

      // ─── Subject Mark Config ───
      upsertSubjectMarkConfig: (config) => {
        set((state) => {
          const existing = state.subjectMarkConfigs.find(
            (s) => s.examId === config.examId && s.classId === config.classId && s.subjectId === config.subjectId
          )
          if (existing) {
            return {
              subjectMarkConfigs: state.subjectMarkConfigs.map((s) => (s.id === existing.id ? { ...s, ...config, id: existing.id } : s)),
            }
          }
          return { subjectMarkConfigs: [...state.subjectMarkConfigs, { ...config, id: `SMC-${Date.now()}` }] }
        })
        onStateMutated(get)
      },
      deleteSubjectMarkConfig: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          subjectMarkConfigs: state.subjectMarkConfigs.filter((s) => s.id !== id),
        }))
        onStateMutated(get)
      },
      copyClassMarkConfig: (examId, fromClassId, toClassId) => {
        set((state) => {
          const sourceConfigs = state.subjectMarkConfigs.filter((s) => s.examId === examId && s.classId === fromClassId)
          const newConfigs = sourceConfigs.map((s) => ({
            ...s,
            id: `SMC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            classId: toClassId,
            subExams: s.subExams.map((se) => ({ ...se, id: `SE-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` })),
          }))
          const withoutTarget = state.subjectMarkConfigs.filter((s) => !(s.examId === examId && s.classId === toClassId))
          return { subjectMarkConfigs: [...withoutTarget, ...newConfigs] }
        })
        onStateMutated(get)
      },
      copyExamPlan: (fromExamId, toExamId) => {
        set((state) => {
          const sourceConfigs = state.subjectMarkConfigs.filter((s) => s.examId === fromExamId)
          const newConfigs = sourceConfigs.map((s) => ({
            ...s,
            id: `SMC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            examId: toExamId,
            subExams: s.subExams.map((se) => ({ ...se, id: `SE-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` })),
          }))
          const withoutTarget = state.subjectMarkConfigs.filter((s) => s.examId !== toExamId)
          return { subjectMarkConfigs: [...withoutTarget, ...newConfigs] }
        })
        onStateMutated(get)
      },
      copySubjectConfig: (examId, classId, sourceSubjectId, targetSubjectIds) => {
        set((state) => {
          const source = state.subjectMarkConfigs.find(
            (s) => s.examId === examId && s.classId === classId && s.subjectId === sourceSubjectId
          )
          if (!source) return state
          const newConfigs = targetSubjectIds
            .filter((tid) => tid !== sourceSubjectId)
            .map((tid) => {
              const existing = state.subjectMarkConfigs.find((s) => s.examId === examId && s.classId === classId && s.subjectId === tid)
              return {
                ...(existing || {}),
                examId,
                classId,
                subjectId: tid,
                fullMarks: source.fullMarks,
                passMarks: source.passMarks,
                subExams: source.subExams.map((se) => ({ ...se, id: `SE-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` })),
                id: existing?.id || `SMC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              }
            })
          const withoutTargets = state.subjectMarkConfigs.filter(
            (s) => !(s.examId === examId && s.classId === classId && targetSubjectIds.includes(s.subjectId))
          )
          return { subjectMarkConfigs: [...withoutTargets, ...newConfigs] }
        })
        onStateMutated(get)
      },
      addSubExamToSubject: (configId, subExam) => {
        set((state) => ({
          subjectMarkConfigs: state.subjectMarkConfigs.map((s) =>
            s.id === configId ? { ...s, subExams: [...s.subExams, { ...subExam, id: `SE-${Date.now()}` }] } : s
          ),
        }))
        onStateMutated(get)
      },
      removeSubExam: (configId, subExamId) => {
        markExplicitUserDelete()
        set((state) => ({
          subjectMarkConfigs: state.subjectMarkConfigs.map((s) =>
            s.id === configId ? { ...s, subExams: s.subExams.filter((se) => se.id !== subExamId) } : s
          ),
        }))
        onStateMutated(get)
      },
      updateSubExam: (configId, subExamId, data) => {
        set((state) => ({
          subjectMarkConfigs: state.subjectMarkConfigs.map((s) =>
            s.id === configId ? { ...s, subExams: s.subExams.map((se) => (se.id === subExamId ? { ...se, ...data } : se)) } : s
          ),
        }))
        onStateMutated(get)
      },

      // ─── Student Marks ───
      saveStudentMark: (mark) => {
        const nowIso = new Date().toISOString()
        set((state) => {
          const fullConfig = state.subjectMarkConfigs.find((s) => s.examId === mark.examId && s.subjectId === mark.subjectId)
          const total = Object.values(mark.subExamMarks).reduce((a, b) => a + b, 0)
          const grade = computeGrade(total, fullConfig?.fullMarks || 100)
          const existing = state.studentMarks.find(
            (m) => m.examId === mark.examId && m.studentId === mark.studentId && m.subjectId === mark.subjectId
          )
          if (existing) {
            return {
              studentMarks: state.studentMarks.map((m) =>
                m.id === existing.id ? { ...m, ...mark, totalMarks: total, grade, updatedAt: nowIso } : m
              ),
            }
          }
          return {
            studentMarks: [
              ...state.studentMarks,
              { ...mark, id: `SM-${Date.now()}-${mark.studentId}`, totalMarks: total, grade, updatedAt: nowIso },
            ],
          }
        })
        pendingDirtyMarkKeys.add(markKey(mark.examId, mark.studentId, mark.subjectId))
        queueMarksSync(get)
      },
      saveBulkStudentMarks: (marks) => {
        if (!marks || marks.length === 0) return
        const state = get()
        const updated = [...state.studentMarks]

        const configByKey = new Map<string, (typeof state.subjectMarkConfigs)[number]>()
        for (const c of state.subjectMarkConfigs) {
          configByKey.set(`${c.examId}|${c.subjectId}`, c)
        }

        const existingByKey = new Map<string, { idx: number; mark: (typeof state.studentMarks)[number] }>()
        state.studentMarks.forEach((m, idx) => {
          existingByKey.set(markKey(m.examId, m.studentId, m.subjectId), { idx, mark: m })
        })

        const nowIso = new Date().toISOString()
        for (const mark of marks) {
          const fullConfig = configByKey.get(`${mark.examId}|${mark.subjectId}`)
          const total = Object.values(mark.subExamMarks).reduce((a, b) => a + b, 0)
          const grade = computeGrade(total, fullConfig?.fullMarks || 100)
          const k = markKey(mark.examId, mark.studentId, mark.subjectId)
          const existing = existingByKey.get(k)
          if (existing) {
            updated[existing.idx] = { ...existing.mark, ...mark, totalMarks: total, grade, updatedAt: nowIso }
          } else {
            const newMark = {
              ...mark,
              id: `SM-${Date.now()}-${mark.studentId}`,
              totalMarks: total,
              grade,
              updatedAt: nowIso,
            }
            updated.push(newMark)
            existingByKey.set(k, {
              idx: updated.length - 1,
              mark: newMark,
            })
          }
          pendingDirtyMarkKeys.add(k)
        }
        set({ studentMarks: updated })
        queueMarksSync(get)
      },
      deleteStudentMark: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          studentMarks: state.studentMarks.filter((m) => m.id !== id),
        }))
        onStateMutated(get)
      },
      getStudentMarksForExam: (examId, classId, sectionId, subjectId) => {
        return get().studentMarks.filter(
          (m) => m.examId === examId && m.classId === classId && m.sectionId === sectionId && m.subjectId === subjectId
        )
      },

      // ─── Routines ───
      addRoutine: (routine) => {
        set((state) => ({
          routines: [...state.routines, { ...routine, id: `RT-${Date.now()}`, createdAt: new Date().toISOString() }],
        }))
        onStateMutated(get)
      },
      updateRoutine: (id, data) => {
        set((state) => ({
          routines: state.routines.map((r) => (r.id === id ? { ...r, ...data } : r)),
        }))
        onStateMutated(get)
      },
      deleteRoutine: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          routines: state.routines.filter((r) => r.id !== id),
        }))
        onStateMutated(get)
      },
      bulkAddRoutines: (routines) => {
        set((state) => ({
          routines: [
            ...state.routines,
            ...routines.map((r, i) => ({ ...r, id: `RT-${Date.now()}-${i}`, createdAt: new Date().toISOString() })),
          ],
        }))
        onStateMutated(get)
      },

      // ─── Rooms ───
      addRoom: (room) => {
        set((state) => ({
          rooms: [...state.rooms, { ...room, id: `RM-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }],
        }))
        onStateMutated(get)
      },
      bulkAddRooms: (newRooms) => {
        set((state) => ({
          rooms: [
            ...state.rooms,
            ...newRooms.map((r, i) => ({
              ...r,
              id: `RM-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            })),
          ],
        }))
        onStateMutated(get)
      },
      updateRoom: (id, data) => {
        set((state) => ({
          rooms: state.rooms.map((r) => (r.id === id ? { ...r, ...data } : r)),
        }))
        onStateMutated(get)
      },
      deleteRoom: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          rooms: state.rooms.filter((r) => r.id !== id),
        }))
        onStateMutated(get)
      },

      // ─── Seat Plans ───
      addSeatPlan: (plan) => {
        set((state) => ({
          seatPlans: [...state.seatPlans, { ...plan, id: `SP-${Date.now()}`, assignedAt: new Date().toISOString() }],
        }))
        onStateMutated(get)
      },
      removeSeatPlan: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          seatPlans: state.seatPlans.filter((sp) => sp.id !== id),
        }))
        onStateMutated(get)
      },
      autoAssignSeats: (examId, classId, sectionId, studentIds, roomIds) => {
        set((state) => {
          const existing = state.seatPlans.filter((sp) => !(sp.examId === examId && sp.classId === classId && sp.sectionId === sectionId))
          const newPlans: ExamSeatPlan[] = []
          let seatNo = 1
          let roomIdx = 0
          const roomCapacities = state.rooms.filter((r) => roomIds.includes(r.id))
          for (const sid of studentIds) {
            const room = roomCapacities[roomIdx % roomCapacities.length]
            newPlans.push({
              id: `SP-${Date.now()}-${sid}`,
              examId,
              roomId: room.id,
              studentId: sid,
              classId,
              sectionId,
              seatNo,
              roll: sid.split('-').pop() || String(seatNo),
              assignedAt: new Date().toISOString(),
            })
            seatNo++
            if (seatNo > (room?.capacity || 40)) {
              seatNo = 1
              roomIdx++
            }
          }
          return { seatPlans: [...existing, ...newPlans] }
        })
        onStateMutated(get)
      },

      // ─── Invigilators ───
      addInvigilator: (inv) => {
        set((state) => ({
          invigilators: [...state.invigilators, { ...inv, id: `INV-${Date.now()}` }],
        }))
        onStateMutated(get)
      },
      removeInvigilator: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          invigilators: state.invigilators.filter((i) => i.id !== id),
        }))
        onStateMutated(get)
      },

      // ─── Attendance ───
      addAttendance: (att) => {
        set((state) => {
          const existing = state.attendances.find(
            (a) => a.examId === att.examId && a.studentId === att.studentId && a.date === att.date && a.shift === att.shift
          )
          if (existing) {
            return { attendances: state.attendances.map((a) => (a.id === existing.id ? { ...a, ...att, id: existing.id } : a)) }
          }
          return { attendances: [...state.attendances, { ...att, id: `ATT-${Date.now()}` }] }
        })
        pendingDirtyAttKeys.add(attKey(att.examId, att.studentId, att.date, att.shift))
        queueAttendanceSync(get)
      },
      removeAttendance: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          attendances: state.attendances.filter((a) => a.id !== id),
        }))
        onStateMutated(get)
      },

      // ─── OMR Config ───
      upsertOMRConfig: (config) => {
        set((state) => {
          const existing = state.omrConfigs.find((o) => o.examId === config.examId && o.subjectId === config.subjectId)
          if (existing) {
            return { omrConfigs: state.omrConfigs.map((o) => (o.id === existing.id ? { ...o, ...config, id: existing.id } : o)) }
          }
          return { omrConfigs: [...state.omrConfigs, { ...config, id: `OMR-${Date.now()}`, createdAt: new Date().toISOString() }] }
        })
        onStateMutated(get)
      },
      deleteOMRConfig: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          omrConfigs: state.omrConfigs.filter((o) => o.id !== id),
        }))
        onStateMutated(get)
      },

      // ─── OMR Template ───
      saveOMRTemplate: (template) => {
        set((state) => ({
          omrTemplates: [
            ...state.omrTemplates,
            { ...template, id: `OMRT-${Date.now()}`, version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
          ],
        }))
        onStateMutated(get)
      },
      updateOMRTemplate: (id, data) => {
        set((state) => ({
          omrTemplates: state.omrTemplates.map((t) =>
            t.id === id ? { ...t, ...data, version: t.version + 1, updatedAt: new Date().toISOString() } : t
          ),
        }))
        onStateMutated(get)
      },
      deleteOMRTemplate: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          omrTemplates: state.omrTemplates.filter((t) => t.id !== id),
        }))
        onStateMutated(get)
      },
      duplicateOMRTemplate: (id, name) => {
        set((state) => {
          const src = state.omrTemplates.find((t) => t.id === id)
          if (!src) return state
          const now = new Date().toISOString()
          return {
            omrTemplates: [
              ...state.omrTemplates,
              { ...src, id: `OMRT-${Date.now()}`, name, nameBn: name, version: 1, isArchived: false, createdAt: now, updatedAt: now },
            ],
          }
        })
        onStateMutated(get)
      },
      archiveOMRTemplate: (id) => {
        set((state) => ({
          omrTemplates: state.omrTemplates.map((t) => (t.id === id ? { ...t, isArchived: true, updatedAt: new Date().toISOString() } : t)),
        }))
        onStateMutated(get)
      },
      restoreOMRTemplate: (id) => {
        set((state) => ({
          omrTemplates: state.omrTemplates.map((t) => (t.id === id ? { ...t, isArchived: false, updatedAt: new Date().toISOString() } : t)),
        }))
        onStateMutated(get)
      },

      // ─── Extra Marks ───
      addExtraMark: (entry) => {
        set((state) => ({
          extraMarks: [...state.extraMarks, { ...entry, id: `EM-${Date.now()}`, createdAt: new Date().toISOString() }],
        }))
        onStateMutated(get)
      },
      updateExtraMark: (id, data) => {
        set((state) => ({
          extraMarks: state.extraMarks.map((e) => (e.id === id ? { ...e, ...data } : e)),
        }))
        onStateMutated(get)
      },
      deleteExtraMark: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          extraMarks: state.extraMarks.filter((e) => e.id !== id),
        }))
        onStateMutated(get)
      },
      bulkAddExtraMarks: (entries) => {
        set((state) => ({
          extraMarks: [
            ...state.extraMarks,
            ...entries.map((e, i) => ({ ...e, id: `EM-${Date.now()}-${i}`, createdAt: new Date().toISOString() })),
          ],
        }))
        onStateMutated(get)
      },
      addExtraMarkType: (type) => {
        set((state) => ({
          extraMarkTypes: [...state.extraMarkTypes, { ...type, id: `EMT-${Date.now()}` }],
        }))
        onStateMutated(get)
      },
      updateExtraMarkType: (id, data) => {
        set((state) => ({
          extraMarkTypes: state.extraMarkTypes.map((t) => (t.id === id ? { ...t, ...data } : t)),
        }))
        onStateMutated(get)
      },
      deleteExtraMarkType: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          extraMarkTypes: state.extraMarkTypes.filter((t) => t.id !== id),
        }))
        onStateMutated(get)
      },

      // ─── Mark Adjustments ───
      setMarkAdjustments: (adjustments) => {
        set((state) => {
          const newAdj = adjustments.map((a, i) => ({
            ...a,
            id: `MA-${Date.now()}-${i}`,
            createdAt: new Date().toISOString(),
          }))
          const existing = state.markAdjustments.filter(
            (e) => !newAdj.some((n) => n.examId === e.examId && n.studentId === e.studentId && n.classId === e.classId && n.sectionId === e.sectionId)
          )
          return { markAdjustments: [...existing, ...newAdj] }
        })
        onStateMutated(get)
      },
      clearMarkAdjustments: (examId, classId, sectionId) => {
        markExplicitUserDelete()
        set((state) => ({
          markAdjustments: state.markAdjustments.filter(
            (a) => !(a.examId === examId && a.classId === classId && a.sectionId === sectionId)
          ),
        }))
        onStateMutated(get)
      },

      addMarksheetConfig: (config) => {
        set((state) => ({
          marksheetConfigs: [...state.marksheetConfigs, { ...config, id: `MS-${Date.now()}`, createdAt: new Date().toISOString() }],
        }))
        onStateMutated(get)
      },
      updateMarksheetConfig: (id, data) => {
        set((state) => ({
          marksheetConfigs: state.marksheetConfigs.map((m) => (m.id === id ? { ...m, ...data } : m)),
        }))
        onStateMutated(get)
      },
      deleteMarksheetConfig: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          marksheetConfigs: state.marksheetConfigs.filter((m) => m.id !== id),
        }))
        onStateMutated(get)
      },
      toggleMarksheetPublished: (id) => {
        set((state) => ({
          marksheetConfigs: state.marksheetConfigs.map((m) => (m.id === id ? { ...m, isPublished: !m.isPublished } : m)),
        }))
        onStateMutated(get)
      },

      // ─── General Ability ───
      addGeneralAbility: (ability) => {
        set((state) => ({
          generalAbilities: [...state.generalAbilities, { ...ability, id: `GA-${Date.now()}` }],
        }))
        onStateMutated(get)
      },
      updateGeneralAbility: (id, data) => {
        set((state) => ({
          generalAbilities: state.generalAbilities.map((a) => (a.id === id ? { ...a, ...data } : a)),
        }))
        onStateMutated(get)
      },
      deleteGeneralAbility: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          generalAbilities: state.generalAbilities.filter((a) => a.id !== id),
        }))
        onStateMutated(get)
      },

      // ─── Grade Scale ───
      addGradeScale: (scale) => {
        set((state) => ({
          gradeScales: [...state.gradeScales, { ...scale, id: `GS-${Date.now()}` }],
        }))
        onStateMutated(get)
      },
      updateGradeScale: (id, data) => {
        set((state) => ({
          gradeScales: state.gradeScales.map((g) => (g.id === id ? { ...g, ...data } : g)),
        }))
        onStateMutated(get)
      },
      deleteGradeScale: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          gradeScales: state.gradeScales.filter((g) => g.id !== id),
        }))
        onStateMutated(get)
      },
      toggleGradeScaleActive: (id) => {
        set((state) => ({
          gradeScales: state.gradeScales.map((g) => {
            if (g.id === id) return { ...g, isActive: true }
            return { ...g, isActive: false }
          }),
        }))
        onStateMutated(get)
      },

      // ─── Working Days ───
      addWorkingDays: (config) => {
        set((state) => ({
          workingDays: [...state.workingDays, { ...config, id: `WD-${Date.now()}` }],
        }))
        onStateMutated(get)
      },
      updateWorkingDays: (id, data) => {
        set((state) => ({
          workingDays: state.workingDays.map((w) => (w.id === id ? { ...w, ...data } : w)),
        }))
        onStateMutated(get)
      },

      // ─── Promotions ───
      addPromotion: (promo) => {
        set((state) => ({
          promotions: [...state.promotions, { ...promo, id: `PRM-${Date.now()}` }],
        }))
        onStateMutated(get)
      },
      updatePromotion: (id, data) => {
        set((state) => ({
          promotions: state.promotions.map((p) => (p.id === id ? { ...p, ...data } : p)),
        }))
        onStateMutated(get)
      },
      bulkPromote: (promotions) => {
        set((state) => ({
          promotions: [...state.promotions, ...promotions.map((p, i) => ({ ...p, id: `PRM-${Date.now()}-${i}` }))],
        }))
        onStateMutated(get)
      },

      // ─── Cumulative Marksheet ───
      addCumulativeSheet: (sheet) => {
        set((state) => ({
          cumulativeSheets: [...state.cumulativeSheets, { ...sheet, id: `CMS-${Date.now()}`, createdAt: new Date().toISOString() }],
        }))
        onStateMutated(get)
      },
      updateCumulativeSheet: (id, data) => {
        set((state) => ({
          cumulativeSheets: state.cumulativeSheets.map((c) => (c.id === id ? { ...c, ...data } : c)),
        }))
        onStateMutated(get)
      },
      deleteCumulativeSheet: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          cumulativeSheets: state.cumulativeSheets.filter((c) => c.id !== id),
        }))
        onStateMutated(get)
      },
      toggleCumulativePublished: (id) => {
        set((state) => ({
          cumulativeSheets: state.cumulativeSheets.map((c) => (c.id === id ? { ...c, isPublished: !c.isPublished } : c)),
        }))
        onStateMutated(get)
      },

      // ─── Marks Entry Status ───
      updateMarksEntryStatus: (id, data) => {
        set((state) => ({
          marksEntryStatuses: state.marksEntryStatuses.map((m) => (m.id === id ? { ...m, ...data } : m)),
        }))
        onStateMutated(get)
      },
      addMarksEntryStatus: (entry) => {
        set((state) => ({
          marksEntryStatuses: [...state.marksEntryStatuses, { ...entry, id: `MES-${Date.now()}` }],
        }))
        onStateMutated(get)
      },

      // ─── Lock/Unlock Marks ───
      lockMarks: (examId, classId, sectionId, subjectId) => {
        set((state) => {
          const entry = state.marksEntryStatuses.find(
            (m) => m.examId === examId && m.classId === classId && m.sectionId === sectionId && m.subjectId === subjectId
          )
          if (entry) {
            return {
              marksEntryStatuses: state.marksEntryStatuses.map((m) =>
                m.id === entry.id ? { ...m, status: 'locked' as const, lockedAt: new Date().toISOString() } : m
              ),
            }
          }
          // Create new locked entry if none exists
          const newEntry: MarksEntryStatus = {
            id: `MES-${Date.now()}`,
            examId,
            classId,
            sectionId,
            subjectId,
            teacherId: '',
            status: 'locked',
            totalStudents: 0,
            enteredCount: 0,
            lockedAt: new Date().toISOString(),
          }
          return { marksEntryStatuses: [...state.marksEntryStatuses, newEntry] }
        })
        onStateMutated(get)
      },
      unlockMarks: (examId, classId, _sectionId, subjectId) => {
        set((state) => {
          // Unlock all entries for this exam+class+subject (any section)
          const entries = state.marksEntryStatuses.filter(
            (m) => m.examId === examId && m.classId === classId && m.subjectId === subjectId
          )
          if (entries.length > 0) {
            const entryIds = new Set(entries.map((e) => e.id))
            return {
              marksEntryStatuses: state.marksEntryStatuses.map((m) =>
                entryIds.has(m.id) ? { ...m, status: 'completed' as const, lockedAt: null } : m
              ),
            }
          }
          return state
        })
        onStateMutated(get)
      },

      importExamDataFromSession: (sourceSession, targetSession) => {
        set((state) => {
          const sourceExams = state.examConfigs.filter((e) => e.session === sourceSession)
          if (sourceExams.length === 0) return state

          const examIdMap = new Map<string, string>()
          const newExams = sourceExams.map((e) => {
            const newId = `EX-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
            examIdMap.set(e.id, newId)
            return {
              ...e,
              id: newId,
              session: targetSession,
              isActive: false,
              isPublished: false,
              publishedAt: null,
              createdAt: new Date().toISOString(),
            }
          })

          const sourceConfigs = state.subjectMarkConfigs.filter((s) => sourceExams.some((e) => e.id === s.examId))
          const newConfigs = sourceConfigs.map((s) => {
            const newExamId = examIdMap.get(s.examId) || s.examId
            return {
              ...s,
              id: `SMC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              examId: newExamId,
              subExams: s.subExams.map((se) => ({
                ...se,
                id: `SE-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              })),
            }
          })

          return {
            examConfigs: [...state.examConfigs, ...newExams],
            subjectMarkConfigs: [...state.subjectMarkConfigs, ...newConfigs],
          }
        })
        onStateMutated(get)
      },
    }),
    {
      name: 'edutech-exams',
      storage: createNamespacedStorage('edutech-exams', undefined, { debounce: true }),
      version: 8,
      migrate: (persistedState: any, version: number) => {
        if (version < 5) {
          if (!persistedState.omrTemplates) persistedState.omrTemplates = []
        }
        if (version < 6) {
          if (persistedState.examConfigs) {
            persistedState.examConfigs = persistedState.examConfigs.map((e: any) => ({
              ...e,
              isPublished: e.isPublished ?? false,
              publishedAt: e.publishedAt ?? null,
            }))
          }
        }
        if (version < 7) {
          if (persistedState.examConfigs) {
            persistedState.examConfigs = persistedState.examConfigs.map((e: any) => ({
              ...e,
              publishedClasses: e.publishedClasses ?? [],
            }))
          }
        }
        if (version < 8) {
          if (persistedState.extraMarks) {
            persistedState.extraMarks = persistedState.extraMarks.map((e: any) => ({
              ...e,
              typeId: e.typeId ?? (e.type === 'attendance' ? 'EMT-001' : e.type === 'discipline' ? 'EMT-002' : 'EMT-003'),
            }))
          }
          if (!persistedState.extraMarkTypes) {
            persistedState.extraMarkTypes = defaultExtraMarkTypes
          }
        }
        return persistedState
      },
    }
  )
)

registerStoreReset(() => {
  if (serverSyncTimer) { clearTimeout(serverSyncTimer); serverSyncTimer = null }
  if (marksSyncTimer) { clearTimeout(marksSyncTimer); marksSyncTimer = null }
  if (attSyncTimer) { clearTimeout(attSyncTimer); attSyncTimer = null }
  pendingDirtyMarkKeys.clear()
  pendingDirtyAttKeys.clear()
  useExamStore.setState({
    examConfigs: [], subjectMarkConfigs: [], studentMarks: [], routines: [],
    rooms: [], seatPlans: [], invigilators: [], attendances: [],
    markAdjustments: [], omrConfigs: [], extraMarks: [], extraMarkTypes: [],
    marksheetConfigs: [], generalAbilities: [], gradeScales: [], workingDays: [],
    promotions: [], cumulativeSheets: [], marksEntryStatuses: [], omrTemplates: [],
    serverSynced: false, syncing: false, syncError: null,
  })
})

registerStoreLoad(() => {
  const slug = sessionStorage.getItem('edutech_inst_slug')
  if (!slug) return
  try {
    const raw = localStorage.getItem(`edutech-exams_${slug}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed.state) useExamStore.setState({ ...parsed.state, serverSynced: false, syncing: false, syncError: null })
    } else {
      useExamStore.setState({ examConfigs: [], subjectMarkConfigs: [], studentMarks: [], routines: [], rooms: [], seatPlans: [], invigilators: [], attendances: [], markAdjustments: [], omrConfigs: [], extraMarks: [], extraMarkTypes: [], marksheetConfigs: [], generalAbilities: [], gradeScales: [], workingDays: [], promotions: [], cumulativeSheets: [], marksEntryStatuses: [], omrTemplates: [], serverSynced: false, syncing: false, syncError: null })
    }
  } catch {
    useExamStore.setState({ examConfigs: [], subjectMarkConfigs: [], studentMarks: [], routines: [], rooms: [], seatPlans: [], invigilators: [], attendances: [], markAdjustments: [], omrConfigs: [], extraMarks: [], extraMarkTypes: [], marksheetConfigs: [], generalAbilities: [], gradeScales: [], workingDays: [], promotions: [], cumulativeSheets: [], marksEntryStatuses: [], omrTemplates: [], serverSynced: false, syncing: false, syncError: null })
  }
})
