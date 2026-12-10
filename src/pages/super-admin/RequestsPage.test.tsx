import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import RequestsPage from './RequestsPage'
import { storageRequestsApi, type StorageSwitchRequestRecord } from '@/lib/api'
import { useSuperAdminStore, PACKAGES, type Institution } from '@/store/superAdminStore'

function mkInstitution(id: string, name: string, storageMode: string): Institution {
  return {
    id,
    name,
    nameBn: name,
    email: '',
    phone: '',
    address: '',
    addressBn: '',
    eiin: '',
    website: '',
    subdomain: id,
    slug: id,
    status: 'active',
    package: PACKAGES[0],
    storageMode,
    createdAt: '',
    lastLogin: '',
    logo: '',
    banner: '',
    brandColor: '#6366f1',
    brandName: name,
    motto: '',
    mottoBn: '',
    startTime: '08:00',
    endTime: '14:00',
    optionalSubjects: [],
    sessions: ['2026'],
    accessModes: { pathBased: true, subdomainBased: false, customDomain: '' },
    language: 'en',
    theme: 'dark',
  }
}

const SAMPLE_REQUESTS: StorageSwitchRequestRecord[] = [
  {
    id: 'req-cloud-1',
    schoolId: 'school-1',
    schoolName: 'Sunrise Academy',
    schoolSlug: 'sunrise',
    eiin: '100101',
    fromMode: 'local_computer',
    toMode: 'cloud',
    status: 'pending',
    reason: 'Ready for cloud sync across staff devices',
    requestedById: 'u1',
    requestedByName: 'Headmaster',
    requestedByEmail: 'head@sunrise.edu',
    localSummary: { students: 45, teachers: 8, notices: 3, mediaCount: 12 },
    cloudSummary: { students: 0, teachers: 0, notices: 0, mediaCount: 0, storageBytes: 0 },
    cleanupSummary: null,
    hasStagedSnapshot: true,
    reviewedBy: '',
    reviewNote: '',
    reviewedAt: null,
    transferVerifiedAt: null,
    cloudCleanedAt: null,
    createdAt: '2026-11-29T06:00:00.000Z',
    updatedAt: '2026-11-29T06:00:00.000Z',
  },
  {
    id: 'req-local-2',
    schoolId: 'school-2',
    schoolName: 'Delta Model School',
    schoolSlug: 'delta',
    eiin: '200202',
    fromMode: 'cloud',
    toMode: 'local_computer',
    status: 'pending',
    reason: 'Moving all data to offline campus PC',
    requestedById: 'u2',
    requestedByName: 'Principal',
    requestedByEmail: 'principal@delta.edu',
    localSummary: null,
    cloudSummary: { students: 120, teachers: 15, notices: 9, mediaCount: 25, storageBytes: 2048000 },
    cleanupSummary: null,
    hasStagedSnapshot: false,
    reviewedBy: '',
    reviewNote: '',
    reviewedAt: null,
    transferVerifiedAt: null,
    cloudCleanedAt: null,
    createdAt: '2026-11-29T06:10:00.000Z',
    updatedAt: '2026-11-29T06:10:00.000Z',
  },
]

describe('Super Admin Storage Requests Page', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useSuperAdminStore.setState({
      institutions: [
        mkInstitution('school-1', 'Sunrise Academy', 'local_computer'),
        mkInstitution('school-2', 'Delta Model School', 'cloud'),
      ],
    })
    vi.spyOn(storageRequestsApi, 'listAll').mockResolvedValue({
      requests: SAMPLE_REQUESTS,
      pendingCount: 2,
      awaitingTransferCount: 0,
    })
    vi.spyOn(storageRequestsApi, 'approve').mockResolvedValue({
      success: true,
      request: { ...SAMPLE_REQUESTS[0], status: 'completed' },
      importedSummary: { students: 45, teachers: 8, mediaCount: 12, storageBytes: 512000 },
    })
    vi.spyOn(storageRequestsApi, 'reject').mockResolvedValue({
      success: true,
      request: { ...SAMPLE_REQUESTS[1], status: 'rejected' },
    })
  })

  it('renders pending Local -> Cloud and Cloud -> Local requests with metrics', async () => {
    render(
      <MemoryRouter>
        <RequestsPage isBn={false} />
      </MemoryRouter>
    )

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    expect(screen.getByText('Storage Switch Requests & Cloud Approvals')).toBeTruthy()
    expect(screen.getByText('Sunrise Academy')).toBeTruthy()
    expect(screen.getByText('Delta Model School')).toBeTruthy()
    expect(screen.getByText(/Local PC → Provider Cloud/)).toBeTruthy()
    expect(screen.getByText(/Provider Cloud → Local PC/)).toBeTruthy()
  })

  it('approves Local -> Cloud migration request and updates institution storageMode', async () => {
    render(
      <MemoryRouter>
        <RequestsPage isBn={false} />
      </MemoryRouter>
    )

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    const approveCloudBtn = screen.getByRole('button', { name: /Approve & Migrate to Cloud/i })
    await act(async () => {
      fireEvent.click(approveCloudBtn)
    })

    expect(storageRequestsApi.approve).toHaveBeenCalledWith('req-cloud-1')
    const updatedInst = useSuperAdminStore.getState().institutions.find((i) => i.id === 'school-1')
    expect(updatedInst?.storageMode).toBe('cloud')
  })

  it('approves Cloud -> Local PC and supports Reject with review note', async () => {
    render(
      <MemoryRouter>
        <RequestsPage isBn={false} />
      </MemoryRouter>
    )

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    const approveLocalBtn = screen.getByRole('button', { name: /Approve Switch to Local PC/i })
    await act(async () => {
      fireEvent.click(approveLocalBtn)
    })
    expect(storageRequestsApi.approve).toHaveBeenCalledWith('req-local-2')

    const rejectBtns = screen.getAllByRole('button', { name: 'Reject' })
    fireEvent.click(rejectBtns[1])

    const textarea = screen.getByPlaceholderText(/Enter rejection reason/i)
    fireEvent.change(textarea, { target: { value: 'Verify offline vault first' } })

    const confirmBtn = screen.getByRole('button', { name: /Confirm Rejection/i })
    await act(async () => {
      fireEvent.click(confirmBtn)
    })

    expect(storageRequestsApi.reject).toHaveBeenCalledWith('req-local-2', {
      reviewNote: 'Verify offline vault first',
    })
  })

  it('filters by tab and search query and resets empty filters', async () => {
    render(
      <MemoryRouter>
        <RequestsPage isBn={false} />
      </MemoryRouter>
    )

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    const completedTab = screen.getByRole('tab', { name: /Completed/i })
    fireEvent.click(completedTab)
    expect(screen.getByText('No storage switch requests found')).toBeTruthy()

    const resetBtn = screen.getByRole('button', { name: /Reset filters/i })
    fireEvent.click(resetBtn)
    expect(screen.getByText('Sunrise Academy')).toBeTruthy()
    expect(screen.getByText('Delta Model School')).toBeTruthy()
  })
})
