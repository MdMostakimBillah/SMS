import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from '@/lib/router'
import { FeeStatusTab } from './FeeStatusTab'
import { AuthContext, type AuthContextType } from '@/contexts/AuthContext'
import { useAdmissionStore } from '@/store/admissionStore'
import { useClassStore } from '@/store/classStore'
import { useFeeStore } from '@/store/feeStore'
import { usePermissionStore } from '@/store/permissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useAppStore } from '@/store/appStore'
import type { StudentAdmission } from '@/pages/students/admission/types'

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
    bloodGroup: 'A+',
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
  }
}

describe('FeeStatusTab (Class Teacher Paid/Due Status Without Amounts)', () => {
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
        mkStudent('S-1', 'Ayesha', 'Class 5', 'A', '01711111111'),
        mkStudent('S-2', 'Hasan', 'Class 5', 'A', '01722222222'),
        mkStudent('S-3', 'Other Section Student', 'Class 5', 'B', '01733333333'),
      ],
      serverSynced: true,
    })

    const curMonth = new Date().getMonth() + 1
    const yearMonth = `${new Date().getFullYear()}-${String(curMonth).padStart(2, '0')}`
    useFeeStore.setState({
      feeCategories: [
        { id: 'cat-1', name: 'Tuition Fee', nameBn: '', description: '', descriptionBn: '', type: 'monthly', isActive: true, createdAt: '' },
        { id: 'cat-2', name: 'Exam Fee', nameBn: '', description: '', descriptionBn: '', type: 'onetime', isActive: true, createdAt: '' },
      ],
      structures: [
        { id: 'fs-1', name: 'Tuition Fee', nameBn: '', class: 'Class 5', academicYear: String(new Date().getFullYear()), amount: 2450, description: '', descriptionBn: '', isActive: true, type: 'monthly', categoryId: 'cat-1', createdAt: '' },
        { id: 'fs-2', name: 'Exam Fee', nameBn: '', class: 'Class 5', academicYear: String(new Date().getFullYear()), amount: 875, description: '', descriptionBn: '', isActive: true, type: 'onetime', categoryId: 'cat-2', createdAt: '' },
      ],
      payments: [
        { id: 'p-1', studentId: 'S-1', feeStructureId: 'fs-1', amount: 2450, discount: 0, paidAt: `${yearMonth}-05`, forMonth: yearMonth, method: 'cash', reference: '', note: '', collectedBy: 'Admin', createdAt: `${yearMonth}-05` },
        { id: 'p-2', studentId: 'S-1', feeStructureId: 'fs-2', amount: 875, discount: 0, paidAt: `${yearMonth}-05`, method: 'cash', reference: '', note: '', collectedBy: 'Admin', createdAt: `${yearMonth}-05` },
      ],
    })
  })

  it('shows only assigned class/section students with tick/Due status and hides all monetary amounts', () => {
    const authValue: AuthContextType = {
      user: { id: 'u-1', name: 'Karim', email: 'karim@school.bd', role: 'teacher', staffId: 'TCH-01' },
      loading: false,
      restoreFailed: false,
      login: async () => {},
      logout: async () => {},
      retryRestore: async () => {},
      updateUser: () => {},
    }

    const { container } = render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>
          <FeeStatusTab />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    // Only Class 5 - A students appear; Class 5 - B student is excluded
    expect(screen.getByText('Ayesha')).toBeInTheDocument()
    expect(screen.getByText('Hasan')).toBeInTheDocument()
    expect(screen.queryByText('Other Section Student')).not.toBeInTheDocument()

    // Paid student row has tick symbols (aria-label="Paid") and no Due
    const ayeshaRow = screen.getByText('Ayesha').closest('tr') as HTMLElement
    expect(within(ayeshaRow).getAllByLabelText('Paid')).toHaveLength(2)
    expect(within(ayeshaRow).queryByText('Due')).not.toBeInTheDocument()

    // Unpaid student row shows Due badges
    const hasanRow = screen.getByText('Hasan').closest('tr') as HTMLElement
    expect(within(hasanRow).getAllByText('Due').length).toBeGreaterThanOrEqual(2)

    // Strictly no monetary amounts anywhere in the DOM
    expect(container.textContent).not.toContain('2450')
    expect(container.textContent).not.toContain('2,450')
    expect(container.textContent).not.toContain('875')
    expect(container.textContent).not.toContain('৳')
  })
})
