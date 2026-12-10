import { normalizePhoneNumber } from '@/lib/smsGateway'
import type { StudentFeeDueSummary } from '@/lib/studentFeeDues'
import type { StudentAdmission } from '@/pages/students/admission/types'
import type { TemplateTrigger } from '@/store/messageTemplateStore'

/** Template placeholders populated automatically from student and institution data. */
export const AUTO_STUDENT_TEMPLATE_VARS = new Set([
  'student_name',
  'recipient_name',
  'student_id',
  'class',
  'section',
  'roll',
  'father_name',
  'school_name',
  'academic_year',
  'date',
  'time',
  'subject',
])

/** Fee/due placeholders auto-calculated per student when a fee or due template is selected. */
export const AUTO_STUDENT_FEE_VARS = new Set([
  'fee_name',
  'amount',
  'total_fee',
  'paid_amount',
  'due_amount',
  'discount',
  'fine',
  'late_fee',
  'month',
  'due_date',
  'days_overdue',
  'receipt_no',
  'payment_date',
  'payment_method',
  'transaction_id',
])

/** Exam result placeholders auto-populated per student when exam result context is available. */
export const AUTO_STUDENT_EXAM_VARS = new Set([
  'exam_name',
  'subject',
  'total_marks',
  'obtained_marks',
  'pass_marks',
  'percentage',
  'gpa',
  'grade',
  'position',
  'total_position',
  'result_status',
  'remarks',
])

export interface StudentExamResultSummary {
  studentId: string
  examName: string
  subject: string
  totalMarks: number
  obtainedMarks: number
  passMarks?: number
  percentage: number
  gpa: number
  grade: string
  position: number | string
  totalPosition: number
  passed: boolean
  resultStatus: string
  remarks?: string
}

export type StudentPhoneTarget = 'primary' | 'father'

export interface BuildStudentTemplateVarsOptions {
  schoolName?: string
  classLabel?: string
  isBn?: boolean
  now?: Date
  feeDue?: StudentFeeDueSummary
  examResult?: StudentExamResultSummary
  customValues?: Record<string, string>
}

/**
 * Builds placeholder key/value substitutions for a student using admission & school metadata.
 */
export function buildStudentTemplateVars(
  student: StudentAdmission,
  options: BuildStudentTemplateVarsOptions = {}
): Record<string, string> {
  const { schoolName = 'Institution', classLabel, isBn = false, now = new Date(), feeDue, examResult, customValues = {} } = options

  const studentName = isBn
    ? student.nameBn || student.nameEn || student.id
    : student.nameEn || student.nameBn || student.id

  const fatherName = isBn
    ? student.fatherNameBn || student.fatherNameEn || 'অভিভাবক'
    : student.fatherNameEn || student.fatherNameBn || 'Guardian'

  const dd = String(now.getDate()).padStart(2, '0')
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const yyyy = now.getFullYear()
  const dateStr = isBn ? `${dd}/${mm}/${yyyy}` : `${yyyy}-${mm}-${dd}`
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

  const resolved: Record<string, string> = {
    student_name: studentName,
    recipient_name: studentName,
    student_id: student.id,
    class: classLabel || student.class || '-',
    section: student.section || '-',
    roll: student.roll || '-',
    father_name: fatherName,
    school_name: schoolName,
    academic_year: student.academicYear || String(yyyy),
    date: dateStr,
    time: timeStr,
  }

  if (feeDue) {
    resolved.fee_name = feeDue.feeNamesText
    resolved.amount = String(
      feeDue.receivedAmount !== undefined
        ? feeDue.receivedAmount
        : feeDue.dueAmount > 0
          ? feeDue.dueAmount
          : feeDue.paidAmount
    )
    resolved.total_fee = String(feeDue.totalFee)
    resolved.paid_amount = String(feeDue.paidAmount)
    resolved.due_amount = String(feeDue.dueAmount)
    resolved.discount = String(feeDue.discountAmount)
    resolved.fine = String(feeDue.fine)
    resolved.late_fee = String(feeDue.fine)
    resolved.month = feeDue.monthText
    resolved.due_date = feeDue.dueDateText
    resolved.days_overdue = '0'
    resolved.receipt_no = feeDue.receiptNo
    resolved.payment_date = feeDue.paymentDate
    resolved.payment_method = '-'
    resolved.transaction_id = '-'
  }

  if (examResult) {
    resolved.exam_name = examResult.examName
    resolved.subject = examResult.subject
    resolved.total_marks = String(examResult.totalMarks)
    resolved.obtained_marks = String(examResult.obtainedMarks)
    if (examResult.passMarks !== undefined) {
      resolved.pass_marks = String(examResult.passMarks)
    }
    resolved.percentage = String(examResult.percentage)
    resolved.gpa = examResult.gpa.toFixed(2)
    resolved.grade = examResult.grade
    resolved.position = String(examResult.position)
    resolved.total_position = String(examResult.totalPosition)
    resolved.result_status = examResult.resultStatus
    resolved.remarks = examResult.remarks || ''
  }

  for (const [key, value] of Object.entries(customValues)) {
    if (value !== undefined && value !== '') {
      resolved[key] = value
    }
  }

  return resolved
}

