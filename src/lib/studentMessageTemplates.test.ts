import { describe, it, expect } from 'vitest'
import {
  buildStudentTemplateVars,
  extractCustomTemplateFields,
  resolveTemplateText,
  resolveStudentPhone,
  mapTriggerToSmsType,
} from './studentMessageTemplates'
import type { StudentAdmission } from '@/pages/students/admission/types'

const sampleStudent: StudentAdmission = {
  id: 'STU-101',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  status: 'approved',
  active: true,
  photo: '',
  nameEn: 'Ayesha Rahman',
  nameBn: 'আয়েশা রহমান',
  dob: '',
  gender: 'Female',
  bloodGroup: 'A+',
  religion: 'Islam',
  nationality: 'Bangladeshi',
  phone: '01711223344',
  email: '',
  class: '5',
  section: 'A',
  roll: '12',
  academicYear: '2026',
  previousSchool: '',
  admissionDate: '2026-01-01',
  presentAddress: '',
  permanentAddress: '',
  district: 'Dhaka',
  fatherNameEn: 'Mizanur Rahman',
  fatherNameBn: 'মিজানুর রহমান',
  fatherOccupation: '',
  fatherPhone: '01811223344',
  fatherNid: '',
  motherNameEn: '',
  motherNameBn: '',
  motherOccupation: '',
  motherPhone: '',
  motherNid: '',
  guardianName: '',
  guardianRelation: '',
  guardianPhone: '01911223344',
  teacherId: '',
}

describe('studentMessageTemplates', () => {
  it('builds student template variables and resolves text safely', () => {
    const vars = buildStudentTemplateVars(sampleStudent, {
      schoolName: 'Sunrise Academy',
      classLabel: 'Class 5',
      customValues: { message: 'School opens Sunday.' },
    })

    const out = resolveTemplateText(
      'Dear {student_name} ({class}-{section}, Roll {roll}), {message} - {school_name}',
      vars
    )
    expect(out).toBe('Dear Ayesha Rahman (Class 5-A, Roll 12), School opens Sunday. - Sunrise Academy')
  })

  it('extracts only non-automatic custom template fields without duplicates', () => {
    const fields = extractCustomTemplateFields(
      'Exam Notice - {school_name}',
      'Dear {student_name}, {exam_name} starts {start_date} to {end_date}. Exam: {exam_name}.'
    )
    expect(fields).toEqual(['exam_name', 'start_date', 'end_date'])
  })

  it('resolves normalized BD mobile numbers for primary vs father target', () => {
    expect(resolveStudentPhone(sampleStudent, 'primary')).toBe('8801711223344')
    expect(resolveStudentPhone(sampleStudent, 'father')).toBe('8801811223344')
  })

  it('maps template trigger types to SMS categories', () => {
    expect(mapTriggerToSmsType('exam_schedule')).toBe('exam')
    expect(mapTriggerToSmsType('due_reminder')).toBe('fee')
    expect(mapTriggerToSmsType('manual')).toBe('manual')
  })
})
