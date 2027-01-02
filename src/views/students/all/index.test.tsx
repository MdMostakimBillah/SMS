import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from '@/lib/router'
import AllStudentsPage from './index'
import { AuthContext, type AuthContextType } from '@/contexts/AuthContext'
import { useAdmissionStore } from '@/store/admissionStore'
import { useClassStore } from '@/store/classStore'
import { usePermissionStore } from '@/store/permissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useAppStore } from '@/store/appStore'
import { useMessageStore } from '@/store/messageStore'
import { useMessageTemplateStore } from '@/store/messageTemplateStore'
import { useSmsStore } from '@/store/smsStore'
import { useFeeStore } from '@/store/feeStore'
import type { StudentAdmission } from '@/pages/students/admission/types'

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as any
}

function mkStudent(id: string, nameEn: string, cls: string, section: string, phone: string): StudentAdmission {
  return {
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
    bloodGroup: 'O+',
    religion: 'Islam',
    nationality: 'Bangladeshi',
    phone,
    email: '',
    class: cls,
    section,
    roll: id.replace(/\D/g, '') || '1',
    academicYear: String(new Date().getFullYear()),
    previousSchool: '',
    admissionDate: '2026-01-01',
    presentAddress: '',
    permanentAddress: '',
    district: 'Dhaka',
    fatherNameEn: 'Father Name',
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

describe('AllStudentsPage (Class Teacher own_class scope)', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    useAppStore.setState({ language: 'en' })
    usePermissionStore.persist.clearStorage()
    usePermissionStore.setState({ roles: [], staffPermissions: [] })
    usePermissionStore.getState().ensurePresetRoles()
    usePermissionStore.getState().addStaff({
      staffId: 'TCH-01',
      staffName: 'Karim',
      staffNameBn: '',
      roleId: 'role-class_teacher',
      email: 'karim@school.bd',
    })

    useTeacherStore.setState({
      teachers: [{ id: 'TCH-01', nameEn: 'Karim', nameBn: '', email: 'karim@school.bd', status: 'active', subjectIds: [], departmentId: '', salary: 0 } as any],
    })

    useClassStore.setState({
      institution: {
        name: 'Test School',
        nameBn: '',
        eiin: '',
        address: '',
        phone: '',
        email: '',
        currentSession: String(new Date().getFullYear()),
        sessions: [String(new Date().getFullYear())],
        logo: '',
        banner: '',
      } as any,
      classes: [
        {
          id: 'CLS-5',
          name: 'Class 5',
          nameBn: '',
          sections: [
            { id: 'SEC-5A', name: 'A', seatQuantity: 40, classTeacherId: 'TCH-01', subjectIds: [] },
            { id: 'SEC-5B', name: 'B', seatQuantity: 40, classTeacherId: 'TCH-02', subjectIds: [] },
          ],
          subjectIds: [],
          createdAt: '',
          updatedAt: '',
        },
      ],
    })

    useAdmissionStore.setState({
      students: [
        mkStudent('STU-1', 'Assigned Student', 'Class 5', 'A', '01799990001'),
        mkStudent('STU-2', 'Other Section Student', 'Class 5', 'B', '01799990002'),
      ],
      serverSynced: true,
    })
  })

  it('shows only assigned class/section students with phone numbers for Class Teacher', () => {
    const authValue: AuthContextType = {
      user: { id: 'u-1', name: 'Karim', email: 'karim@school.bd', role: 'teacher', staffId: 'TCH-01' },
      loading: false,
      restoreFailed: false,
      login: async () => {},
      logout: async () => {},
      retryRestore: async () => {},
      updateUser: () => {},
    }

    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <AllStudentsPage />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(screen.getByText('Assigned Student')).toBeInTheDocument()
    expect(screen.getByText('01799990001')).toBeInTheDocument()
    expect(screen.queryByText('Other Section Student')).not.toBeInTheDocument()
    expect(screen.queryByText('01799990002')).not.toBeInTheDocument()
  })
})

