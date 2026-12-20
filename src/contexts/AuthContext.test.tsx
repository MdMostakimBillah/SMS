import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { AuthProvider, useAuth } from './AuthContext'
import { authApi, ApiError, type SessionUser } from '@/lib/api'
import { saveOfflineSession, OFFLINE_SESSION_KEY } from '@/lib/offlineSession'
import { clearSlug, setSlug } from '@/lib/storage'
import { useTeacherStore } from '@/store/teacherStore'
import { useUserAccountStore } from '@/store/userAccountStore'

/**
 * Phase 7 — server-authoritative session restore & Offline-First local PC execution:
 * - /me success → server user (role/schoolId from server only) + saved offline snapshot
 * - 401 → unauthenticated, offline session cleared
 * - non-401 failure without offline snapshot → restoreFailed (connection-error state)
 * - non-401 failure WITH offline snapshot → restores offline user seamlessly
 * - retryRestore re-runs the check; logout revokes + clears offline snapshot
 */
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...actual,
    authApi: {
      ...actual.authApi,
      me: vi.fn(),
      login: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
    },
  }
})

const mockedAuthApi = vi.mocked(authApi)

const SESSION_USER: SessionUser = {
  id: 'u-1',
  email: 'admin@school.test',
  name: 'School Admin',
  role: 'school_admin',
  schoolId: 'school-1',
  schoolName: 'Test School',
  avatar: null,
}

function Probe() {
  const { user, loading, restoreFailed, sessionSource, retryRestore, error, logout } = useAuth()
  if (loading) return <div data-testid="loading">loading</div>
  return (
    <div>
      <div data-testid="user">{user ? `${user.email}|${user.role}|${user.schoolId}` : 'anonymous'}</div>
      <div data-testid="restoreFailed">{restoreFailed ? 'yes' : 'no'}</div>
      <div data-testid="sessionSource">{sessionSource || 'none'}</div>
      {error && <div data-testid="error">{error}</div>}
      <button onClick={retryRestore}>retry-restore</button>
      <button onClick={() => void logout()}>logout</button>
    </div>
  )
}

function renderAuth() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  )
}

/** Legacy local identity that the old code used to restore from. */
function seedLegacyIdentity() {
  const legacy = JSON.stringify({
    email: 'legacy-admin@old.local',
    role: 'admin',
    name: 'Legacy Admin',
    institutionId: 'INST-1',
    subdomain: 'old',
    loginTimestamp: Date.now(),
  })
  localStorage.setItem('edutech_current_user', legacy)
  localStorage.setItem('edutech_user', legacy)
}

