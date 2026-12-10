import { describe, it, expect, beforeEach } from 'vitest'
import { useClassStore } from '@/store/classStore'
import { escapeHtml } from '@/lib/sanitize'
import {
  pdfLogoHTML,
  pdfHeaderHTML,
  pdfPersonPhotoTd,
  buildGenericTablePDF,
  resolvePDFHeaders,
} from './pdfBranding'
import { generateListPDF } from '@/pages/students/admission/listPdfTemplate'
import { generateTeacherListPDF } from '@/pages/teachers/listPdfTemplate'
import { buildAttendancePDFHTML } from '@/pages/attendance/pdfTemplates/attendanceBatchTemplate'
import { generateTabulationPDF } from '@/pages/exams/step4/tabulationPdfTemplate'
import { generateInvigilatorGuardListPDF } from '@/pages/exams/step2/pdfTemplates/invigilatorPdfTemplate'
import { generateRoutineGridPDF } from '@/pages/classes/routinePdfTemplate'
import { generateExamRoutineGridPDF } from '@/pages/exams/step2/pdfTemplates/examRoutinePdfTemplate'
import { generateSingleSalarySlipPDF } from '@/pages/payroll/pdfTemplates/salarySlipPdfTemplate'
import { generateSyllabusPDFHTML } from '@/pages/syllabus/pdfTemplate'
import { buildReportPrintHTML } from '@/pages/reports/utils/reportPrintTemplate'
import type { StudentAdmission } from '@/pages/students/admission/types'
import type { Teacher } from '@/pages/teachers/types'