/**
 * Extracts ordered, unique placeholder names from subject & body that are not auto-populated.
 */
export function extractCustomTemplateFields(
  subject: string,
  body: string,
  extraAutoVars?: ReadonlySet<string>
): string[] {
  const fields: string[] = []
  const seen = new Set<string>()
  const pattern = /\{([a-zA-Z0-9_]+)\}/g
  for (const source of [subject, body]) {
    let match: RegExpExecArray | null
    while ((match = pattern.exec(source)) !== null) {
      const key = match[1]
      if (!AUTO_STUDENT_TEMPLATE_VARS.has(key) && !extraAutoVars?.has(key) && !seen.has(key)) {
        seen.add(key)
        fields.push(key)
      }
    }
  }
  return fields
}

/**
 * Replaces `{placeholder}` tokens using the provided lookup map, preserving unknown tokens untouched.
 */
export function resolveTemplateText(templateText: string, vars: Record<string, string>): string {
  return templateText.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : full
  )
}

/**
 * Returns human-friendly label for a template placeholder key.
 */
export function formatTemplateFieldLabel(key: string, isBn: boolean): string {
  const labels: Record<string, { en: string; bn: string }> = {
    message: { en: 'Message Content', bn: 'বার্তার মূল অংশ' },
    exam_name: { en: 'Exam Name', bn: 'পরীক্ষার নাম' },
    start_date: { en: 'Start Date', bn: 'শুরুর তারিখ' },
    end_date: { en: 'End Date', bn: 'শেষ তারিখ' },
    fee_name: { en: 'Fee Name', bn: 'ফির নাম' },
    amount: { en: 'Amount', bn: 'পরিমাণ' },
    total_fee: { en: 'Total Fee', bn: 'মোট ফি' },
    paid_amount: { en: 'Paid Amount', bn: 'পরিশোধিত পরিমাণ' },
    due_amount: { en: 'Due Amount', bn: 'বকেয়া পরিমাণ' },
    discount: { en: 'Discount', bn: 'ছাড়' },
    fine: { en: 'Fine', bn: 'জরিমানা' },
    month: { en: 'Month', bn: 'মাস' },
    receipt_no: { en: 'Receipt No', bn: 'রসিদ নং' },
    payment_date: { en: 'Payment Date', bn: 'পেমেন্ট তারিখ' },
    due_date: { en: 'Due Date', bn: 'শেষ তারিখ' },
    total_marks: { en: 'Total Marks', bn: 'মোট নম্বর' },
    obtained_marks: { en: 'Obtained Marks', bn: 'প্রাপ্ত নম্বর' },
    pass_marks: { en: 'Pass Marks', bn: 'পাশের নম্বর' },
    percentage: { en: 'Percentage', bn: 'শতাংশ' },
    grade: { en: 'Grade', bn: 'গ্রেড' },
    gpa: { en: 'GPA', bn: 'জিপিএ' },
    position: { en: 'Position', bn: 'অবস্থান' },
    total_position: { en: 'Total Students', bn: 'মোট শিক্ষার্থী' },
    result_status: { en: 'Result Status', bn: 'ফলাফল' },
    remarks: { en: 'Remarks', bn: 'মন্তব্য' },
  }
  const found = labels[key]
  if (found) return isBn ? found.bn : found.en
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Maps a message template trigger to an SMS dispatch trigger category. */
export function mapTriggerToSmsType(
  trigger?: TemplateTrigger
): 'fee' | 'exam' | 'attendance' | 'admission' | 'manual' {
  if (trigger === 'fee_collect' || trigger === 'due_reminder') return 'fee'
  if (trigger === 'exam_schedule' || trigger === 'exam_result') return 'exam'
  return 'manual'
}

/**
 * Resolves the target phone number for SMS dispatch for a student, normalized when valid.
 */
export function resolveStudentPhone(student: StudentAdmission, target: StudentPhoneTarget = 'primary'): string {
  const candidates =
    target === 'father'
      ? [student.fatherPhone, student.guardianPhone, student.phone, student.motherPhone]
      : [student.phone, student.fatherPhone, student.guardianPhone, student.motherPhone]

  for (const raw of candidates) {
    const trimmed = (raw || '').trim()
    if (!trimmed) continue
    const normalized = normalizePhoneNumber(trimmed)
    if (normalized.length >= 10) return normalized
  }
  return ''
}