describe('AuthContext — Phase 7 server restore & Offline-First', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    vi.clearAllMocks()
    mockedAuthApi.logout.mockResolvedValue(undefined)
  })

  it('restores the session from /api/auth/me (server identity) and saves offline snapshot', async () => {
    mockedAuthApi.me.mockResolvedValue({ user: SESSION_USER })
    renderAuth()

    await waitFor(() =>
      expect(screen.getByTestId('user')).toHaveTextContent('admin@school.test|school_admin|school-1')
    )
    expect(screen.getByTestId('restoreFailed')).toHaveTextContent('no')
    expect(screen.getByTestId('sessionSource')).toHaveTextContent('server')
    expect(screen.queryByTestId('loading')).not.toBeInTheDocument()

    // Offline session snapshot was saved
    const offlineRaw = localStorage.getItem(OFFLINE_SESSION_KEY)
    expect(offlineRaw).toBeTruthy()
    const parsed = JSON.parse(offlineRaw!)
    expect(parsed.user.email).toBe('admin@school.test')
  })

  it('401 = unauthenticated even with legacy localStorage identity present, clears offline snapshot', async () => {
    seedLegacyIdentity()
    saveOfflineSession({
      user: {
        id: 'u-1',
        email: 'admin@school.test',
        name: 'School Admin',
        role: 'school_admin',
        schoolId: 'school-1',
        schoolName: 'Test School',
        avatar: null,
        subdomain: null,
      },
      savedAt: Date.now(),
    })
    mockedAuthApi.me.mockRejectedValue(new ApiError('Unauthorized', 401))
    renderAuth()

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('anonymous'))
    // Not a connection problem — the session simply ended.
    expect(screen.getByTestId('restoreFailed')).toHaveTextContent('no')
    // Offline snapshot was cleared
    expect(localStorage.getItem(OFFLINE_SESSION_KEY)).toBeNull()
  })

  it('non-401 failure without offline snapshot → restoreFailed, no user, no spinner', async () => {
    mockedAuthApi.me.mockRejectedValue(new TypeError('fetch failed'))
    renderAuth()

    await waitFor(() => expect(screen.getByTestId('restoreFailed')).toHaveTextContent('yes'))
    expect(screen.getByTestId('user')).toHaveTextContent('anonymous')
    expect(screen.queryByTestId('loading')).not.toBeInTheDocument() // no infinite spinner
  })

  it('non-401 failure WITH offline snapshot (user went offline) → restores offline session seamlessly', async () => {
    saveOfflineSession({
      user: {
        id: 'u-offline-1',
        email: 'offline-teacher@school.test',
        name: 'Offline Teacher',
        role: 'teacher',
        schoolId: 'school-offline-1',
        schoolName: 'Offline School',
        avatar: null,
        subdomain: 'offline',
      },
      savedAt: Date.now(),
    })
    mockedAuthApi.me.mockRejectedValue(new TypeError('Failed to fetch (offline)'))
    renderAuth()

    await waitFor(() =>
      expect(screen.getByTestId('user')).toHaveTextContent('offline-teacher@school.test|teacher|school-offline-1')
    )
    // No error screen!
    expect(screen.getByTestId('restoreFailed')).toHaveTextContent('no')
    expect(screen.getByTestId('sessionSource')).toHaveTextContent('offline_cache')
    expect(screen.queryByTestId('loading')).not.toBeInTheDocument()
  })

  it('retryRestore re-runs /me and picks up a recovered session', async () => {
    mockedAuthApi.me.mockRejectedValueOnce(new TypeError('fetch failed'))
    renderAuth()

    await waitFor(() => expect(screen.getByTestId('restoreFailed')).toHaveTextContent('yes'))

    mockedAuthApi.me.mockResolvedValueOnce({ user: SESSION_USER })
    fireEvent.click(screen.getByText('retry-restore'))

    await waitFor(() =>
      expect(screen.getByTestId('user')).toHaveTextContent('admin@school.test|school_admin|school-1')
    )
    expect(screen.getByTestId('restoreFailed')).toHaveTextContent('no')
    expect(mockedAuthApi.me).toHaveBeenCalledTimes(2)
  })

  it('logout revokes the server session and clears offline snapshot and user', async () => {
    mockedAuthApi.me.mockResolvedValue({ user: SESSION_USER })
    renderAuth()
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('admin@school.test'))

    expect(localStorage.getItem(OFFLINE_SESSION_KEY)).toBeTruthy()

    fireEvent.click(screen.getByText('logout'))

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('anonymous'))
    expect(mockedAuthApi.logout).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(OFFLINE_SESSION_KEY)).toBeNull()
  })

  it('signs in employee by Employee ID after admin logout reset stores in memory', async () => {
    // 1. Seed a teacher saved in localStorage under the school namespace
    setSlug('demo-inst')
    useTeacherStore.setState({
      teachers: [
        {
          id: 'ET0001',
          nameEn: 'Farhan Ahmed',
          nameBn: 'ফারহান আহমেদ',
          email: 'farhan@demo.bd',
          phone: '01711000001',
          designation: 'Lecturer',
          departmentId: 'dept-1',
          status: 'active',
          joiningDate: '2026-01-01',
        } as any,
      ],
    })
    useUserAccountStore.getState().syncFromTeachers(
      useTeacherStore.getState().teachers,
      { id: 'demo-inst', name: 'Demo Inst', slug: 'demo-inst' }
    )

    // 2. Admin logs out -> clearSlug() wipes in-memory stores & session slug
    clearSlug()
    expect(useTeacherStore.getState().teachers).toHaveLength(0)
    expect(useUserAccountStore.getState().accounts).toHaveLength(0)

    // 3. Employee visits /i/demo-inst/login and signs in with ID + default password '123456'
    window.history.pushState({}, '', '/i/demo-inst/login')
    mockedAuthApi.me.mockRejectedValue(new ApiError('Unauthorized', 401))
    mockedAuthApi.login.mockRejectedValue(new ApiError('Validation failed', 400))

    function LoginHarness() {
      const { user, login } = useAuth()
      return (
        <div>
          <div data-testid="emp-user">{user ? `${user.role}|${user.staffId}|${user.subdomain}` : 'none'}</div>
          <button onClick={() => { void login('ET0001', '123456') }}>sign-in-emp</button>
        </div>
      )
    }

    render(
      <AuthProvider>
        <LoginHarness />
      </AuthProvider>
    )

    fireEvent.click(await screen.findByText('sign-in-emp'))

    await waitFor(() => {
      expect(screen.getByTestId('emp-user')).toHaveTextContent('teacher|ET0001|demo-inst')
    })
  })

  it('rejects another institution employee local account when logging in on /i/msc/login', async () => {
    // Seed a teacher under school-other AND in unscoped legacy key
    setSlug('other-school')
    useTeacherStore.setState({
      teachers: [
        {
          id: 'ET-OTHER',
          nameEn: 'Other Teacher',
          nameBn: 'অন্য শিক্ষক',
          email: 'other@other.bd',
          phone: '01722000002',
          designation: 'Lecturer',
          departmentId: 'dept-1',
          status: 'active',
          joiningDate: '2026-01-01',
        } as any,
      ],
    })
    useUserAccountStore.getState().syncFromTeachers(
      useTeacherStore.getState().teachers,
      { id: 'other-school', name: 'Other School', slug: 'other-school' }
    )
    localStorage.setItem(
      'edutech-user-accounts',
      JSON.stringify({
        state: {
          accounts: [
            {
              id: 'acc-legacy-other',
              username: 'ET-OTHER',
              password: 'OtherPassword99',
              role: 'teacher',
              schoolId: 'other-school',
              staffId: 'ET-OTHER',
              studentId: 'ET-OTHER',
              status: 'active',
            },
          ],
        },
      })
    )
    clearSlug()

    // Attempt login on /i/msc/login with other-school employee credentials
    window.history.pushState({}, '', '/i/msc/login')
    mockedAuthApi.me.mockRejectedValue(new ApiError('Unauthorized', 401))
    mockedAuthApi.login.mockRejectedValue(new ApiError('Invalid credentials', 401))

    function CrossSchoolHarness() {
      const { user, error, login } = useAuth()
      return (
        <div>
          <div data-testid="cross-user">{user ? user.email : 'anonymous'}</div>
          <div data-testid="cross-error">{error || 'none'}</div>
          <button onClick={() => { login('ET-OTHER', 'OtherPassword99').catch(() => {}) }}>attempt-cross-login</button>
        </div>
      )
    }

    render(
      <AuthProvider>
        <CrossSchoolHarness />
      </AuthProvider>
    )

    fireEvent.click(await screen.findByText('attempt-cross-login'))

    await waitFor(() => {
      expect(screen.getByTestId('cross-error')).toHaveTextContent(/Invalid credentials/i)
    })
    expect(screen.getByTestId('cross-user')).toHaveTextContent('anonymous')
  })

  it('does not increment client lockout attempts on 503 database/server unavailability', async () => {
    mockedAuthApi.me.mockRejectedValue(new ApiError('Unauthorized', 401))
    mockedAuthApi.login.mockRejectedValue(
      new ApiError('Database is temporarily unavailable or waking up.', 503)
    )

    function UnavailableHarness() {
      const { error, isLockedOut, login } = useAuth()
      return (
        <div>
          <div data-testid="unavail-locked">{isLockedOut ? 'yes' : 'no'}</div>
          <div data-testid="unavail-error">{error || 'none'}</div>
          <button onClick={() => { login('super@edutech.local', 'StrongPass123!').catch(() => {}) }}>
            attempt-503-login
          </button>
        </div>
      )
    }

    render(
      <AuthProvider>
        <UnavailableHarness />
      </AuthProvider>
    )

    const btn = await screen.findByText('attempt-503-login')
    for (let i = 0; i < 4; i++) {
      fireEvent.click(btn)
    }

    await waitFor(() => {
      expect(screen.getByTestId('unavail-error')).toHaveTextContent(
        'Database is temporarily unavailable or waking up.'
      )
    })
    expect(screen.getByTestId('unavail-locked')).toHaveTextContent('no')
  })
})
