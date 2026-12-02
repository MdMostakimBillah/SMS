import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TestWrapper } from '@/test-wrapper'
import ReportsPage from './index'
import { useAdmissionStore } from '@/store/admissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useClassStore } from '@/store/classStore'
import { useAttendanceStore } from '@/store/attendanceStore'
import { useFeeStore } from '@/store/feeStore'
import { useExpenseStore } from '@/store/expenseStore'
import { useExamStore } from '@/store/examStore'
import { XLSX } from '@/lib/excelExport'
import * as pdfLib from '@/lib/pdf'

vi.mock('@/lib/excelExport', () => ({
  XLSX: {
    utils: {
      json_to_sheet: vi.fn(() => ({ _sheets: new Map() })),
    },
    writeFile: vi.fn(),
  },
}))

vi.mock('@/lib/pdf', () => ({
  openPrintWindow: vi.fn(),
}))

let mockAllowExport = true
let mockAllowPrint = true
vi.mock('@/hooks/usePermission', () => ({
  usePermission: () => ({
    canExport: () => mockAllowExport,
    canPrint: () => mockAllowPrint,
    canRead: () => true,
  }),
}))

describe('ReportsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAllowExport = true
    mockAllowPrint = true
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem('edutech_storage_mode', 'local_computer')

    useAdmissionStore.persist.clearStorage()
    useTeacherStore.persist.clearStorage()
    useClassStore.persist.clearStorage()
    useAttendanceStore.persist.clearStorage()
    useFeeStore.persist.clearStorage()
    useExpenseStore.persist.clearStorage()
    useExamStore.persist.clearStorage()

    const today = new Date().toISOString().split('T')[0]

    useClassStore.setState({
      institution: {
        ...useClassStore.getState().institution,
        name: 'Model High School',
        currentSession: '2026',
      },
      classes: [
        {
          id: 'cls-8',
          name: 'Class 8',
          nameBn: 'অষ্টম শ্রেণি',
          sections: [],
          subjectIds: [],
          startTime: '08:00',
          endTime: '14:00',
          createdAt: today,
          updatedAt: today,
        },
      ],
    })

    useAdmissionStore.setState({
      students: [
        {
          id: 'STU-01',
          nameEn: 'Tahmid Rahman',
          nameBn: 'তাহমিদ রহমান',
          status: 'approved',
          active: true,
          class: 'Class 8',
          section: 'A',
          roll: '01',
          gender: 'Male',
          guardianPhone: '01711000001',
          academicYear: '2026',
          admissionDate: today,
          createdAt: today,
          updatedAt: today,
        } as any,
        {
          id: 'STU-02',
          nameEn: 'Samia Akter',
          nameBn: 'সামিয়া আক্তার',
          status: 'pending',
          active: true,
          class: 'Class 8',
          section: 'B',
          roll: '02',
          gender: 'Female',
          guardianPhone: '01711000002',
          academicYear: '2026',
          admissionDate: today,
          createdAt: today,
          updatedAt: today,
        } as any,
      ],
    })

    useTeacherStore.setState({
      teachers: [
        {
          id: 'TCH-01',
          nameEn: 'Kamrul Hasan',
          nameBn: 'কামরুল হাসান',
          status: 'active',
          designation: 'Head Teacher',
          departmentId: 'dept-1',
          phone: '01811000001',
          salary: 40000,
          joiningDate: '2022-01-01',
        } as any,
      ],
      departments: [{ id: 'dept-1', name: 'Administration', nameBn: 'প্রশাসন', head: 'Kamrul Hasan', createdAt: '', updatedAt: '' }],
    })

    useAttendanceStore.setState({
      attendance: {
        [today]: {
          'STU-01': { status: 'present', punches: [] },
        },
      },
    })

    useFeeStore.setState({
      payments: [
        {
          id: 'PAY-1',
          studentId: 'STU-01',
          feeStructureId: 'FEE-1',
          amount: 1500,
          discount: 0,
          paidAt: today,
          method: 'cash',
          receiptNo: '000001',
          reference: 'R1',
          note: '',
          collectedBy: 'Admin',
          createdAt: today,
        },
      ],
      structures: [
        {
          id: 'FEE-1',
          name: 'Tuition Fee',
          nameBn: 'বেতন',
          class: 'Class 8',
          academicYear: '2026',
          amount: 1500,
          description: '',
          descriptionBn: '',
          isActive: true,
          type: 'monthly',
          createdAt: today,
        },
      ],
    })

    useExpenseStore.setState({
      expenses: [
        {
          id: 'EXP-1',
          categoryId: 'CAT-1',
          amount: 400,
          date: today,
          description: 'Stationery',
          descriptionBn: 'স্টেশনারি',
          paymentMethod: 'cash',
          isRecurring: false,
          recurringMonths: [],
          academicYear: '2026',
          createdBy: 'Admin',
          createdAt: today,
          isActive: true,
        },
      ],
      categories: [{ id: 'CAT-1', name: 'Supplies', nameBn: 'সরবরাহ', icon: 'box', isSystem: false, isActive: true, createdAt: today }],
    })

    useExamStore.setState({
      examConfigs: [
        {
          id: 'EX-1',
          name: 'Annual Exam 2026',
          nameBn: 'বার্ষিক পরীক্ষা ২০২৬',
          type: 'annual',
          session: '2026',
          startDate: today,
          endDate: today,
          isActive: true,
          isPublished: true,
          publishedAt: today,
          publishedClasses: ['cls-8'],
          createdAt: today,
        },
      ],
      subjectMarkConfigs: [
        {
          id: 'MC-1',
          examId: 'EX-1',
          classId: 'cls-8',
          subjectId: 'SUB-1',
          fullMarks: 100,
          passMarks: 33,
          subExams: [],
        },
      ],
      studentMarks: [
        {
          id: 'SM-1',
          examId: 'EX-1',
          studentId: 'STU-01',
          subjectId: 'SUB-1',
          classId: 'cls-8',
          sectionId: '',
          subExamMarks: {},
          totalMarks: 90,
          grade: 'A+',
          enteredAt: today,
          updatedAt: today,
        },
      ],
    })
  })

  it('switches across all 5 report categories and filters rows accurately', async () => {
    const user = userEvent.setup()

    render(
      <TestWrapper>
        <ReportsPage />
      </TestWrapper>
    )

    // Default: Student Reports
    expect(screen.getByText('Tahmid Rahman')).toBeInTheDocument()
    expect(screen.getByText('Samia Akter')).toBeInTheDocument()

    const searchInput = screen.getByPlaceholderText(/Search by name|নাম, আইডি/i)
    await user.type(searchInput, 'Tahmid')
    expect(screen.getByText('Tahmid Rahman')).toBeInTheDocument()
    expect(screen.queryByText('Samia Akter')).not.toBeInTheDocument()

    // Teacher Reports
    await user.click(screen.getByRole('button', { name: /Teacher Reports|শিক্ষক রিপোর্ট/i }))
    await waitFor(() => {
      expect(screen.getByText('Kamrul Hasan')).toBeInTheDocument()
    })

    // Attendance Reports
    await user.click(screen.getByRole('button', { name: /Attendance Reports|উপস্থিতি রিপোর্ট/i }))
    await waitFor(() => {
      expect(screen.getAllByText('100%').length).toBeGreaterThanOrEqual(2)
    })

    // Financial Reports
    await user.click(screen.getByRole('button', { name: /Financial Reports|আর্থিক রিপোর্ট/i }))
    await waitFor(() => {
      expect(screen.getByText('৳1,500')).toBeInTheDocument()
      expect(screen.getByText('৳400')).toBeInTheDocument()
      expect(screen.getByText('৳1,100')).toBeInTheDocument()
    })

    // Exam Reports
    await user.click(screen.getByRole('button', { name: /Exam Reports|পরীক্ষা রিপোর্ট/i }))
    await waitFor(() => {
      expect(screen.getAllByText('Annual Exam 2026').length).toBeGreaterThanOrEqual(2)
      expect(screen.getByText('A+')).toBeInTheDocument()
    })
  })

  it('exports reports to Excel and triggers PDF / Print modal flow', async () => {
    const user = userEvent.setup()

    render(
      <TestWrapper>
        <ReportsPage />
      </TestWrapper>
    )

    // Export Excel
    await user.click(screen.getByRole('button', { name: /Export Excel|এক্সেল/i }))
    expect(XLSX.utils.json_to_sheet).toHaveBeenCalled()
    expect(XLSX.writeFile).toHaveBeenCalled()

    // Open PDF Options modal and print
    await user.click(screen.getByRole('button', { name: /PDF \/ Print|PDF \/ প্রিন্ট/i }))
    const confirmPdfBtn = await screen.findByRole('button', { name: /Download PDF|PDF ডাউনলোড/i })
    await user.click(confirmPdfBtn)
    expect(pdfLib.openPrintWindow).toHaveBeenCalled()
  })

  it('hides export and print actions when reports export/print permissions are denied', () => {
    mockAllowExport = false
    mockAllowPrint = false

    render(
      <TestWrapper>
        <ReportsPage />
      </TestWrapper>
    )

    expect(screen.queryByRole('button', { name: /Export Excel|এক্সেল/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /PDF \/ Print|PDF \/ প্রিন্ট/i })).not.toBeInTheDocument()
  })
})
