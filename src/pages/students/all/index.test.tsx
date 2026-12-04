import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AllStudentsPage from './index'
import { AuthContext, type AuthContextType } from '@/contexts/AuthContext'
import { useAdmissionStore } from '@/store/admissionStore'
import { useClassStore } from '@/store/classStore'
import { usePermissionStore } from '@/store/permissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useAppStore } from '@/store/appStore'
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
    academicYear: '2026',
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
        currentSession: '2026',
        sessions: ['2026'],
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
