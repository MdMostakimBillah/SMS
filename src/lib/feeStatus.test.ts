import { describe, it, expect } from 'vitest'
import { computeCategoryFeeStatuses } from './feeStatus'
import type { StudentAdmission } from '@/pages/students/admission/types'
import type { FeeCategory, FeePayment, FeeStructure } from '@/store/feeStore'
import type { ClassInfo } from '@/store/classStore'

const mkStudent = (id: string, nameEn: string, cls = 'Class 5', section = 'A'): StudentAdmission => ({
  id,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  status: 'approved',
  active: true,
  photo: '',
  nameEn,
  nameBn: '',
  dob: '',
  gender: 'Male',
  bloodGroup: '',
  religion: 'Islam',
  nationality: 'Bangladeshi',
  phone: '01700000000',
  email: '',
  class: cls,
  section,
  roll: '1',
  academicYear: '2026',
  previousSchool: '',
  admissionDate: '2026-01-01',
  presentAddress: '',
  permanentAddress: '',
  district: '',
  fatherNameEn: '',
  fatherNameBn: '',
  fatherOccupation: '',
  fatherPhone: '',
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
})

const CLASSES: ClassInfo[] = [
  {
    id: 'CLS-5',
    name: 'Class 5',
    nameBn: '৫ম শ্রেণি',
    sections: [{ id: 'SEC-5A', name: 'A', seatQuantity: 40, classTeacherId: 'TCH-1', subjectIds: [] }],
    subjectIds: [],
    createdAt: '',
    updatedAt: '',
  },
]

const CATEGORIES: FeeCategory[] = [
  { id: 'cat-tuition', name: 'Tuition Fee', nameBn: 'মাসিক বেতন', description: '', descriptionBn: '', type: 'monthly', isActive: true, createdAt: '' },
  { id: 'cat-exam', name: 'Exam Fee', nameBn: 'পরীক্ষার ফি', description: '', descriptionBn: '', type: 'onetime', isActive: true, createdAt: '' },
]

const STRUCTURES: FeeStructure[] = [
  { id: 'fs-tuition', name: 'Tuition Fee', nameBn: 'মাসিক বেতন', class: 'Class 5', academicYear: '2026', amount: 1500, description: '', descriptionBn: '', isActive: true, type: 'monthly', categoryId: 'cat-tuition', createdAt: '' },
  { id: 'fs-exam', name: 'Exam Fee', nameBn: 'পরীক্ষার ফি', class: 'Class 5', academicYear: '2026', amount: 500, description: '', descriptionBn: '', isActive: true, type: 'onetime', categoryId: 'cat-exam', createdAt: '' },
]

describe('computeCategoryFeeStatuses', () => {
  it('computes paid vs due per fee category without exposing amounts', () => {
    const s1 = mkStudent('S1', 'Rahim')
    const s2 = mkStudent('S2', 'Karim')
    const payments: FeePayment[] = [
      { id: 'P1', studentId: 'S1', feeStructureId: 'fs-tuition', amount: 1500, discount: 0, paidAt: '2026-03-05', forMonth: '2026-03', method: 'cash', reference: '', note: '', collectedBy: 'Admin', createdAt: '2026-03-05' },
      { id: 'P2', studentId: 'S1', feeStructureId: 'fs-exam', amount: 500, discount: 0, paidAt: '2026-03-05', method: 'cash', reference: '', note: '', collectedBy: 'Admin', createdAt: '2026-03-05' },
      { id: 'P3', studentId: 'S2', feeStructureId: 'fs-tuition', amount: 1000, discount: 0, paidAt: '2026-03-05', forMonth: '2026-03', method: 'cash', reference: '', note: '', collectedBy: 'Admin', createdAt: '2026-03-05' },
    ]

    const result = computeCategoryFeeStatuses({
      students: [s1, s2],
      categories: CATEGORIES,
      structures: STRUCTURES,
      payments,
      waivers: [],
      classes: CLASSES,
      session: '2026',
      selectedMonth: 2, // March
    })

    expect(result.feeCategories.map((c) => c.name)).toEqual(['Tuition Fee', 'Exam Fee'])
    expect(result.rows[0].statuses).toEqual({ 'cat-tuition': 'paid', 'cat-exam': 'paid' })
    expect(result.rows[0].overall).toBe('paid')

    expect(result.rows[1].statuses).toEqual({ 'cat-tuition': 'due', 'cat-exam': 'due' })
    expect(result.rows[1].overall).toBe('due')
  })
})
