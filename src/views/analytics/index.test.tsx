import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TestWrapper } from '@/test-wrapper'
import AnalyticsPage from './index'
import { useAdmissionStore } from '@/store/admissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useClassStore } from '@/store/classStore'
import { useAttendanceStore } from '@/store/attendanceStore'
import { useExamStore } from '@/store/examStore'
import { useFeeStore } from '@/store/feeStore'
import { useExpenseStore } from '@/store/expenseStore'

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>()
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="responsive-chart">{children}</div>
    ),
  }
})

describe('AnalyticsPage', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem('edutech_storage_mode', 'local_computer')
    useAdmissionStore.persist.clearStorage()
    useTeacherStore.persist.clearStorage()
    useClassStore.persist.clearStorage()
    useAttendanceStore.persist.clearStorage()
    useExamStore.persist.clearStorage()
    useFeeStore.persist.clearStorage()
    useExpenseStore.persist.clearStorage()

    const today = new Date().toISOString().split('T')[0]

    useClassStore.setState({
      institution: {
        ...useClassStore.getState().institution,
        currentSession: '2026',
      },
      classes: [
        {
          id: 'cls-8',
          name: 'Class 8',
          nameBn: 'অষ্টম শ্রেণি',
          sections: [],
          subjectIds: ['sub-math'],
          startTime: '08:00',
          endTime: '14:00',
          createdAt: '2026-01-01',
          updatedAt: '2026-01-01',
        },
        {
          id: 'cls-9',
          name: 'Class 9',
          nameBn: 'নবম শ্রেণি',
          sections: [],
          subjectIds: ['sub-math'],
          startTime: '08:00',
          endTime: '14:00',
          createdAt: '2026-01-01',
          updatedAt: '2026-01-01',
        },
      ],
    })

    useAdmissionStore.setState({
      students: [
        {
          id: 'stu-1',
          nameEn: 'Tahmid Rahman',
          nameBn: 'তাহমিদ',
          status: 'approved',
          active: true,
          class: 'Class 8',
          section: 'A',
          roll: '01',
          gender: 'Male',
          academicYear: '2026',
          createdAt: today,
          updatedAt: today,
        } as any,
        {
          id: 'stu-2',
          nameEn: 'Nusrat Jahan',
          nameBn: 'নুসরাত',
          status: 'approved',
          active: true,
          class: 'Class 9',
          section: 'A',
          roll: '02',
          gender: 'Female',
          academicYear: '2026',
          createdAt: today,
          updatedAt: today,
        } as any,
      ],
    })

    useTeacherStore.setState({
      teachers: [
        {
          id: 't-1',
          nameEn: 'Rafiqul Islam',
          nameBn: 'রফিকুল',
          status: 'active',
          departmentId: 'dept-1',
          designation: 'Senior Teacher',
          salary: 30000,
        } as any,
      ],
      departments: [{ id: 'dept-1', name: 'Science', nameBn: 'বিজ্ঞান', head: 'Rafiqul Islam', createdAt: '', updatedAt: '' }],
      subjects: [{ id: 'sub-math', name: 'Mathematics', nameBn: 'গণিত', departmentId: 'dept-1', departmentIds: ['dept-1'], createdAt: '', updatedAt: '' }],
    })

    useAttendanceStore.setState({
      attendance: {
        [today]: {
          'stu-1': { status: 'present', punches: [] },
          'stu-2': { status: 'absent', punches: [] },
        },
      },
    })

    useFeeStore.setState({
      payments: [
        {
          id: 'pay-1',
          studentId: 'stu-1',
          feeStructureId: 'fee-1',
          amount: 2500,
          discount: 0,
          paidAt: today,
          method: 'cash',
          reference: 'REF1',
          note: '',
          collectedBy: 'Admin',
          createdAt: today,
        },
      ],
      structures: [
        {
          id: 'fee-1',
          name: 'Monthly Tuition',
          nameBn: 'মাসিক বেতন',
          class: 'Class 8',
          academicYear: '2026',
          amount: 2500,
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
          id: 'exp-1',
          categoryId: 'cat-1',
          amount: 1000,
          date: today,
          description: 'Electricity bill',
          descriptionBn: 'বিদ্যুৎ বিল',
          paymentMethod: 'cash',
          isRecurring: false,
          recurringMonths: [],
          academicYear: '2026',
          createdBy: 'Admin',
          createdAt: today,
          isActive: true,
        },
      ],
      categories: [{ id: 'cat-1', name: 'Utilities', nameBn: 'ইউটিলিটি', icon: 'zap', isSystem: false, isActive: true, createdAt: today }],
    })

    useExamStore.setState({
      examConfigs: [
        {
          id: 'ex-1',
          name: 'Midterm 2026',
          nameBn: 'মধ্য-বার্ষিক ২০২৬',
          type: 'midterm',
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
          id: 'mc-1',
          examId: 'ex-1',
          classId: 'cls-8',
          subjectId: 'sub-math',
          fullMarks: 100,
          passMarks: 33,
          subExams: [],
        },
      ],
      studentMarks: [
        {
          id: 'sm-1',
          examId: 'ex-1',
          studentId: 'stu-1',
          subjectId: 'sub-math',
          classId: 'cls-8',
          sectionId: '',
          subExamMarks: {},
          totalMarks: 86,
          grade: 'A+',
          enteredAt: today,
          updatedAt: today,
        },
      ],
    })
  })

  it('renders Analytics overview KPI metrics from store data and switches tabs cleanly', async () => {
    const user = userEvent.setup()

    render(
      <TestWrapper>
        <AnalyticsPage />
      </TestWrapper>
    )

    expect(screen.getByText(/Analytics & Insights|প্রতিষ্ঠান বিশ্লেষণ/i)).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(screen.getByText('৳1,500')).toBeInTheDocument()

    // Switch to Attendance tab
    await user.click(screen.getByRole('button', { name: /^Attendance$|^উপস্থিতি$/i }))
    await waitFor(() => {
      expect(screen.getByText(/Class-wise Attendance Summary|শ্রেণিভিত্তিক উপস্থিতি/i)).toBeInTheDocument()
    })

    // Switch to Academics tab
    await user.click(screen.getByRole('button', { name: /^Academics$|^একাডেমিক$/i }))
    await waitFor(() => {
      expect(screen.getByText(/Grade Distribution \(A\+ to F\)|গ্রেড বণ্টন \(A\+/i)).toBeInTheDocument()
      expect(screen.getByText('Mathematics')).toBeInTheDocument()
    })

    // Switch to Finance tab
    await user.click(screen.getByRole('button', { name: /^Finance$|^অর্থ ও হিসাব$/i }))
    await waitFor(() => {
      expect(screen.getByText(/Fee Structure Collection vs Target|ফি খাত অনুযায়ী আদায়/i)).toBeInTheDocument()
    })
  })

  it('filters active student KPI and attendance rate when a specific class is selected', async () => {
    const user = userEvent.setup()

    render(
      <TestWrapper>
        <AnalyticsPage />
      </TestWrapper>
    )

    const classSelect = screen.getByLabelText(/Filter by Class|শ্রেণি ফিল্টার/i)
    await user.selectOptions(classSelect, 'Class 8')

    await waitFor(() => {
      expect(screen.getByText('100%')).toBeInTheDocument()
    })
  })
})
