import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CollectTab } from './CollectTab'
import { AuthContext, type AuthContextType } from '@/contexts/AuthContext'
import { useAdmissionStore } from '@/store/admissionStore'
import { useClassStore, type ClassInfo } from '@/store/classStore'
import { useFeeStore, type FeeStructure } from '@/store/feeStore'
import { useMessageStore } from '@/store/messageStore'
import { useMessageTemplateStore } from '@/store/messageTemplateStore'
import { useSmsStore } from '@/store/smsStore'
import { smsApi } from '@/lib/api'
import type { StudentAdmission } from '@/pages/students/admission/types'

describe('CollectTab — Fee Collection Send SMS Flow', () => {
  const now = new Date()
  const curYear = now.getFullYear()
  const curMonthStart = `${curYear}-${String(now.getMonth() + 1).padStart(2, '0')}-01`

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
      institutionBalances: {
        'INST-1': { allocated: 300, used: 0, remaining: 300 },
      },
      fetchInstitutionBalance: vi.fn().mockResolvedValue({ allocated: 300, used: 0, remaining: 300 }),
    })
    useFeeStore.persist.clearStorage()

    const baseInst = useClassStore.getState().institution
    const testClasses: ClassInfo[] = [
      {
        id: 'CLS-9',
        name: 'Class 9',
        nameBn: '৯ম শ্রেণি',
        sections: [{ id: 'SEC-A', name: 'A', nameBn: 'ক' }],
      },
    ]
    useClassStore.setState({
      institution: {
        ...baseInst,
        id: 'INST-1',
        name: 'EduTech Academy',
        currentSession: String(curYear),
        sessions: [String(curYear)],
      },
      classes: testClasses,
    })

    const nowIso = new Date().toISOString()
    const testStudent: StudentAdmission = {
      id: 'STU-201',
      createdAt: nowIso,
      updatedAt: nowIso,
      nameEn: 'Mahmudul Hasan',
      nameBn: 'মাহমুদুল হাসান',
      dob: '',
      gender: 'Male',
      bloodGroup: '',
      religion: 'Islam',
      nationality: 'Bangladeshi',
      class: 'Class 9',
      section: 'A',
      roll: '05',
      photo: '',
      phone: '01812345678',
      email: '',
      previousSchool: '',
      admissionDate: '',
      presentAddress: '',
      permanentAddress: '',
      district: '',
      fatherNameEn: 'Anwar Hasan',
      fatherNameBn: 'আনোয়ার হাসান',
      fatherOccupation: '',
      fatherPhone: '01812345678',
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
      status: 'approved',
      active: true,
      academicYear: String(curYear),
      billingDate: curMonthStart,
    }
    useAdmissionStore.setState({
      students: [testStudent],
      serverSynced: true,
    })

    const testFee: FeeStructure = {
      id: 'FEE-1',
      name: 'Tuition Fee',
      nameBn: 'বেতন',
      amount: 1200,
      type: 'onetime',
      class: 'Class 9',
      academicYear: String(curYear),
      description: '',
      descriptionBn: '',
      isActive: true,
      createdAt: curMonthStart,
    }
    useFeeStore.setState({
      structures: [testFee],
      payments: [],
      waivers: [],
    })
  })

  it('opens Send Fee SMS modal with live fee context and dispatches SMS via existing backend', async () => {
    const sendSingleSpy = vi.spyOn(smsApi, 'sendSingle').mockResolvedValueOnce({
      success: true,
      status: 'delivered',
      messageId: 'SMS-FEE-1',
      segmentsUsed: 2,
      providerResponse: 'Submitted',
      balance: { allocated: 300, used: 2, remaining: 298 },
    })

    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <CollectTab onCollect={vi.fn()} initialStudentId="STU-201" />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(screen.getByText('Mahmudul Hasan')).toBeInTheDocument()

    // Action bar & student strip expose Send SMS button
    const sendSmsButtons = screen.getAllByRole('button', { name: /Send SMS/i })
    fireEvent.click(sendSmsButtons[0])

    expect(screen.getByText('Send Fee SMS')).toBeInTheDocument()
    const templateSelect = screen.getByLabelText(/Select Template/i) as HTMLSelectElement
    expect(templateSelect.value).toBe('TPL-FEE-001')

    // Preview populates fee amount and student name
    expect(screen.getByText(/1200 BDT/i)).toBeInTheDocument()
    expect(screen.getByText(/Preview \(Mahmudul Hasan\)/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Send SMS \(1\)/i }))

    await waitFor(() => {
      expect(sendSingleSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          phone: '8801812345678',
          triggerType: 'fee',
        })
      )
      expect(screen.getByText(/Message sent successfully for 1 student\(s\)!/i)).toBeInTheDocument()
    })
  })
})
