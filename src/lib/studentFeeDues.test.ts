import { describe, it, expect } from 'vitest'
import { computeStudentFeeDueSummary } from './studentFeeDues'
import type { StudentAdmission } from '@/pages/students/admission/types'
import type { FeePayment, FeeStructure, FeeWaiver } from '@/store/feeStore'
import type { ClassInfo } from '@/store/classStore'

function mkStudent(id: string, billingDate?: string): StudentAdmission {
  return {
    id,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    status: 'approved',
    active: true,
    photo: '',
    nameEn: id,
    nameBn: '',
    dob: '',
    gender: 'Male',
    bloodGroup: 'O+',
    religion: 'Islam',
    nationality: 'Bangladeshi',
    phone: '01711111111',
    email: '',
    class: 'Class 5',
    section: 'A',
    roll: '1',
    academicYear: '2026',
    previousSchool: '',
    admissionDate: '2026-01-01',
    billingDate,
    presentAddress: '',
    permanentAddress: '',
    district: 'Dhaka',
    fatherNameEn: 'Father',
    fatherNameBn: '',
    fatherOccupation: '',
    fatherPhone: '01811111111',
    fatherNid: '',
    motherNameEn: '',
    motherNameBn: '',
    motherOccupation: '',
    motherPhone: '',
    motherNid: '',
    guardianName: '',
    guardianRelation: '',
    guardianPhone: '',
    teacherId: '',
  }
}

const classes: ClassInfo[] = [
  {
    id: 'CLS-5',
    name: 'Class 5',
    nameBn: 'পঞ্চম শ্রেণি',
    sections: [{ id: 'SEC-5A', name: 'A', seatQuantity: 40, subjectIds: [] }],
    subjectIds: [],
    createdAt: '',
    updatedAt: '',
  },
]

const structures: FeeStructure[] = [
  {
    id: 'fs-tuition',
    name: 'Tuition Fee',
    nameBn: 'টিউশন ফি',
    class: 'Class 5',
    academicYear: '2026',
    amount: 1000,
    description: '',
    descriptionBn: '',
    isActive: true,
    type: 'monthly',
    createdAt: '2026-01-01',
  },
]

describe('studentFeeDues (per-student dues including current month)', () => {
  it('computes unpaid dues from billingDate through current month and deducts paid & waived months', () => {
    const now = new Date(2026, 11, 8) // Dec 8, 2026 (current month = Dec 2026)

    const studentA = mkStudent('STU-A', '2026-10-01') // Oct, Nov, Dec = 3000 total
    const studentB = mkStudent('STU-B', '2026-11-01') // Nov, Dec = 2000 total

    const payments: FeePayment[] = [
      // Student A paid Oct only -> owes Nov + Dec (current month) = 2000
      {
        id: 'p1',
        studentId: 'STU-A',
        feeStructureId: 'fs-tuition',
        amount: 900,
        discount: 100,
        paidAt: '2026-10-10',
        forMonth: '2026-10',
        method: 'cash',
        reference: '',
        note: '',
        collectedBy: 'Admin',
        createdAt: '2026-10-10',
      },
      // Student B paid Nov (500) + Waiver (500 for Nov) -> owes Dec (current month) = 1000
      {
        id: 'p2',
        studentId: 'STU-B',
        feeStructureId: 'fs-tuition',
        amount: 500,
        discount: 0,
        paidAt: '2026-11-10',
        forMonth: '2026-11',
        method: 'cash',
        reference: '',
        note: '',
        collectedBy: 'Admin',
        createdAt: '2026-11-10',
      },
    ]

    const waivers: FeeWaiver[] = [
      {
        id: 'w1',
        studentId: 'STU-B',
        feeStructureId: 'fs-tuition',
        amount: 500,
        reason: 'Scholarship',
        reasonBn: 'বৃত্তি',
        approvedBy: 'Admin',
        createdAt: '2026-11-01',
        forMonth: '2026-11',
      },
    ]

    const resA = computeStudentFeeDueSummary(studentA, {
      structures,
      payments,
      waivers,
      classes,
      currentSession: '2026',
      now,
    })
    expect(resA.totalFee).toBe(3000)
    expect(resA.paidAmount).toBe(1000)
    expect(resA.dueAmount).toBe(2000)
    expect(resA.hasDue).toBe(true)
    expect(resA.monthText).toBe('Nov 2026, Dec 2026')
    expect(resA.feeNamesText).toBe('Tuition Fee')

    const resB = computeStudentFeeDueSummary(studentB, {
      structures,
      payments,
      waivers,
      classes,
      currentSession: '2026',
      now,
    })
    expect(resB.totalFee).toBe(2000)
    expect(resB.paidAmount).toBe(500)
    expect(resB.waivedAmount).toBe(500)
    expect(resB.dueAmount).toBe(1000)
    expect(resB.hasDue).toBe(true)
    expect(resB.monthText).toBe('Dec 2026')
  })

  it('includes current month label and 0 due when student has paid through current month', () => {
    const now = new Date(2026, 11, 8)
    const studentPaid = mkStudent('STU-PAID', '2026-12-01')

    const payments: FeePayment[] = [
      {
        id: 'p-dec',
        studentId: 'STU-PAID',
        feeStructureId: 'fs-tuition',
        amount: 1000,
        discount: 0,
        paidAt: '2026-12-02',
        forMonth: '2026-12',
        method: 'cash',
        reference: '',
        note: '',
        collectedBy: 'Admin',
        createdAt: '2026-12-02',
      },
    ]

    const res = computeStudentFeeDueSummary(studentPaid, {
      structures,
      payments,
      waivers: [],
      classes,
      currentSession: '2026',
      now,
    })

    expect(res.dueAmount).toBe(0)
    expect(res.hasDue).toBe(false)
    expect(res.currentMonthLabel).toBe('Dec 2026')
    expect(res.monthText).toBe('Dec 2026')
  })
})
