import { describe, it, expect } from 'vitest'
import { buildExamResultSmsContext } from './examResultSms'
import {
  AUTO_STUDENT_EXAM_VARS,
  buildStudentTemplateVars,
  extractCustomTemplateFields,
  resolveTemplateText,
} from './studentMessageTemplates'
import type { StudentAdmission } from '@/pages/students/admission/types'

function mkAdmission(id: string, nameEn: string, phone: string): StudentAdmission {
  const now = new Date().toISOString()
  return {
    id,
    createdAt: now,
    updatedAt: now,
    status: 'approved',
    active: true,
    photo: '',
    nameEn,
    nameBn: nameEn,
    dob: '',
    gender: 'Male',
    bloodGroup: '',
    religion: '',
    nationality: 'Bangladeshi',
    phone,
    email: '',
    class: 'Class 9',
    section: 'A',
    roll: '01',
    academicYear: '2026',
    previousSchool: '',
    admissionDate: '',
    presentAddress: '',
    permanentAddress: '',
    district: '',
    fatherNameEn: 'Kamal Hasan',
    fatherNameBn: 'কামাল হাসান',
    fatherOccupation: '',
    fatherPhone: phone,
    fatherNid: '',
    motherNameEn: 'Salma Begum',
    motherNameBn: 'সালমা বেগম',
    motherOccupation: '',
    motherPhone: '',
    motherNid: '',
    guardianName: '',
    guardianRelation: '',
    guardianPhone: '',
    teacherId: '',
  }
}

describe('examResultSms & studentMessageTemplates', () => {
  it('builds StudentAdmission and StudentExamResultSummary maps for tabulation rows', () => {
    const rows = [
      {
        student: {
          id: 'STU-1',
          nameEn: 'Tariq Hasan',
          nameBn: 'তারিক হাসান',
          class: 'Class 9',
          section: 'A',
          roll: '01',
          photo: '',
          fatherNameEn: 'Kamal Hasan',
          fatherNameBn: 'কামাল হাসান',
          motherNameEn: 'Salma Begum',
          motherNameBn: 'সালমা বেগম',
        },
        subjectMarks: [
          { subjectName: 'Math', fullMarks: 100, passMarks: 33, obtained: 85, passed: true },
          { subjectName: 'English', fullMarks: 100, passMarks: 33, obtained: 80, passed: true },
        ],
        totalObtained: 165,
        totalFull: 200,
        percentage: 83,
        gpa: 5.0,
        passedAll: true,
        classRank: 1,
        sectionRank: 1,
      },
    ]

    const { students, examResultsMap } = buildExamResultSmsContext({
      rows,
      allStudents: [mkAdmission('STU-1', 'Tariq Hasan', '01711111111')],
      examName: 'Final Exam',
      examSession: '2026',
    })

    expect(students).toHaveLength(1)
    expect(students[0].phone).toBe('01711111111')
    expect(examResultsMap['STU-1']).toMatchObject({
      examName: 'Final Exam',
      obtainedMarks: 165,
      totalMarks: 200,
      gpa: 5.0,
      grade: 'A+',
      position: 1,
      totalPosition: 1,
      resultStatus: 'Passed',
    })

    const vars = buildStudentTemplateVars(students[0], {
      schoolName: 'EduTech Academy',
      examResult: examResultsMap['STU-1'],
    })

    const customFields = extractCustomTemplateFields(
      'Exam Result - {school_name}',
      'Obtained: {obtained_marks}/{total_marks}, Grade: {grade}, GPA: {gpa}, Pos: {position}/{total_position}, Status: {result_status}',
      AUTO_STUDENT_EXAM_VARS
    )
    expect(customFields).toEqual([])

    const rendered = resolveTemplateText(
      '{student_name} got {obtained_marks}/{total_marks} ({grade}, GPA {gpa})',
      vars
    )
    expect(rendered).toBe('Tariq Hasan got 165/200 (A+, GPA 5.00)')
  })

  it('prefers receivedAmount over dueAmount for fee_collect {amount} token', () => {
    const st = mkAdmission('STU-2', 'Nusrat Jahan', '01811111111')
    const vars = buildStudentTemplateVars(st, {
      schoolName: 'EduTech Academy',
      feeDue: {
        studentId: 'STU-2',
        totalFee: 3000,
        paidAmount: 1500,
        receivedAmount: 1500,
        discountAmount: 0,
        waivedAmount: 0,
        dueAmount: 1500,
        fine: 0,
        hasDue: true,
        feeNamesText: 'Tuition Fee',
        monthText: 'Jan 2026',
        dueDateText: '2026-01-31',
        currentMonthLabel: 'Jan 2026',
        receiptNo: 'RN-1001',
        paymentDate: '2026-01-15',
      },
    })
    expect(vars.amount).toBe('1500')
    expect(vars.due_amount).toBe('1500')
    expect(vars.receipt_no).toBe('RN-1001')
  })
})