describe('AllStudentsPage Send Message Action & Template Selection', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    useAppStore.setState({ language: 'en' })
    useMessageStore.persist.clearStorage()
    useMessageStore.setState({ messages: [] })
    useMessageTemplateStore.persist.clearStorage()
    useSmsStore.persist.clearStorage()
    useSmsStore.setState({ institutionBalances: {} })
    useFeeStore.persist.clearStorage()
    useFeeStore.setState({ structures: [], payments: [], waivers: [] })

    useClassStore.setState({
      institution: {
        id: 'inst-1',
        name: 'Sunrise School',
        nameBn: '',
        eiin: '100001',
        address: '',
        phone: '',
        email: '',
        currentSession: String(new Date().getFullYear()),
        sessions: [String(new Date().getFullYear())],
        logo: '',
        banner: '',
      } as any,
      classes: [
        {
          id: 'CLS-5',
          name: 'Class 5',
          nameBn: '',
          sections: [{ id: 'SEC-5A', name: 'A', seatQuantity: 40, subjectIds: [] }],
          subjectIds: [],
          createdAt: '',
          updatedAt: '',
        },
      ],
    })

    useAdmissionStore.setState({
      students: [
        mkStudent('STU-1', 'Rahim Mia', 'Class 5', 'A', '01711111111'),
        mkStudent('STU-2', 'Karim Mia', 'Class 5', 'A', '01722222222'),
      ],
      serverSynced: true,
    })
  })

  it('opens template chooser from Action -> Send Message and dispatches personalized messages for all students', async () => {
    const authValue: AuthContextType = {
      user: { id: 'admin-1', name: 'Principal', email: 'admin@school.bd', role: 'admin' },
      loading: false,
      restoreFailed: false,
      login: async () => {},
      logout: async () => {},
      retryRestore: async () => {},
      updateUser: () => {},
    }

    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <AllStudentsPage />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Action/i }))
    const sendMsgMenuItem = screen.getByRole('button', { name: /Send Message/i })
    expect(sendMsgMenuItem).toBeInTheDocument()
    fireEvent.click(sendMsgMenuItem)

    const templateSelect = screen.getByLabelText(/Select Template/i) as HTMLSelectElement
    expect(templateSelect).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Examination/i })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /General Message/i })).toBeInTheDocument()

    // Pick Examination template via select option
    fireEvent.change(templateSelect, { target: { value: 'TPL-EXAM-001' } })
    fireEvent.change(screen.getByPlaceholderText(/Enter Exam Name/i), { target: { value: 'Final Exam' } })
    fireEvent.change(screen.getByPlaceholderText(/Enter Start Date/i), { target: { value: '2026-12-15' } })
    fireEvent.change(screen.getByPlaceholderText(/Enter End Date/i), { target: { value: '2026-12-22' } })

    // Preview reflects student's name and substituted variables
    expect(screen.getByText(/Dear Rahim Mia,/i)).toBeInTheDocument()
    expect(screen.getByText(/Final Exam is scheduled from 2026-12-15 to 2026-12-22/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Send Message \(2\)/i }))

    expect(await screen.findByText(/Message sent successfully for 2 student\(s\)!/i)).toBeInTheDocument()
    const saved = useMessageStore.getState().messages
    expect(saved).toHaveLength(2)
    expect(saved.map((m) => m.studentId).sort()).toEqual(['STU-1', 'STU-2'])
    expect(saved.find((m) => m.studentId === 'STU-1')?.body).toContain('Dear Rahim Mia,')
    expect(saved.find((m) => m.studentId === 'STU-2')?.body).toContain('Dear Karim Mia,')
  })

  it('shows inline SMS balance warning when Send via SMS is enabled without sufficient credits', () => {
    const authValue: AuthContextType = {
      user: { id: 'admin-1', name: 'Principal', email: 'admin@school.bd', role: 'admin' },
      loading: false,
      restoreFailed: false,
      login: async () => {},
      logout: async () => {},
      retryRestore: async () => {},
      updateUser: () => {},
    }

    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <AllStudentsPage />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Action/i }))
    fireEvent.click(screen.getByRole('button', { name: /Send Message/i }))

    fireEvent.change(screen.getByLabelText(/Subject/i), { target: { value: 'Notice' } })
    fireEvent.change(screen.getByPlaceholderText(/Enter Message Content/i), { target: { value: 'Holiday tomorrow' } })
    fireEvent.click(screen.getByLabelText(/Also send via SMS/i))
    fireEvent.click(screen.getByRole('button', { name: /Send Message \(2\)/i }))

    expect(screen.getByText(/Insufficient SMS balance!/i)).toBeInTheDocument()
    expect(useMessageStore.getState().messages).toHaveLength(0)
  })

  it('auto-calculates each selected student fee due including current month for Due Payment template with zero manual input', async () => {
    const now = new Date()
    const curYear = now.getFullYear()
    const curMonthIdx = now.getMonth()
    const prevMonthDate = new Date(curYear, curMonthIdx - 1, 1)
    const billingTwoMonths = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}-01`
    const prevForMonth = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`
    const curForMonth = `${curYear}-${String(curMonthIdx + 1).padStart(2, '0')}`

    useFeeStore.setState({
      structures: [
        {
          id: 'fs-tuition',
          name: 'Tuition Fee',
          nameBn: 'টিউশন ফি',
          class: 'Class 5',
          academicYear: String(curYear),
          amount: 1000,
          description: '',
          descriptionBn: '',
          isActive: true,
          type: 'monthly',
          createdAt: '2026-01-01',
        },
      ],
      payments: [
        // STU-2 paid previous month only, owes current month (1000)
        {
          id: 'pay-karim-prev',
          studentId: 'STU-2',
          feeStructureId: 'fs-tuition',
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
        // STU-3 paid both previous + current month (0 due)
        {
          id: 'pay-paid-prev',
          studentId: 'STU-3',
          feeStructureId: 'fs-tuition',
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
          id: 'pay-paid-cur',
          studentId: 'STU-3',
          feeStructureId: 'fs-tuition',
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
      ],
      waivers: [],
    })

    useAdmissionStore.setState({
      students: [
        { ...mkStudent('STU-1', 'Rahim Mia', 'Class 5', 'A', '01711111111'), billingDate: billingTwoMonths },
        { ...mkStudent('STU-2', 'Karim Mia', 'Class 5', 'A', '01722222222'), billingDate: billingTwoMonths },
        { ...mkStudent('STU-3', 'Sadia Akter', 'Class 5', 'A', '01733333333'), billingDate: billingTwoMonths },
      ],
      serverSynced: true,
    })

    const authValue: AuthContextType = {
      user: { id: 'admin-1', name: 'Principal', email: 'admin@school.bd', role: 'admin' },
      loading: false,
      restoreFailed: false,
      login: async () => {},
      logout: async () => {},
      retryRestore: async () => {},
      updateUser: () => {},
    }

    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <AllStudentsPage />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Action/i }))
    fireEvent.click(screen.getByRole('button', { name: /Send Message/i }))

    // Select Due Payment template
    const templateSelect = screen.getByLabelText(/Select Template/i) as HTMLSelectElement
    fireEvent.change(templateSelect, { target: { value: 'TPL-DUE-001' } })

    // No manual inputs should be required
    expect(screen.queryByPlaceholderText(/Enter Due Amount/i)).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/Enter Month/i)).not.toBeInTheDocument()

    // Live preview automatically shows Rahim's calculated due (2000 BDT)
    expect(screen.getByText(/outstanding balance of 2000 BDT/i)).toBeInTheDocument()

    // Sends immediately to the 2 students with due > 0 (skips fully-paid Sadia)
    fireEvent.click(screen.getByRole('button', { name: /Send Message \(2\)/i }))
    expect(await screen.findByText(/Message sent successfully for 2 student\(s\)!/i)).toBeInTheDocument()

    const saved = useMessageStore.getState().messages
    expect(saved).toHaveLength(2)
    const msgRahim = saved.find((m) => m.studentId === 'STU-1')
    const msgKarim = saved.find((m) => m.studentId === 'STU-2')
    expect(msgRahim?.body).toContain('2000 BDT')
    expect(msgKarim?.body).toContain('1000 BDT')
    expect(msgKarim?.body).toContain('Paid: 1000 BDT')
    expect(saved.find((m) => m.studentId === 'STU-3')).toBeUndefined()
  })
})
