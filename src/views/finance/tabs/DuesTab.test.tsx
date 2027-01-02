import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from '@/lib/router'
import { DuesTab } from './DuesTab'
import { AuthContext, type AuthContextType } from '@/contexts/AuthContext'
import { useFeeStore } from '@/store/feeStore'
import { useAdmissionStore } from '@/store/admissionStore'
import { useClassStore } from '@/store/classStore'
import { useMessageStore } from '@/store/messageStore'
import { useMessageTemplateStore } from '@/store/messageTemplateStore'
import { useSmsStore } from '@/store/smsStore'

const renderWithRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)

vi.mock('@/hooks/usePermission', () => ({
  usePermission: () => ({
    canCreate: () => true,
    canEdit: () => true,
    canDelete: () => true,
    canExport: () => true,
    canPrint: () => true,
  }),
}))

vi.mock('@/hooks/useBn', () => ({
  useBn: () => false,
}))

describe('DuesTab Filters and Table', () => {
  const currentYear = new Date().getFullYear()
  const currentSession = String(currentYear)
  const currentMonthIdx = new Date().getMonth()

  const mockStudents = [
    {
      id: 'STU-001',
      nameEn: 'Arafat Rahman',
      nameBn: 'আরাফাত রহমান',
      class: 'Class 9',
      section: 'A',
      roll: '01',
      photo: '',
      status: 'approved' as const,
      active: true,
      academicYear: currentSession,
    },
    {
      id: 'STU-002',
      nameEn: 'Nusrat Jahan',
      nameBn: 'নুসরাত জাহান',
      class: 'Class 9',
      section: 'A',
      roll: '02',
      photo: '',
      status: 'approved' as const,
      active: true,
      academicYear: currentSession,
    },
    {
      id: 'STU-003',
      nameEn: 'Tanvir Ahmed',
      nameBn: 'তানভীর আহমেদ',
      class: 'Class 9',
      section: 'A',
      roll: '03',
      photo: '',
      status: 'approved' as const,
      active: true,
      academicYear: currentSession,
    },
  ]

  const mockStructures = [
    {
      id: 'FEE-STRUCT-TUITION',
      name: 'Tuition Fee',
      nameBn: 'মাসিক বেতন',
      class: 'Class 9',
      academicYear: currentSession,
      amount: 1000,
      description: 'Monthly Tuition',
      descriptionBn: 'মাসিক বেতন',
      isActive: true,
      type: 'monthly' as const,
      createdAt: `${currentSession}-01-01`,
    },
  ]

  // STU-001 has fully paid the current month (1000)
  // STU-002 has partially paid the current month (400 paid, 600 due)
  // STU-003 has paid nothing (0 paid, 1000 due)
  const currentMonthKey = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}`

  const mockPayments = [
    {
      id: 'PAY-1',
      studentId: 'STU-001',
      feeStructureId: 'FEE-STRUCT-TUITION',
      amount: 1000,
      discount: 0,
      paidAt: `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}-05T10:00:00Z`,
      method: 'cash' as const,
      reference: '',
      note: 'Full payment',
      collectedBy: 'Admin',
      createdAt: `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}-05`,
      forMonth: currentMonthKey,
    },
    {
      id: 'PAY-2',
      studentId: 'STU-002',
      feeStructureId: 'FEE-STRUCT-TUITION',
      amount: 400,
      discount: 0,
      paidAt: `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}-06T10:00:00Z`,
      method: 'cash' as const,
      reference: '',
      note: 'Partial payment',
      collectedBy: 'Admin',
      createdAt: `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}-06`,
      forMonth: currentMonthKey,
    },
  ]

  beforeEach(() => {
    vi.restoreAllMocks()
    useAdmissionStore.setState({
      students: mockStudents as any,
    })
    useClassStore.setState({
      institution: {
        id: 'INST-1',
        name: 'EduTech Academy',
        currentSession,
        sessions: [currentSession],
      } as any,
      classes: [
        {
          id: 'CLS-9',
          name: 'Class 9',
          nameBn: '৯ম শ্রেণি',
          sections: [{ id: 'SEC-A', name: 'A', nameBn: 'ক' }],
        } as any,
      ],
    })
    useFeeStore.setState({
      structures: mockStructures,
      payments: mockPayments,
      waiverEntries: [],
      studentWaivers: [],
      syncFromServer: vi.fn().mockResolvedValue(undefined),
    })
  })

  it('renders all students when status filter is "all"', () => {
    renderWithRouter(<DuesTab onCollect={vi.fn()} />)

    expect(screen.getByText('Arafat Rahman')).toBeInTheDocument()
    expect(screen.getByText('Nusrat Jahan')).toBeInTheDocument()
    expect(screen.getByText('Tanvir Ahmed')).toBeInTheDocument()
  })

  it('filters properly for "paid": shows only fully paid student', () => {
    renderWithRouter(<DuesTab onCollect={vi.fn()} />)

    // Select "Paid" in status dropdown
    const selects = screen.getAllByRole('combobox')
    // Find the status select (which contains 'Paid' option)
    const statusSelect = selects.find((sel) => sel.querySelector('option[value="paid"]'))
    expect(statusSelect).toBeDefined()

    fireEvent.change(statusSelect!, { target: { value: 'paid' } })

    // Arafat Rahman (fully paid) should be present
    expect(screen.getByText('Arafat Rahman')).toBeInTheDocument()
    // Nusrat Jahan (partially paid) and Tanvir Ahmed (unpaid) should not be present
    expect(screen.queryByText('Nusrat Jahan')).not.toBeInTheDocument()
    expect(screen.queryByText('Tanvir Ahmed')).not.toBeInTheDocument()
  })

  it('filters properly for "paiddue": shows only students with both paid and due amounts', () => {
    renderWithRouter(<DuesTab onCollect={vi.fn()} />)

    const selects = screen.getAllByRole('combobox')
    const statusSelect = selects.find((sel) => sel.querySelector('option[value="paiddue"]'))
    expect(statusSelect).toBeDefined()

    fireEvent.change(statusSelect!, { target: { value: 'paiddue' } })

    // Nusrat Jahan (paid 400, due 600) should be present
    expect(screen.getByText('Nusrat Jahan')).toBeInTheDocument()
    // Arafat Rahman (paid 1000, due 0) and Tanvir Ahmed (paid 0, due 1000) should not be present
    expect(screen.queryByText('Arafat Rahman')).not.toBeInTheDocument()
    expect(screen.queryByText('Tanvir Ahmed')).not.toBeInTheDocument()
  })

  it('filters properly for "due": shows students who have due', () => {
    renderWithRouter(<DuesTab onCollect={vi.fn()} />)

    const selects = screen.getAllByRole('combobox')
    const statusSelect = selects.find((sel) => sel.querySelector('option[value="due"]'))
    expect(statusSelect).toBeDefined()

    fireEvent.change(statusSelect!, { target: { value: 'due' } })

    // Tanvir Ahmed (due 1000) and Nusrat Jahan (due 600) have due
    expect(screen.getByText('Tanvir Ahmed')).toBeInTheDocument()
    expect(screen.getByText('Nusrat Jahan')).toBeInTheDocument()
    // Arafat Rahman (due 0) should not be present
    expect(screen.queryByText('Arafat Rahman')).not.toBeInTheDocument()
  })

  it('renders table with compact font size for low-end devices (text-[0.6875rem])', () => {
    const { container } = renderWithRouter(<DuesTab onCollect={vi.fn()} />)

    const table = container.querySelector('table')
    expect(table).toHaveClass('text-[0.6875rem]')

    // Headers should have uppercase tracking-wider and text-[0.6875rem]
    const ths = container.querySelectorAll('th')
    expect(ths.length).toBeGreaterThan(0)
    expect(ths[1]).toHaveClass('text-[0.6875rem]')
  })

  it('paginates results with 50 items per page and allows viewing next page', () => {
    const manyStudents = Array.from({ length: 60 }, (_, idx) => ({
      id: `STU-EXTRA-${idx + 1}`,
      nameEn: `Student ${idx + 1}`,
      nameBn: `শিক্ষার্থী ${idx + 1}`,
      class: 'Class 9',
      section: 'A',
      roll: String(idx + 1).padStart(2, '0'),
      photo: '',
      status: 'approved' as const,
      active: true,
      academicYear: currentSession,
    }))

    useAdmissionStore.setState({ students: manyStudents as any })

    renderWithRouter(<DuesTab onCollect={vi.fn()} />)

    // With 60 students and default perPage 50, Student 1 is on page 1, Student 51 is on page 2
    expect(screen.getByText('Student 1')).toBeInTheDocument()
    expect(screen.queryByText('Student 51')).not.toBeInTheDocument()

    // Pagination controls should show range 1–50 / 60
    expect(screen.getByText(/1–50 \/ 60/)).toBeInTheDocument()
    expect(screen.getByText(/Page 1 of 2/)).toBeInTheDocument()

    // Click next page button
    const nextBtn = screen.getByTitle('Next page')
    fireEvent.click(nextBtn)

    // Student 51 is now visible on page 2, and Student 1 is not
    expect(screen.getByText('Student 51')).toBeInTheDocument()
    expect(screen.queryByText('Student 1')).not.toBeInTheDocument()
    expect(screen.getByText(/51–60 \/ 60/)).toBeInTheDocument()
  })
})

describe('DuesTab Send Message Action & Auto Due Calculation', () => {
  const now = new Date()
  const curYear = now.getFullYear()
  const curMonthIdx = now.getMonth()
  const prevMonthDate = new Date(curYear, curMonthIdx - 1, 1)
  const billingTwoMonths = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}-01`
  const prevForMonth = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`
  const curForMonth = `${curYear}-${String(curMonthIdx + 1).padStart(2, '0')}`

  const authValue: AuthContextType = {
    user: { id: 'admin-1', name: 'Principal', email: 'admin@school.bd', role: 'admin' },
    loading: false,
    restoreFailed: false,
    login: async () => {},
    logout: async () => {},
    retryRestore: async () => {},
    updateUser: () => {},
  } as AuthContextType

  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    useMessageStore.persist.clearStorage()
    useMessageStore.setState({ messages: [] })
    useMessageTemplateStore.persist.clearStorage()
    useSmsStore.persist.clearStorage()
    useSmsStore.setState({
      institutionBalances: {},
      fetchInstitutionBalance: vi.fn().mockResolvedValue(undefined),
    })
    useFeeStore.persist.clearStorage()

    useClassStore.setState({
      institution: {
        id: 'INST-1',
        name: 'EduTech Academy',
        currentSession: String(curYear),
        sessions: [String(curYear)],
      } as any,
      classes: [
        {
          id: 'CLS-9',
          name: 'Class 9',
          nameBn: '৯ম শ্রেণি',
          sections: [{ id: 'SEC-A', name: 'A', nameBn: 'ক' }],
        } as any,
      ],
    })

    useAdmissionStore.setState({
      students: [
        {
          id: 'STU-001',
          nameEn: 'Arafat Rahman',
          nameBn: 'আরাফাত রহমান',
          class: 'Class 9',
          section: 'A',
          roll: '01',
          photo: '',
          phone: '01711111111',
          fatherNameEn: 'Karim Rahman',
          fatherNameBn: '',
          fatherPhone: '01711111111',
          motherPhone: '',
          guardianPhone: '',
          status: 'approved',
          active: true,
          academicYear: String(curYear),
          billingDate: billingTwoMonths,
        },
        {
          id: 'STU-002',
          nameEn: 'Nusrat Jahan',
          nameBn: 'নুসরাত জাহান',
          class: 'Class 9',
          section: 'A',
          roll: '02',
          photo: '',
          phone: '01722222222',
          fatherNameEn: 'Jamal Uddin',
          fatherNameBn: '',
          fatherPhone: '01722222222',
          motherPhone: '',
          guardianPhone: '',
          status: 'approved',
          active: true,
          academicYear: String(curYear),
          billingDate: billingTwoMonths,
        },
        {
          id: 'STU-003',
          nameEn: 'Tanvir Ahmed',
          nameBn: 'তানভীর আহমেদ',
          class: 'Class 9',
          section: 'A',
          roll: '03',
          photo: '',
          phone: '01733333333',
          fatherNameEn: 'Kamal Ahmed',
          fatherNameBn: '',
          fatherPhone: '01733333333',
          motherPhone: '',
          guardianPhone: '',
          status: 'approved',
          active: true,
          academicYear: String(curYear),
          billingDate: billingTwoMonths,
        },
      ] as any,
    })

    useFeeStore.setState({
      structures: [
        {
          id: 'FEE-STRUCT-TUITION',
          name: 'Tuition Fee',
          nameBn: 'মাসিক বেতন',
          class: 'Class 9',
          academicYear: String(curYear),
          amount: 1000,
          description: 'Monthly Tuition',
          descriptionBn: 'মাসিক বেতন',
          isActive: true,
          type: 'monthly',
          createdAt: `${curYear}-01-01`,
        },
      ],
      payments: [
        // STU-001 fully paid prev + cur month -> 0 due
        {
          id: 'PAY-1',
          studentId: 'STU-001',
          feeStructureId: 'FEE-STRUCT-TUITION',
          amount: 1000,
          discount: 0,
          paidAt: `${prevForMonth}-05`,
          forMonth: prevForMonth,
          method: 'cash',
          reference: '',
          note: '',
          collectedBy: 'Admin',
          createdAt: `${prevForMonth}-05`,
        },
        {
          id: 'PAY-2',
          studentId: 'STU-001',
          feeStructureId: 'FEE-STRUCT-TUITION',
          amount: 1000,
          discount: 0,
          paidAt: `${curForMonth}-05`,
          forMonth: curForMonth,
          method: 'cash',
          reference: '',
          note: '',
          collectedBy: 'Admin',
          createdAt: `${curForMonth}-05`,
        },
        // STU-002 paid 1000 in prev month + 400 in cur month -> 600 due
        {
          id: 'PAY-3',
          studentId: 'STU-002',
          feeStructureId: 'FEE-STRUCT-TUITION',
          amount: 1000,
          discount: 0,
          paidAt: `${prevForMonth}-06`,
          forMonth: prevForMonth,
          method: 'cash',
          reference: '',
          note: '',
          collectedBy: 'Admin',
          createdAt: `${prevForMonth}-06`,
        },
        {
          id: 'PAY-4',
          studentId: 'STU-002',
          feeStructureId: 'FEE-STRUCT-TUITION',
          amount: 400,
          discount: 0,
          paidAt: `${curForMonth}-06`,
          forMonth: curForMonth,
          method: 'cash',
          reference: '',
          note: '',
          collectedBy: 'Admin',
          createdAt: `${curForMonth}-06`,
        },
      ],
      waiverEntries: [],
      studentWaivers: [],
      syncFromServer: vi.fn().mockResolvedValue(undefined),
    })
  })

  it('opens Send Message from Action dropdown with Due Payment template pre-selected and sends student-wise dues automatically', async () => {
    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <DuesTab onCollect={vi.fn()} />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Action/i }))
    const sendBtn = screen.getByRole('button', { name: /Send Message/i })
    expect(sendBtn).toBeInTheDocument()
    fireEvent.click(sendBtn)

    // Due Payment template is selected automatically on Due Fees page
    const templateSelect = screen.getByLabelText(/Select Template/i) as HTMLSelectElement
    expect(templateSelect.value).toBe('TPL-DUE-001')

    // Zero manual input required
    expect(screen.queryByPlaceholderText(/Enter Due Amount/i)).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/Enter Month/i)).not.toBeInTheDocument()

    // Live preview for Nusrat Jahan (first student with due > 0) shows 600 BDT due
    expect(screen.getByText(/outstanding balance of 600 BDT/i)).toBeInTheDocument()

    // Sends only to the 2 students with due > 0 (Nusrat 600 + Tanvir 2000), skipping paid Arafat
    fireEvent.click(screen.getByRole('button', { name: /Send Message \(2\)/i }))
    expect(await screen.findByText(/Message sent successfully for 2 student\(s\)!/i)).toBeInTheDocument()

    const saved = useMessageStore.getState().messages
    expect(saved).toHaveLength(2)
    expect(saved.find((m) => m.studentId === 'STU-001')).toBeUndefined()
    expect(saved.find((m) => m.studentId === 'STU-002')?.body).toContain('600 BDT')
    expect(saved.find((m) => m.studentId === 'STU-003')?.body).toContain('2000 BDT')
  })

  it('defaults scope to selected rows when checkboxes are checked in Due Fees table', async () => {
    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <DuesTab onCollect={vi.fn()} />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    // Checkbows: index 0 is header select-all, 1 is Arafat, 2 is Nusrat, 3 is Tanvir
    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[3]) // Select Tanvir Ahmed only

    fireEvent.click(screen.getByRole('button', { name: /Action/i }))
    fireEvent.click(screen.getByRole('button', { name: /Send Message/i }))

    expect(screen.getByRole('button', { name: /Selected \(1\)/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /All \(3\)/i })).toBeInTheDocument()
    expect(screen.getByText(/outstanding balance of 2000 BDT/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Send Message \(1\)/i }))
    expect(await screen.findByText(/Message sent successfully for 1 student\(s\)!/i)).toBeInTheDocument()

    const saved = useMessageStore.getState().messages
    expect(saved).toHaveLength(1)
    expect(saved[0].studentId).toBe('STU-003')
    expect(saved[0].body).toContain('2000 BDT')
  })
})
