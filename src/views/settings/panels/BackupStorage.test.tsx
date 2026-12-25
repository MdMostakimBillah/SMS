import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { BackupStoragePanel } from './BackupStorage'
import { AuthContext } from '@/contexts/AuthContext'
import { storageRequestsApi } from '@/lib/api'
import { useAppStore } from '@/store/appStore'
import { useClassStore } from '@/store/classStore'

const mockSchoolAdminAuth = {
  user: {
    id: 'user-s1',
    name: 'School Admin',
    email: 'admin@sunrise.edu',
    role: 'school_admin',
    schoolId: 'school-1',
    subdomain: 'sunrise',
    school: {
      id: 'school-1',
      name: 'Sunrise Academy',
      domain: 'sunrise',
      storageMode: 'cloud',
      storageBytes: 102400,
      mediaCount: 4,
    },
  },
  token: 'mock',
  login: async () => {},
  logout: () => {},
  register: async () => {},
  isLoading: false,
  error: null,
  isAuthenticated: true,
  checkAuth: async () => {},
} as any

describe('BackupStoragePanel approval gates & Local PC migration', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem('edutech_inst_slug', 'sunrise')
    sessionStorage.setItem('edutech_user_role', 'school_admin')

    useAppStore.setState({
      settings: {
        ...useAppStore.getState().settings,
        storageSettings: { mode: 'cloud', serverUrl: '', folderName: '' },
      },
    })
    useClassStore.setState({
      institution: {
        ...useClassStore.getState().institution,
        name: 'Sunrise Academy',
        storageMode: 'cloud',
        storageBytes: 102400,
        mediaCount: 4,
      } as any,
    })
  })

  it('requires Super Admin approval request before switching from Cloud to Local PC', async () => {
    vi.spyOn(storageRequestsApi, 'getMine').mockResolvedValue({
      storageMode: 'cloud',
      requests: [],
      activeRequest: null,
    })
    vi.spyOn(storageRequestsApi, 'create').mockResolvedValue({
      success: true,
      request: {
        id: 'req-local-1',
        schoolId: 'school-1',
        schoolName: 'Sunrise Academy',
        schoolSlug: 'sunrise',
        eiin: '100101',
        fromMode: 'cloud',
        toMode: 'local_computer',
        status: 'pending',
        reason: 'Moving to office computer',
        requestedById: 'user-s1',
        requestedByName: 'School Admin',
        requestedByEmail: 'admin@sunrise.edu',
        localSummary: null,
        cloudSummary: { storageBytes: 102400, mediaCount: 4 },
        cleanupSummary: null,
        hasStagedSnapshot: false,
        reviewedBy: '',
        reviewNote: '',
        reviewedAt: null,
        transferVerifiedAt: null,
        cloudCleanedAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    })

    render(
      <AuthContext.Provider value={mockSchoolAdminAuth}>
        <BackupStoragePanel isBn={false} onBack={() => {}} />
      </AuthContext.Provider>
    )

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    // Clicking Local Computer card opens request modal instead of directly mutating storage mode
    fireEvent.click(screen.getByText('Local Computer'))
    expect(screen.getByText('Request Switch to Local PC Storage')).toBeTruthy()
    expect(useAppStore.getState().settings.storageSettings?.mode).toBe('cloud')

    const reasonInput = screen.getByPlaceholderText(/Moving institution database/i)
    fireEvent.change(reasonInput, { target: { value: 'Moving to office computer' } })

    const sendBtn = screen.getByRole('button', { name: /Send Local PC Request/i })
    await act(async () => {
      fireEvent.click(sendBtn)
    })

    expect(storageRequestsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        toMode: 'local_computer',
        reason: 'Moving to office computer',
      })
    )
  })

  it('downloads all Cloud data to Local PC and cleans Provider Cloud when Super Admin approved', async () => {
    const approvedReq = {
      id: 'req-local-ready',
      schoolId: 'school-1',
      schoolName: 'Sunrise Academy',
      schoolSlug: 'sunrise',
      eiin: '100101',
      fromMode: 'cloud',
      toMode: 'local_computer',
      status: 'approved_awaiting_local_pull' as const,
      reason: 'Offline setup',
      requestedById: 'user-s1',
      requestedByName: 'School Admin',
      requestedByEmail: 'admin@sunrise.edu',
      localSummary: null,
      cloudSummary: { students: 2, storageBytes: 102400, mediaCount: 4 },
      cleanupSummary: null,
      hasStagedSnapshot: false,
      reviewedBy: 'Super Admin',
      reviewNote: '',
      reviewedAt: new Date().toISOString(),
      transferVerifiedAt: null,
      cloudCleanedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    vi.spyOn(storageRequestsApi, 'getMine').mockResolvedValue({
      storageMode: 'cloud',
      requests: [approvedReq],
      activeRequest: approvedReq,
    })
    vi.spyOn(storageRequestsApi, 'getCloudExport').mockResolvedValue({
      metadata: {
        app: 'EduTech SMS',
        version: '2.0.0',
        exportedAt: new Date().toISOString(),
        schoolId: 'school-1',
        schoolSlug: 'sunrise',
        schoolName: 'Sunrise Academy',
        counts: { students: 2, teachers: 1, notices: 1, mediaCount: 4, storageBytes: 102400 },
      },
      stores: {
        'edutech-admissions': { state: { students: [{ id: 'st-1', nameEn: 'Arif' }, { id: 'st-2', nameEn: 'Nadia' }] }, version: 0 },
        'edutech-fees': { state: { structures: [{ id: 'f1', title: 'Monthly Tuition' }] }, version: 1 },
      },
    })
    vi.spyOn(storageRequestsApi, 'finalizeLocal').mockResolvedValue({
      success: true,
      request: { ...approvedReq, status: 'completed' },
      cleanupSummary: {
        deletedStudents: 2,
        deletedTeachers: 1,
        deletedDepartments: 1,
        deletedSubjects: 1,
        deletedDesignations: 1,
        deletedNotices: 1,
        deletedMediaCount: 4,
        freedBytes: 102400,
      },
    })

    render(
      <AuthContext.Provider value={mockSchoolAdminAuth}>
        <BackupStoragePanel isBn={false} onBack={() => {}} />
      </AuthContext.Provider>
    )

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    const completeBtn = screen.getByRole('button', { name: /Download to PC & Free Cloud/i })
    fireEvent.click(completeBtn)

    await waitFor(() => {
      expect(storageRequestsApi.finalizeLocal).toHaveBeenCalledWith(
        'req-local-ready',
        expect.objectContaining({ verifiedCounts: expect.objectContaining({ students: 2 }) })
      )
    })

    expect(storageRequestsApi.getCloudExport).toHaveBeenCalledWith('req-local-ready')
    expect(localStorage.getItem('edutech-admissions_sunrise')).toContain('Arif')
    expect(localStorage.getItem('edutech-fees_sunrise')).toContain('Monthly Tuition')
    expect(useAppStore.getState().settings.storageSettings?.mode).toBe('local_computer')
    await waitFor(() => {
      expect(screen.getByText(/4 files & all server records cleaned/i)).toBeTruthy()
    })
  })
})
