import { getGradeLetter } from '@/lib/grades'
import type { StudentExamResultSummary } from '@/lib/studentMessageTemplates'
import type { StudentAdmission } from '@/pages/students/admission/types'

export interface ExamResultRowLike {
  student: {
    id: string
    nameEn: string
    nameBn: string
    class: string
    section: string
    roll: string
    photo: string
    fatherNameEn: string
    fatherNameBn: string
    motherNameEn: string
    motherNameBn: string
  }
  subjectMarks: Array<{
    subjectName?: string
    fullMarks: number
    passMarks: number
    obtained: number
    passed: boolean
  }>
  totalObtained: number
  totalFull: number
  percentage: number
  gpa: number
  passedAll: boolean
  classRank?: number
  sectionRank?: number
  adjustedTotal?: number
  adjustedPercentage?: number
  adjustedGpa?: number
}

export interface ExamResultOverride {
  obtainedMarks?: number
  totalMarks?: number
  percentage?: number
  gpa?: number
  grade?: string
  passed?: boolean
  examName?: string
  remarks?: string
}

function buildFallbackAdmission(row: ExamResultRowLike['student'], examSession: string): StudentAdmission {
  const nowIso = new Date().toISOString()
  return {
    id: row.id,
    createdAt: nowIso,
    updatedAt: nowIso,
    status: 'approved',
    active: true,
    photo: row.photo || '',
    nameEn: row.nameEn,
    nameBn: row.nameBn || row.nameEn,
    dob: '',
    gender: '',
    bloodGroup: '',
    religion: '',
    nationality: 'Bangladeshi',
    phone: '',
    email: '',
    class: row.class,
    section: row.section,
    roll: row.roll,
    academicYear: examSession,
    previousSchool: '',
    admissionDate: '',
    presentAddress: '',
    permanentAddress: '',
    district: '',
    fatherNameEn: row.fatherNameEn || '',
    fatherNameBn: row.fatherNameBn || '',
    fatherOccupation: '',
    fatherPhone: '',
    fatherNid: '',
    motherNameEn: row.motherNameEn || '',
    motherNameBn: row.motherNameBn || '',
    motherOccupation: '',
    motherPhone: '',
    motherNid: '',
    guardianName: '',
    guardianRelation: '',
    guardianPhone: '',
    teacherId: '',
  }
}

/**
 * Maps exam tabulation rows and admission records into `StudentAdmission[]` and
 * `StudentExamResultSummary` lookup maps for `SendStudentMessageModal`.
 */
export function buildExamResultSmsContext(options: {
  rows: ExamResultRowLike[]
  allStudents: StudentAdmission[]
  examName: string
  examSession?: string
  isBn?: boolean
  overrides?: Record<string, ExamResultOverride>
}): {
  students: StudentAdmission[]
  examResultsMap: Record<string, StudentExamResultSummary>
} {
  const { rows, allStudents, examName, examSession = '', isBn = false, overrides = {} } = options

  const admissionById = new Map<string, StudentAdmission>()
  for (const st of allStudents) {
    admissionById.set(st.id, st)
  }

  const totalPosition = rows.length
  const students: StudentAdmission[] = []
  const examResultsMap: Record<string, StudentExamResultSummary> = {}

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const override = overrides[row.student.id]
    const admission = admissionById.get(row.student.id) || buildFallbackAdmission(row.student, examSession)
    students.push(admission)

    const obtainedMarks = override?.obtainedMarks ?? row.adjustedTotal ?? row.totalObtained
    const totalMarks = override?.totalMarks ?? row.totalFull
    const percentage = override?.percentage ?? row.adjustedPercentage ?? row.percentage
    const passed = override?.passed ?? row.passedAll
    const gpa = override?.gpa ?? row.adjustedGpa ?? row.gpa
    const grade = override?.grade ?? (passed ? getGradeLetter(percentage) : 'F')
    const passMarks = row.subjectMarks.reduce((acc, sm) => acc + (sm.passMarks || 0), 0)

    const subjectSummary = row.subjectMarks
      .map((sm) => `${sm.subjectName || 'Subject'}: ${sm.obtained}/${sm.fullMarks}`)
      .join(', ')

    const position = row.sectionRank || row.classRank || i + 1
    const resultStatus = passed ? (isBn ? 'উত্তীর্ণ' : 'Passed') : isBn ? 'অকৃতকার্য' : 'Failed'
    const defaultRemarks = passed
      ? isBn
        ? 'অভিনন্দন! চমৎকার ফলাফলের জন্য শুভকামনা।'
        : 'Congratulations! Keep up the good work.'
      : isBn
        ? 'আরও মনোযোগী হয়ে প্রস্তুতি নেওয়ার অনুরোধ রইল।'
        : 'Needs improvement. Please focus on weak subjects.'

    examResultsMap[row.student.id] = {
      studentId: row.student.id,
      examName: override?.examName || examName,
      subject: subjectSummary || (isBn ? 'সকল বিষয়' : 'All Subjects'),
      totalMarks,
      obtainedMarks,
      passMarks,
      percentage,
      gpa,
      grade,
      position,
      totalPosition,
      passed,
      resultStatus,
      remarks: override?.remarks ?? defaultRemarks,
    }
  }

  return { students, examResultsMap }
}