describe('PDF photo and logo toggles', () => {
  beforeEach(() => {
    useClassStore.setState((state) => ({
      institution: {
        ...state.institution,
        name: 'Sunrise Academy',
        logo: 'https://example.com/school-logo.png',
      },
    }))
  })

  it('pdfLogoHTML and pdfHeaderHTML add and remove the logo cleanly', () => {
    const brand = {
      logo: 'https://example.com/logo.png',
      schoolName: 'Sunrise Academy',
      schoolNameBn: 'সানরাইজ একাডেমি',
      address: 'Dhaka',
      phone: '',
      email: '',
      brandColor: '#6366f1',
    }
    expect(pdfLogoHTML(brand, 32, true)).toContain(escapeHtml('https://example.com/logo.png'))
    expect(pdfLogoHTML(brand, 32, false)).toBe('')
    expect(pdfHeaderHTML(brand, { showLogo: true })).toContain('<img src=')
    expect(pdfHeaderHTML(brand, { showLogo: false })).not.toContain('<img src=')
  })

  it('pdfPersonPhotoTd renders photo img when available and initial fallback when absent', () => {
    expect(pdfPersonPhotoTd('https://example.com/stu.jpg', 'Rahim')).toContain(escapeHtml('https://example.com/stu.jpg'))
    expect(pdfPersonPhotoTd('', 'Rahim')).toContain('>R<')
  })

  it('buildGenericTablePDF toggles photo column in person mode and header logo in logo mode', () => {
    const cols = [{ key: 'name', label: 'Name', labelBn: 'নাম' }]
    const headers = resolvePDFHeaders(['name'], cols, false)
    const rows = [
      { cells: { Name: 'Ayesha' }, photo: 'https://example.com/ayesha.jpg', photoFallbackName: 'Ayesha' },
      { cells: { Name: 'Total' }, isSummary: true },
    ]

    const withPhoto = buildGenericTablePDF({
      title: 'Dues',
      orientation: 'portrait',
      isBn: false,
      headers,
      rows,
      includeImage: true,
      imageMode: 'person',
      preview: true,
    })
    expect(withPhoto.bodyHTML).toContain('>Photo</th>')
    expect(withPhoto.bodyHTML).toContain(escapeHtml('https://example.com/ayesha.jpg'))

    const withoutPhoto = buildGenericTablePDF({
      title: 'Dues',
      orientation: 'portrait',
      isBn: false,
      headers,
      rows,
      includeImage: false,
      imageMode: 'person',
      preview: true,
    })
    expect(withoutPhoto.bodyHTML).not.toContain('>Photo<')
    expect(withoutPhoto.bodyHTML).not.toContain('ayesha.jpg')

    const withLogo = buildGenericTablePDF({
      title: 'Expenses',
      orientation: 'portrait',
      isBn: false,
      headers,
      rows: [{ cells: { Name: 'Paper' } }],
      includeImage: true,
      imageMode: 'logo',
    })
    expect(withLogo.bodyHTML).toContain(escapeHtml('https://example.com/school-logo.png'))

    const withoutLogo = buildGenericTablePDF({
      title: 'Expenses',
      orientation: 'portrait',
      isBn: false,
      headers,
      rows: [{ cells: { Name: 'Paper' } }],
      includeImage: false,
      imageMode: 'logo',
    })
    expect(withoutLogo.bodyHTML).not.toContain('school-logo.png')
  })

  it('toggles student photo in generateListPDF and teacher photo in generateTeacherListPDF', () => {
    const student: StudentAdmission = {
      id: 'STU-1',
      nameEn: 'Karim Uddin',
      nameBn: 'করিম উদ্দিন',
      gender: 'male',
      dob: '2012-01-01',
      birthCertNo: '123',
      religion: 'Islam',
      bloodGroup: 'A+',
      phone: '01700000000',
      email: '',
      presentAddress: '',
      permanentAddress: '',
      district: '',
      fatherNameEn: 'Father',
      fatherNameBn: '',
      fatherPhone: '',
      motherNameEn: 'Mother',
      motherNameBn: '',
      motherPhone: '',
      previousSchool: '',
      class: '6',
      section: 'A',
      roll: '1',
      academicYear: '2025-26',
      admissionDate: '2025-01-01',
      status: 'approved',
      photo: 'https://example.com/karim.jpg',
    }

    const stuOn = generateListPDF([student], {
      title: 'Students',
      selectedCols: ['serial', 'nameEn'],
      emptyRows: 0,
      emptyColumns: [],
      orientation: 'landscape',
      isBn: false,
      includeImage: true,
    })
    expect(stuOn).toContain(escapeHtml('https://example.com/karim.jpg'))

    const stuOff = generateListPDF([student], {
      title: 'Students',
      selectedCols: ['serial', 'nameEn'],
      emptyRows: 0,
      emptyColumns: [],
      orientation: 'landscape',
      isBn: false,
      includeImage: false,
    })
    expect(stuOff).not.toContain('karim.jpg')
    expect(stuOff).not.toContain('>Photo<')

    const teacher: Teacher = {
      id: 'TCH-1',
      nameEn: 'Nadia Islam',
      nameBn: 'নাদিয়া ইসলাম',
      gender: 'female',
      dob: '1990-01-01',
      nidNo: '999',
      religion: 'Islam',
      bloodGroup: 'B+',
      phone: '01800000000',
      email: 'nadia@example.com',
      presentAddress: '',
      permanentAddress: '',
      district: '',
      departmentId: 'DEPT-1',
      designation: 'Lecturer',
      qualification: 'MSc',
      experience: '5y',
      joiningDate: '2020-01-01',
      salary: 30000,
      inTime: '08:00',
      outTime: '14:00',
      status: 'active',
      photo: 'https://example.com/nadia.jpg',
    }

    const tchOn = generateTeacherListPDF(
      [teacher],
      {
        title: 'Teachers',
        selectedCols: ['serial', 'nameEn'],
        emptyRows: 0,
        emptyColumns: [],
        orientation: 'landscape',
        isBn: false,
        includeImage: true,
      },
      [{ id: 'DEPT-1', name: 'Science', nameBn: 'বিজ্ঞান' }]
    )
    expect(tchOn).toContain(escapeHtml('https://example.com/nadia.jpg'))

    const tchOff = generateTeacherListPDF(
      [teacher],
      {
        title: 'Teachers',
        selectedCols: ['serial', 'nameEn'],
        emptyRows: 0,
        emptyColumns: [],
        orientation: 'landscape',
        isBn: false,
        includeImage: false,
      },
      [{ id: 'DEPT-1', name: 'Science', nameBn: 'বিজ্ঞান' }]
    )
    expect(tchOff).not.toContain('nadia.jpg')
    expect(tchOff).not.toContain('>Photo<')
  })

  it('toggles photos and logos in attendance, tabulation, invigilator, routine, salary slip, syllabus, and reports PDFs', () => {
    const attOn = buildAttendancePDFHTML({
      type: 'student',
      records: [
        {
          id: 'STU-1',
          nameEn: 'Rafi',
          photo: 'https://example.com/rafi.jpg',
          class: '5',
          section: 'A',
          days: [{ date: '2026-01-01', status: 'present' }],
        },
      ],
      dateFrom: '2026-01-01',
      dateTo: '2026-01-01',
      rangeDays: ['2026-01-01'],
      opts: { title: 'Attendance', orientation: 'landscape', isBn: false, includeImage: true },
    })
    const attOff = buildAttendancePDFHTML({
      type: 'student',
      records: [
        {
          id: 'STU-1',
          nameEn: 'Rafi',
          photo: 'https://example.com/rafi.jpg',
          class: '5',
          section: 'A',
          days: [{ date: '2026-01-01', status: 'present' }],
        },
      ],
      dateFrom: '2026-01-01',
      dateTo: '2026-01-01',
      rangeDays: ['2026-01-01'],
      opts: { title: 'Attendance', orientation: 'landscape', isBn: false, includeImage: false },
    })
    expect(attOn).toContain(escapeHtml('https://example.com/rafi.jpg'))
    expect(attOff).not.toContain('rafi.jpg')

    const tabOn = generateTabulationPDF(
      [
        {
          student: { id: 'STU-1', nameEn: 'Tariq', nameBn: 'তারিক', roll: '1', photo: 'https://example.com/tariq.jpg' },
          subjectMarks: [{ subjectName: 'Math', fullMarks: 100, obtained: 90, passed: true }],
          totalObtained: 90,
          totalFullMarks: 100,
          avgMark: 90,
          percentage: 90,
          gpa: 5,
          classRank: 1,
          sectionRank: 1,
          passedAll: true,
        },
      ],
      { selectedCols: ['roll', 'obtained'], orientation: 'landscape', isBn: false, includeImage: true }
    )
    const tabOff = generateTabulationPDF(
      [
        {
          student: { id: 'STU-1', nameEn: 'Tariq', nameBn: 'তারিক', roll: '1', photo: 'https://example.com/tariq.jpg' },
          subjectMarks: [{ subjectName: 'Math', fullMarks: 100, obtained: 90, passed: true }],
          totalObtained: 90,
          totalFullMarks: 100,
          avgMark: 90,
          percentage: 90,
          gpa: 5,
          classRank: 1,
          sectionRank: 1,
          passedAll: true,
        },
      ],
      { selectedCols: ['roll', 'obtained'], orientation: 'landscape', isBn: false, includeImage: false }
    )
    expect(tabOn).toContain(escapeHtml('https://example.com/tariq.jpg'))
    expect(tabOff).not.toContain('tariq.jpg')

    const invOn = generateInvigilatorGuardListPDF(
      {
        type: 'room',
        examName: 'Mid Term',
        days: [
          {
            date: '2026-02-01',
            dateFormatted: '1 Feb',
            rows: [{ room: '101', teacher: 'Hasan', photo: 'https://example.com/hasan.jpg', subject: 'Math', capacity: 30, shift: 'Morning' }],
          },
        ],
      },
      { title: 'Guard', selectedCols: ['room', 'teacher'], emptyRows: 0, emptyColumns: [], orientation: 'portrait', isBn: false, includeImage: true }
    )
    const invOff = generateInvigilatorGuardListPDF(
      {
        type: 'room',
        examName: 'Mid Term',
        days: [
          {
            date: '2026-02-01',
            dateFormatted: '1 Feb',
            rows: [{ room: '101', teacher: 'Hasan', photo: 'https://example.com/hasan.jpg', subject: 'Math', capacity: 30, shift: 'Morning' }],
          },
        ],
      },
      { title: 'Guard', selectedCols: ['room', 'teacher'], emptyRows: 0, emptyColumns: [], orientation: 'portrait', isBn: false, includeImage: false }
    )
    expect(invOn).toContain(escapeHtml('https://example.com/hasan.jpg'))
    expect(invOff).not.toContain('hasan.jpg')

    const slipOn = generateSingleSalarySlipPDF(
      {
        id: 'TCH-1',
        nameEn: 'Nadia',
        photo: 'https://example.com/nadia-slip.jpg',
        departmentId: 'Science',
        salary: 25000,
        facilityTotal: 0,
        facilityDetails: [],
        bonus: 0,
        festivalBonus: 0,
        applyDeductionRule: false,
        fundContributionPercent: 0,
      },
      '2026-01',
      { orientation: 'portrait', isBn: false, includeImage: true }
    )
    const slipOff = generateSingleSalarySlipPDF(
      {
        id: 'TCH-1',
        nameEn: 'Nadia',
        photo: 'https://example.com/nadia-slip.jpg',
        departmentId: 'Science',
        salary: 25000,
        facilityTotal: 0,
        facilityDetails: [],
        bonus: 0,
        festivalBonus: 0,
        applyDeductionRule: false,
        fundContributionPercent: 0,
      },
      '2026-01',
      { orientation: 'portrait', isBn: false, includeImage: false }
    )
    expect(slipOn).toContain(escapeHtml('https://example.com/nadia-slip.jpg'))
    expect(slipOff).not.toContain('nadia-slip.jpg')

    const routineOpts = { title: 'Routine', selectedCols: ['subject'], emptyRows: 0, emptyColumns: [], orientation: 'landscape' as const, isBn: false }
    const routineGrid = { activeDays: [{ name: 'Sun', nameBn: 'রবি', index: 0 }], totalPeriods: 1, periodTimes: [{ start: '09:00', end: '09:45' }], grid: [[{ subject: 'Math', teacher: 'T' }]] }
    expect(generateRoutineGridPDF(routineGrid, { ...routineOpts, includeImage: true })).toContain(escapeHtml('https://example.com/school-logo.png'))
    expect(generateRoutineGridPDF(routineGrid, { ...routineOpts, includeImage: false })).not.toContain('school-logo.png')

    const examGrid = { dates: [{ date: '2026-05-01', weekday: 'Fri' }], classNames: ['Class 6'], grid: { '2026-05-01': { 'Class 6': [{ subject: 'Math', section: 'A', time: '10:00', room: '101' }] } }, examName: 'Final', examDateRange: '' }
    expect(generateExamRoutineGridPDF(examGrid, { ...routineOpts, includeImage: true })).toContain(escapeHtml('https://example.com/school-logo.png'))
    expect(generateExamRoutineGridPDF(examGrid, { ...routineOpts, includeImage: false })).not.toContain('school-logo.png')

    const syllabusData = { className: '6', subjectName: 'Math', sessionId: '2025-26', chapters: [] }
    expect(generateSyllabusPDFHTML(syllabusData, false, { orientation: 'portrait', showChapterDesc: true, showTopicDesc: true, showPhoto: true })).toContain(escapeHtml('https://example.com/school-logo.png'))
    expect(generateSyllabusPDFHTML(syllabusData, false, { orientation: 'portrait', showChapterDesc: true, showTopicDesc: true, showPhoto: false })).not.toContain('school-logo.png')

    const repCols = [{ key: 'name', label: 'Name', labelBn: 'নাম' }]
    const repRows = [{ name: 'Row 1' }]
    expect(buildReportPrintHTML(repCols, repRows, { title: 'Report', selectedCols: ['name'], emptyRows: 0, emptyColumns: [], orientation: 'portrait', isBn: false, includeImage: true })).toContain(escapeHtml('https://example.com/school-logo.png'))
    expect(buildReportPrintHTML(repCols, repRows, { title: 'Report', selectedCols: ['name'], emptyRows: 0, emptyColumns: [], orientation: 'portrait', isBn: false, includeImage: false })).not.toContain('school-logo.png')
  })
})
