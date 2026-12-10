import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { MarksheetTab, type TabulationStudent } from './MarksheetTab'
import { AuthContext, type AuthContextType } from '@/contexts/AuthContext'
import { useAdmissionStore } from '@/store/admissionStore'
import { useClassStore, type ClassInfo } from '@/store/classStore'
import { useMessageStore } from '@/store/messageStore'
import { useMessageTemplateStore } from '@/store/messageTemplateStore'
import { useSmsStore } from '@/store/smsStore'
import { smsApi } from '@/lib/api'
import type { StudentAdmission } from '@/pages/students/admission/types'

describe('MarksheetTab — Unified Send Result SMS Flow', () => {
  const authValue: AuthContextType = {
    user: { id: 'admin-1', name: 'Principal', email: 'admin@school.bd', role: 'admin' },
    loading: false,
    restoreFailed: false,
    login: async () => {},
    logout: async () => {},
    retryRestore: async () => {},
    updateUser: () => {},
  } as AuthContextType

  const sampleRows: TabulationStudent[] = [
    {
      student: {
        id: 'STU-101',
        nameEn: 'Farhan Ahmed',
        nameBn: 'ফারহান আহমেদ',
        class: 'Class 9',
        section: 'A',
        roll: '01',
        photo: '',
        fatherNameEn: 'Rafiq Ahmed',
        fatherNameBn: 'রফিক আহমেদ',
        motherNameEn: 'Nasrin Akter',
        motherNameBn: 'নাসরিন আক্তার',
      },
      subjectMarks: [
        { subjectId: 'sub-1', subjectName: 'Mathematics', fullMarks: 100, passMarks: 33, obtained: 88, grade: 'A+', passed: true },
        { subjectId: 'sub-2', subjectName: 'English', fullMarks: 100, passMarks: 33, obtained: 82, grade: 'A+', passed: true },
      ],
      totalObtained: 170,
      totalFull: 200,
      percentage: 85,
      gpa: 5.0,
      passedAll: true,
      classRank: 1,
      sectionRank: 1,
    },
  ]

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
        'INST-1': { allocated: 500, used: 0, remaining: 500 },
      },
      fetchInstitutionBalance: vi.fn().mockResolvedValue({ allocated: 500, used: 0, remaining: 500 }),
    })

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
        currentSession: '2026',
        sessions: ['2026'],
      },
      classes: testClasses,
    })

    const nowIso = new Date().toISOString()
    const testStudent: StudentAdmission = {
      id: 'STU-101',
      createdAt: nowIso,
      updatedAt: nowIso,
      nameEn: 'Farhan Ahmed',
      nameBn: 'ফারহান আহমেদ',
      dob: '',
      gender: 'Male',
      bloodGroup: '',
      religion: 'Islam',
      nationality: 'Bangladeshi',
      class: 'Class 9',
      section: 'A',
      roll: '01',
      photo: '',
      phone: '01711223344',
      email: '',
      previousSchool: '',
      admissionDate: '',
      presentAddress: '',
      permanentAddress: '',
      district: '',
      fatherNameEn: 'Rafiq Ahmed',
      fatherNameBn: 'রফিক আহমেদ',
      fatherOccupation: '',
      fatherPhone: '01711223344',
      fatherNid: '',
      motherNameEn: 'Nasrin Akter',
      motherNameBn: 'নাসরিন আক্তার',
      motherOccupation: '',
      motherPhone: '',
      motherNid: '',
      guardianName: '',
      guardianRelation: '',
      guardianPhone: '',
      teacherId: '',
      status: 'approved',
      active: true,
      academicYear: '2026',
    }
    useAdmissionStore.setState({
      students: [testStudent],
      serverSynced: true,
    })
  })

  it('opens SendStudentMessageModal with Exam Result template populated and dispatches SMS through backend API', async () => {
    const sendSingleSpy = vi.spyOn(smsApi, 'sendSingle').mockResolvedValueOnce({
      success: true,
      status: 'delivered',
      messageId: 'SMS-EXAM-1',
      segmentsUsed: 2,
      providerResponse: 'Submitted',
      balance: { allocated: 500, used: 2, remaining: 498 },
    })

    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <MarksheetTab
            enrichedData={sampleRows}
            examName="Annual Exam"
            examSession="2026"
            className="Class 9"
            sectionName="A"
            institutionName="EduTech Academy"
            institutionAddress="Dhaka"
            isBn={false}
          />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Send SMS/i }))

    expect(screen.getByText('Send Result SMS')).toBeInTheDocument()
    const templateSelect = screen.getByLabelText(/Select Template/i) as HTMLSelectElement
    expect(templateSelect.value).toBe('TPL-EXAM-RESULT-001')

    // Preview auto-populates marks, grade, and GPA
    expect(screen.getByText(/Obtained: 170\/200/i)).toBeInTheDocument()
    expect(screen.getByText(/Grade: A\+/i)).toBeInTheDocument()
    expect(screen.getByText(/GPA: 5\.00/i)).toBeInTheDocument()

    // Switch to Write Custom Message and customize text
    fireEvent.change(templateSelect, { target: { value: '__custom__' } })
    fireEvent.change(screen.getByLabelText(/Subject/i), { target: { value: 'Result Update - {exam_name}' } })
    fireEvent.change(screen.getByLabelText(/Message Body/i), {
      target: { value: 'Hi {student_name}, your grade is {grade} ({obtained_marks}/{total_marks}).' },
    })

    expect(screen.getByText(/Hi Farhan Ahmed, your grade is A\+ \(170\/200\)\./i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Send SMS \(1\)/i }))

    await waitFor(() => {
      expect(sendSingleSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          phone: '8801711223344',
          triggerType: 'exam',
        })
      )
      expect(screen.getByText(/Message sent successfully for 1 student\(s\)!/i)).toBeInTheDocument()
    })

    const savedMessages = useMessageStore.getState().messages
    expect(savedMessages).toHaveLength(1)
    expect(savedMessages[0].isSMS).toBe(true)
    expect(savedMessages[0].status).toBe('delivered')
  })
})
