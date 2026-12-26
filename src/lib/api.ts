import { getSlug } from './storage'
import { getEnvApiUrl } from './env'

export const API_BASE = getEnvApiUrl()

/**
 * Resolves the base URL for API requests.
 * When the institution has configured 'Own Server (VPS)' mode, it routes directly to the custom serverUrl.
 * Otherwise, it uses the provider cloud API_BASE.
 */
export function resolveApiBase(): string {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const mode = sessionStorage.getItem('edutech_storage_mode')
      if (mode === 'local_server') {
        const url = sessionStorage.getItem('edutech_server_url')
        if (url && url.trim()) return url.trim().replace(/\/+$/, '')
      }
    }
    if (typeof localStorage !== 'undefined') {
      const mode = localStorage.getItem('edutech_storage_mode')
      if (mode === 'local_server') {
        const url = localStorage.getItem('edutech_server_url')
        if (url && url.trim()) return url.trim().replace(/\/+$/, '')
      }
      const rawStore = localStorage.getItem('edutech_class_store')
      if (rawStore) {
        try {
          const parsed = JSON.parse(rawStore)
          if (parsed?.state?.institution?.storageMode === 'local_server' && parsed?.state?.institution?.serverUrl) {
            return parsed.state.institution.serverUrl.trim().replace(/\/+$/, '')
          }
        } catch {
          /* ignore json parse error */
        }
      }
    }
  } catch {
    /* fallback */
  }
  return API_BASE
}

/**
 * Resolves media URLs (e.g. from Cloudflare R2 storage /api/media/public/:id)
 * prepending active API base if configured and path is relative.
 */
export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return ''
  const trimmed = url.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed
  }
  const normalized = trimmed.startsWith('api/') ? `/${trimmed}` : trimmed
  const base = normalized.startsWith('/api/media/') ? API_BASE : resolveApiBase()
  if (normalized.startsWith('/api/') && base) {
    return `${base.replace(/\/+$/, '')}${normalized}`
  }
  return normalized
}

/** Reads the readable double-submit CSRF cookie set by the backend. */
function getCsrfToken(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)edutech_csrf=([^;]*)/)
  return match ? decodeURIComponent(match[1]) : null
}

interface ApiOptions {
  method?: string
  body?: unknown
  headers?: Record<string, string>
  timeout?: number
  useProviderCloud?: boolean
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function apiRequest<T = unknown>(
  path: string,
  options: ApiOptions = {}
): Promise<T> {
  const { method = 'GET', body, headers = {}, timeout = 15000, useProviderCloud = false } = options
  const isMutating = method !== 'GET'
  const csrfToken = isMutating ? getCsrfToken() : null

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)

  const viewingId = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_viewing_id') : null

  const apiBase = useProviderCloud ? API_BASE : resolveApiBase()
  const targetUrl = apiBase
    ? `${apiBase}${path}`
    : typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null' && !path.startsWith('http')
    ? `${window.location.origin}${path}`
    : path

  try {
    const res = await fetch(targetUrl, {
      method,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
        ...(viewingId ? { 'x-school-id': viewingId } : {}),
        ...headers,
      },
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
      signal: controller.signal,
    })

    if (!res.ok) {
      let errorMsg = `Request failed (${res.status})`
      try {
        const data = await res.json()
        if (data.error) errorMsg = data.error
      } catch { /* non-JSON response */ }
      throw new ApiError(errorMsg, res.status)
    }

    const text = await res.text()
    return (text ? JSON.parse(text) : undefined) as T
  } finally {
    clearTimeout(timer)
  }
}

export interface SessionUser {
  id: string
  email: string
  name: string | null
  role: string
  schoolId: string | null
  schoolName: string | null
  schoolDomain?: string | null
  staffId?: string | null
  avatar: string | null
  theme?: 'light' | 'dark' | 'system' | null
  themeUpdatedAt?: number
  school?: any
}

export interface AuthResponse {
  user: SessionUser
}

export interface LoginAuthResponse {
  user?: SessionUser
  requiresVerification?: boolean
  verificationToken?: string
  verificationCode?: string
  emailSent?: boolean
  emailError?: string
  message?: string
  code?: string
}

export interface RegisterInstitutionPayload {
  name: string
  nameBn?: string
  brandName?: string
  subdomain?: string
  slug?: string
  motto?: string
  mottoBn?: string
  email?: string
  phone?: string
  address?: string
  addressBn?: string
  eiin?: string
  website?: string
  logo?: string
  banner?: string
  bannerPosition?: string
  brandColor?: string
  package?: 'Basic' | 'Standard' | 'Premium' | 'Enterprise' | string
  plan?: string
  storageMode?: string
  status?: string
  adminEmail: string
  adminPassword: string
  verificationToken?: string
  startTime?: string
  endTime?: string
  sessions?: string[]
  optionalSubjects?: string[]
}

export interface RegisterInstitutionResponse {
  success?: boolean
  id?: string
  name?: string
  slug?: string
  school?: Partial<PublicSchool> & {
    id: string
    name: string
    nameBn?: string | null
    domain: string
    email?: string | null
    phone?: string | null
    address?: string | null
    logo?: string | null
    banner?: string | null
    brandColor?: string | null
    brandName?: string | null
  }
  user?: SessionUser
  admin?: { id: string; email: string; role: string }
}

export interface PublicSchool {
  id: string
  name: string
  nameBn: string | null
  domain: string
  slug?: string
  brandName?: string | null
  brandColor?: string | null
  banner?: string | null
  bannerPosition?: string | null
  motto?: string | null
  mottoBn?: string | null
  eiin?: string | null
  website?: string | null
  addressBn?: string | null
  sessions?: string | null
  breaks?: string | null
  subjects?: Array<{ id?: string; name: string; nameBn?: string | null }>
  classesData?: string | null
  routinesData?: string | null
  package?: string
  status?: string
  plan?: string
  expiresAt?: string | null
  maxStudents?: number
  maxTeachers?: number
  paymentStatus?: string
  billingCycle?: string
  storageMode?: string | null
  serverUrl?: string | null
  folderName?: string | null
  storageBytes?: number
  mediaCount?: number
  createdAt?: string
  email: string | null
  phone: string | null
  address: string | null
  logo: string | null
  startTime: string
  endTime: string
}

export interface AccountInfo {
  id: string
  email: string
  name: string | null
  role: string
  avatar: string | null
  isActive: boolean
  createdAt: string
}

function mapRawPublicSchool(raw: any, slug: string): PublicSchool {
  return {
    id: raw.id || `INST-${slug}`,
    name: raw.name,
    nameBn: raw.nameBn || null,
    brandName: raw.brandName || null,
    brandColor: raw.brandColor || null,
    banner: raw.banner || null,
    bannerPosition: raw.bannerPosition || null,
    motto: raw.motto || null,
    mottoBn: raw.mottoBn || null,
    eiin: raw.eiin || null,
    website: raw.website || null,
    addressBn: raw.addressBn || null,
    sessions: raw.sessions || null,
    breaks: raw.breaks || null,
    ...(Array.isArray(raw.subjects) ? { subjects: raw.subjects } : {}),
    ...(raw.classesData !== undefined ? { classesData: raw.classesData } : {}),
    ...(raw.routinesData !== undefined ? { routinesData: raw.routinesData } : {}),
    package: raw.package || raw.plan || 'Basic',
    plan: raw.plan || raw.package || 'basic',
    status: raw.status || 'active',
    expiresAt: raw.expiresAt || null,
    maxStudents: raw.maxStudents,
    maxTeachers: raw.maxTeachers,
    paymentStatus: raw.paymentStatus || 'paid',
    billingCycle: raw.billingCycle || 'monthly',
    // Preserve undefined when public endpoint omits internal storageMode so local_computer mode is never clobbered
    storageMode: raw.storageMode || undefined,
    serverUrl: raw.serverUrl ?? undefined,
    folderName: raw.folderName ?? undefined,
    storageBytes: raw.storageBytes ?? 0,
    mediaCount: raw.mediaCount ?? 0,
    domain: raw.domain || raw.slug || slug,
    slug: raw.slug || raw.domain || slug,
    email: raw.email || null,
    phone: raw.phone || null,
    address: raw.address || null,
    logo: raw.logo || null,
    startTime: raw.startTime || '07:30',
    endTime: raw.endTime || '14:30',
  }
}

export const authApi = {
  login: (email: string, password: string, securityPin?: string, verificationToken?: string, institution?: string) =>
    apiRequest<LoginAuthResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password, securityPin, verificationToken, ...(institution ? { institution } : {}) },
      timeout: 35000,
    }),

  setStaffPassword: (data: { staffId: string; password: string; name?: string; email?: string }) =>
    apiRequest<{ success: boolean }>('/api/auth/staff-password', {
      method: 'POST',
      body: data,
    }),

  sendLoginOtp: (email: string, verificationToken?: string) =>
    apiRequest<{
      success: boolean
      emailSent?: boolean
      emailError?: string
      message: string
      demoCode?: string
      code?: string
      verificationCode?: string
    }>('/api/auth/send-login-otp', {
      method: 'POST',
      body: verificationToken ? { email, verificationToken } : { email },
      timeout: 25000,
    }),

  sendResetOtp: (data: { email: string; isSuperAdmin?: boolean }) =>
    apiRequest<{ success: boolean; emailSent?: boolean; emailError?: string; message: string; demoCode?: string; code?: string }>('/api/auth/send-reset-otp', {
      method: 'POST',
      body: data,
      timeout: 25000,
    }),

  sendVerificationOtp: (data: { email: string; purpose: 'registration' | 'email_change' | 'password_change' }) =>
    apiRequest<{ success: boolean; emailSent?: boolean; emailError?: string; message: string; demoCode?: string; code?: string }>(
      '/api/auth/send-verification-otp',
      {
        method: 'POST',
        body: data,
        timeout: 25000,
        useProviderCloud: data.purpose === 'registration',
      }
    ),

  verifyOtp: (data: { email: string; code: string; purpose: 'registration' | 'email_change' | 'password_change' | 'reset' }) =>
    apiRequest<{ success: boolean; verified: boolean; verificationToken: string }>('/api/auth/verify-otp', {
      method: 'POST',
      body: data,
      useProviderCloud: data.purpose === 'registration',
    }),


  emailLogin: (data: { email: string; code?: string; verified?: boolean; institution?: string }) =>
    apiRequest<LoginAuthResponse>('/api/auth/email-login', {
      method: 'POST',
      body: data,
    }),

  /** Restore the current session cleanly (returns 200 authenticated:false on server when signed out, avoiding 401 console spam). */
  me: async (): Promise<AuthResponse> => {
    const res = await apiRequest<AuthResponse & { authenticated?: boolean; user: SessionUser | null }>('/api/auth/session')
    if (res?.authenticated === false || !res?.user) {
      throw new ApiError('Authentication required', 401)
    }
    return { user: res.user }
  },

  /** Read the authenticated account's cross-device theme preference. */
  getTheme: () => apiRequest<{ theme: 'light' | 'dark' | 'system' | null; updatedAt: number }>('/api/auth/theme'),

  /** Persist the authenticated account's theme preference across devices. */
  updateTheme: (data: { theme: 'light' | 'dark' | 'system'; updatedAt?: number }) =>
    apiRequest<{ success: boolean; theme: 'light' | 'dark' | 'system' | null; updatedAt: number }>('/api/auth/theme', {
      method: 'PUT',
      body: data,
    }),

  /** Revokes the server-side session and clears cookies. */
  logout: () => apiRequest<{ success: boolean }>('/api/auth/logout', { method: 'POST' }),

  getSessions: () =>
    apiRequest<{
      sessions: Array<{ id: string; current: boolean; createdAt: string; expiresAt: string }>
    }>('/api/auth/sessions'),

  revokeSession: (id: string) =>
    apiRequest<{ success: boolean }>(`/api/auth/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  revokeOtherSessions: () =>
    apiRequest<{ success: boolean; revokedCount: number }>('/api/auth/sessions/revoke-others', {
      method: 'POST',
    }),

  getActivityLog: () =>
    apiRequest<{
      logs: Array<{
        id: string
        action: string
        actorRole: string | null
        resourceId: string | null
        outcome: string
        timestamp: string
      }>
    }>('/api/auth/activity'),

  /** Disabled server-side; kept so callers receive a clear 403 error. */
  register: (email: string, password: string, name: string, role?: string) =>
    apiRequest<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: { email, password, name, role },
    }),

  accounts: () => apiRequest<AccountInfo[]>('/api/auth/accounts'),

  getSuperAdmin: () =>
    apiRequest<{ email: string; hasCustomPassword: boolean }>('/api/auth/super-admin'),

  updateSuperAdmin: (data: {
    email?: string
    password?: string
    currentPassword?: string
    emailVerified?: boolean
    verificationToken?: string
  }) =>
    apiRequest<{ success: boolean }>('/api/auth/super-admin', {
      method: 'PUT',
      body: data,
    }),

  verifyLoginPath: (path: string) =>
    apiRequest<{ valid: boolean }>('/api/auth/verify-login-path', {
      method: 'POST',
      body: { path },
      timeout: 35000,
    }),

  getSuperAdminLoginPath: () =>
    apiRequest<{ loginPath: string; defaultPath: string }>('/api/auth/super-admin-login-path'),

  updateSuperAdminLoginPath: (loginPath: string) =>
    apiRequest<{
      success: boolean
      loginPath: string
      envSynced?: boolean
      envSyncStatus?: 'synced' | 'readonly' | 'missing' | 'disabled'
    }>('/api/auth/super-admin-login-path', {
      method: 'PUT',
      body: { loginPath },
    }),

  resetSuperAdminLoginPath: () =>
    apiRequest<{ success: boolean; loginPath: string }>('/api/auth/super-admin-login-path', {
      method: 'DELETE',
    }),

  updateCredentials: (data: {
    email?: string
    password?: string
    currentPassword?: string
    emailVerified?: boolean
    verificationToken?: string
  }) =>
    apiRequest<{ success: boolean; user?: SessionUser }>('/api/auth/credentials', {
      method: 'PUT',
      body: data,
    }),

  resetPassword: (data: { email: string; newPassword: string; code?: string; verificationToken?: string; emailVerified?: boolean }) =>
    apiRequest<{ success: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      body: data,
    }),

  registerInstitution: (data: RegisterInstitutionPayload) => {
    const s = (data.slug || data.subdomain || '').trim().toLowerCase()
    const payload = {
      ...data,
      slug: s,
      subdomain: s,
      package: data.package || 'Basic',
    }
    return apiRequest<RegisterInstitutionResponse>('/api/auth/register-institution', {
      method: 'POST',
      body: payload,
      useProviderCloud: true,
    })
  },

  getPublicSchool: async (slug: string) => {
    try {
      const res = await apiRequest<any>(`/api/schools/public/${encodeURIComponent(slug)}`, { useProviderCloud: true })
      const raw = res?.school || (res?.name ? res : null)
      if (raw) {
        return { school: mapRawPublicSchool(raw, slug) }
      }
    } catch {
      try {
        const res2 = await apiRequest<any>(`/api/institutions/${encodeURIComponent(slug)}`, { useProviderCloud: true })
        const raw2 = res2?.school || (res2?.name ? res2 : null)
        if (raw2) {
          return { school: mapRawPublicSchool(raw2, slug) }
        }
      } catch {
        /* not found */
      }
    }
    return { school: null }
  },

  getSchool: async (slugOrId: string) => {
    try {
      const res = await apiRequest<any>(`/api/schools/${encodeURIComponent(slugOrId)}`, { useProviderCloud: true })
      const raw = res?.school || (res?.name ? res : null)
      if (raw) {
        return { school: mapRawPublicSchool(raw, slugOrId) }
      }
    } catch {
      /* fall back to public endpoint */
    }
    return authApi.getPublicSchool(slugOrId)
  },

  checkSubdomain: async (slug: string): Promise<boolean> => {
    const clean = slug.trim().toLowerCase()
    if (!clean || clean.length < 2) return false
    try {
      const res = await apiRequest<{ available: boolean }>(`/api/schools/check-subdomain/${encodeURIComponent(clean)}`, {
        useProviderCloud: true,
      })
      return !!res?.available
    } catch {
      try {
        const res = await authApi.getPublicSchool(clean)
        return !res?.school
      } catch {
        return true
      }
    }
  },

  checkEmail: async (email: string): Promise<{ available: boolean; error?: string }> => {
    const clean = email.trim().toLowerCase()
    if (!clean || !clean.includes('@')) return { available: false, error: 'Invalid email' }
    try {
      const res = await apiRequest<{ available: boolean; error?: string }>(`/api/auth/check-email?email=${encodeURIComponent(clean)}`)
      return { available: !!res?.available, error: res?.error }
    } catch (err: any) {
      return { available: false, error: err?.message || 'Email check failed' }
    }
  },

  getSchools: async () => {
    try {
      const res = await apiRequest<any>('/api/schools')
      const list = Array.isArray(res) ? res : res?.items || []
      return list.map((item: any) => ({
        id: item.id,
        name: item.name,
        nameBn: item.nameBn || null,
        domain: item.domain || item.slug || '',
        slug: item.slug || item.domain || '',
        email: item.email || null,
        phone: item.phone || null,
        address: item.address || null,
        addressBn: item.addressBn || null,
        logo: item.logo || null,
        banner: item.banner || null,
        bannerPosition: item.bannerPosition || null,
        brandName: item.brandName || null,
        brandColor: item.brandColor || null,
        motto: item.motto || null,
        mottoBn: item.mottoBn || null,
        eiin: item.eiin || null,
        website: item.website || null,
        sessions: item.sessions || null,
        breaks: item.breaks || null,
        package: item.package || item.plan || 'Basic',
        plan: item.plan || item.package || 'basic',
        status: item.status || 'active',
        expiresAt: item.expiresAt || null,
        maxStudents: item.maxStudents,
        maxTeachers: item.maxTeachers,
        paymentStatus: item.paymentStatus || 'paid',
        billingCycle: item.billingCycle || 'monthly',
        storageMode: item.storageMode || 'cloud',
        serverUrl: item.serverUrl || '',
        folderName: item.folderName || '',
        storageBytes: item.storageBytes ?? 0,
        mediaCount: item.mediaCount ?? 0,
        createdAt: item.createdAt || new Date().toISOString(),
        startTime: item.startTime || '07:30',
        endTime: item.endTime || '14:30',
        _count: item._count,
      })) as Array<PublicSchool & { _count?: { users: number; teachers: number; students: number } }>
    } catch {
      return []
    }
  },

  updateSchool: async (id: string, data: Partial<PublicSchool> & Record<string, any>) => {
    return apiRequest<{ success: boolean; school?: any }>(`/api/schools/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: data,
      useProviderCloud: true,
    })
  },

  deleteSchool: async (id: string) => {
    return apiRequest<{ success: boolean; id?: string; name?: string }>(`/api/schools/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },
}

export const schoolsApi = {
  getBookmarks: async (slugOrId: string) => {
    return apiRequest<{ bookmarks: string[]; updatedAt: number; schoolId?: string | null; schoolSlug?: string }>(
      `/api/schools/${encodeURIComponent(slugOrId)}/bookmarks`
    )
  },

  saveBookmarks: async (slugOrId: string, bookmarks: string[], updatedAt?: number) => {
    return apiRequest<{ success: boolean; bookmarks: string[]; updatedAt: number; schoolId?: string | null; schoolSlug?: string }>(
      `/api/schools/${encodeURIComponent(slugOrId)}/bookmarks`,
      {
        method: 'PUT',
        body: { bookmarks, ...(updatedAt !== undefined ? { updatedAt } : {}) },
      }
    )
  },

  getPermissions: async (slugOrId: string) => {
    return apiRequest<{ roles: any[]; staffPermissions: any[]; updatedAt: number; schoolId?: string | null; schoolSlug?: string }>(
      `/api/schools/${encodeURIComponent(slugOrId)}/permissions`
    )
  },

  savePermissions: async (
    slugOrId: string,
    payload: { roles: any[]; staffPermissions: any[]; updatedAt?: number }
  ) => {
    return apiRequest<{ success: boolean; roles: any[]; staffPermissions: any[]; updatedAt: number; schoolId?: string | null; schoolSlug?: string }>(
      `/api/schools/${encodeURIComponent(slugOrId)}/permissions`,
      {
        method: 'PUT',
        body: payload,
      }
    )
  },

  getPackages: async () => {
    return apiRequest<{ packages: any[] | null }>('/api/schools/packages')
  },

  savePackages: async (packages: any[]) => {
    return apiRequest<{ success: boolean; packages: any[] }>('/api/schools/packages', {
      method: 'PUT',
      body: { packages },
    })
  },

  getTodos: async (slugOrId: string) => {
    return apiRequest<{ todos: any[]; storageMode?: string }>(
      `/api/schools/${encodeURIComponent(slugOrId)}/todos`
    )
  },

  saveTodos: async (slugOrId: string, todos: any[]) => {
    return apiRequest<{ success: boolean; todos: any[] }>(
      `/api/schools/${encodeURIComponent(slugOrId)}/todos`,
      { method: 'PUT', body: { todos } }
    )
  },

  getMessages: async (slugOrId: string) => {
    return apiRequest<{ messages: any[]; storageMode?: string }>(
      `/api/schools/${encodeURIComponent(slugOrId)}/messages`
    )
  },

  saveMessages: async (slugOrId: string, messages: any[]) => {
    return apiRequest<{ success: boolean; messages: any[] }>(
      `/api/schools/${encodeURIComponent(slugOrId)}/messages`,
      { method: 'PUT', body: { messages } }
    )
  },
}

export interface TeacherData {
  id: string
  schoolId: string
  nameEn: string
  nameBn: string | null
  gender: string | null
  dob: string | null
  bloodGroup: string | null
  religion: string | null
  phone: string | null
  email: string | null
  address: string | null
  nid: string | null
  emergencyPhone: string | null
  photo: string | null
  departmentId: string | null
  subjectIds: string[]
  designation: string | null
  qualification: string | null
  experience: string | null
  salary: string | null
  salaryStartDate: string | null
  bonus: string | null
  overtime: string | null
  festivalBonus: string | null
  status: string
  category: string | null
  joiningDate: string | null
  inTime: string | null
  outTime: string | null
  fatherNameEn: string | null
  fatherNameBn: string | null
  fatherPhone: string | null
  fatherNid: string | null
  motherNameEn: string | null
  motherNameBn: string | null
  motherPhone: string | null
  guardianName: string | null
  guardianPhone: string | null
  guardianRelation: string | null
  parentAddress: string | null
  signature: string | null
  expertSubjects: string | null
  applySalaryRule: boolean | null
  createdAt: string
  updatedAt: string
}

export interface PaginatedTeachers {
  data: TeacherData[]
  total: number
  page: number
  pageSize: number
}

export const teachersApi = {
  list: (page = 1, pageSize = 100, schoolId?: string) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
    if (schoolId) params.set('schoolId', schoolId)
    return apiRequest<PaginatedTeachers>(`/api/teachers?${params.toString()}`)
  },

  get: (id: string, schoolId?: string) =>
    apiRequest<TeacherData>(`/api/teachers/${id}${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`),

  create: (data: Partial<TeacherData>) =>
    apiRequest<TeacherData>('/api/teachers', { method: 'POST', body: data }),

  update: (id: string, data: Partial<TeacherData>) =>
    apiRequest<TeacherData>(`/api/teachers/${id}`, { method: 'PUT', body: data }),

  delete: (id: string) =>
    apiRequest<{ success: boolean }>(`/api/teachers/${id}`, { method: 'DELETE' }),
}

export interface DepartmentData {
  id: string
  schoolId: string
  name: string
  nameBn: string | null
  head: string | null
  createdAt: string
  updatedAt: string
}

export interface PaginatedDepartments {
  data: DepartmentData[]
  total: number
}

/**
 * Department CRUD against the secured API (Phase 7).
 *
 * The server derives `schoolId` from the authenticated session — it is never
 * sent from the client, so no client-supplied tenant value can influence scope.
 */
export const departmentsApi = {
  list: (schoolId?: string) =>
    apiRequest<PaginatedDepartments>(`/api/departments${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`),

  create: (data: { name: string; nameBn?: string | null; head?: string | null }) =>
    apiRequest<DepartmentData>('/api/departments', { method: 'POST', body: data }),

  update: (id: string, data: { name?: string; nameBn?: string | null; head?: string | null }) =>
    apiRequest<DepartmentData>(`/api/departments/${id}`, { method: 'PUT', body: data }),

  delete: (id: string) =>
    apiRequest<{ success: boolean }>(`/api/departments/${id}`, { method: 'DELETE' }),
}

export interface SubjectData {
  id: string
  schoolId: string
  name: string
  nameBn: string | null
  departmentId: string | null
  departmentIds?: string[]
  createdAt: string
  updatedAt: string
}

export interface PaginatedSubjects {
  data: SubjectData[]
  total: number
}

export const subjectsApi = {
  list: (schoolId?: string) =>
    apiRequest<PaginatedSubjects>(`/api/subjects${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`),
  create: (data: { name: string; nameBn?: string | null; departmentId?: string | null; departmentIds?: string[] }) =>
    apiRequest<SubjectData>('/api/subjects', { method: 'POST', body: data }),
  update: (id: string, data: { name?: string; nameBn?: string | null; departmentId?: string | null; departmentIds?: string[] }) =>
    apiRequest<SubjectData>(`/api/subjects/${id}`, { method: 'PUT', body: data }),
  delete: (id: string) =>
    apiRequest<{ success: boolean }>(`/api/subjects/${id}`, { method: 'DELETE' }),
}

export interface DesignationData {
  id: string
  schoolId: string
  name: string
  nameBn: string | null
  createdAt: string
  updatedAt: string
}

export interface PaginatedDesignations {
  data: DesignationData[]
  total: number
}

export const designationsApi = {
  list: (schoolId?: string) =>
    apiRequest<PaginatedDesignations>(`/api/designations${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`),
  create: (data: { name: string; nameBn?: string | null }) =>
    apiRequest<DesignationData>('/api/designations', { method: 'POST', body: data }),
  update: (id: string, data: { name?: string; nameBn?: string | null }) =>
    apiRequest<DesignationData>(`/api/designations/${id}`, { method: 'PUT', body: data }),
  delete: (id: string) =>
    apiRequest<{ success: boolean }>(`/api/designations/${id}`, { method: 'DELETE' }),
}

export interface ClassesResponse {
  classes: any[]
  routines: any[]
  sessionClasses?: Record<string, any[]>
  sessionRoutines?: Record<string, any[]>
  sessions?: string[]
  currentSession?: string
  breaks?: any[]
  startTime?: string
  endTime?: string
}

export const classesApi = {
  get: (schoolIdOrSlug?: string, session?: string) => {
    const slug = schoolIdOrSlug || getSlug() || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug') || sessionStorage.getItem('edutech_viewing_id') || sessionStorage.getItem('edutech_school_id')) : undefined)
    const params = new URLSearchParams()
    if (slug) {
      params.set('slug', slug)
      params.set('schoolId', slug)
    }
    if (session) params.set('session', session)
    const q = params.toString() ? `?${params.toString()}` : ''
    return apiRequest<ClassesResponse>(`/api/classes${q}`, { useProviderCloud: true })
  },
  update: (data: {
    classes?: any[]
    routines?: any[]
    sessionClasses?: Record<string, any[]>
    sessionRoutines?: Record<string, any[]>
    sessions?: string[]
    currentSession?: string
    schoolId?: string
  }) => {
    const fallbackSlug = data.schoolId || getSlug() || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug') || sessionStorage.getItem('edutech_viewing_id') || sessionStorage.getItem('edutech_school_id')) : undefined)
    const body = {
      ...data,
      schoolId: fallbackSlug || undefined,
    }
    const params = fallbackSlug ? `?schoolId=${encodeURIComponent(fallbackSlug)}` : ''
    return apiRequest<{
      success: boolean
      classes?: any[]
      routines?: any[]
      sessionClasses?: Record<string, any[]>
      sessionRoutines?: Record<string, any[]>
      sessions?: string[]
      currentSession?: string
    }>(`/api/classes${params}`, {
      method: 'PUT',
      body,
      useProviderCloud: true,
    })
  },
  updateRoutines: (routines: any[], schoolId?: string) => {
    const fallbackSlug = schoolId || getSlug() || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug') || sessionStorage.getItem('edutech_viewing_id') || sessionStorage.getItem('edutech_school_id')) : undefined)
    const params = fallbackSlug ? `?schoolId=${encodeURIComponent(fallbackSlug)}` : ''
    return apiRequest<{ success: boolean; routines?: any[] }>(`/api/classes/routines${params}`, {
      method: 'PUT',
      body: { routines, schoolId: fallbackSlug || undefined },
      useProviderCloud: true,
    })
  },
}

export interface FeesResponse {
  structures?: any[]
  payments?: any[]
  feeCategories?: any[]
  waiverCategories?: any[]
  waiverEntries?: any[]
  studentWaivers?: any[]
  onlinePaymentRequests?: any[]
}

export const feesApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<FeesResponse>(`/api/fees${q}`)
  },
  update: (data: {
    structures?: any[]
    payments?: any[]
    feeCategories?: any[]
    waiverCategories?: any[]
    waiverEntries?: any[]
    studentWaivers?: any[]
    onlinePaymentRequests?: any[]
    schoolId?: string
  }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean } & FeesResponse>('/api/fees', {
      method: 'PUT',
      body,
    })
  },
  createPayment: (payment: any, schoolId?: string) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const q = (schoolId || fallbackSlug) ? `?slug=${encodeURIComponent(schoolId || fallbackSlug!)}` : ''
    return apiRequest<{ success: boolean; payment: any }>(`/api/fees/payments${q}`, {
      method: 'POST',
      body: payment,
    })
  },
  createPaymentsBatch: (
    payments: any[],
    opts?: { schoolId?: string; preserveReceiptNo?: boolean }
  ) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const targetSlug = opts?.schoolId || fallbackSlug || undefined
    return apiRequest<{ success: boolean; receiptNo?: string; payments: any[] }>('/api/fees/payments/batch', {
      method: 'POST',
      body: {
        payments,
        preserveReceiptNo: Boolean(opts?.preserveReceiptNo),
        schoolId: targetSlug,
      },
    })
  },
  deletePaymentsBatch: (ids: string[], schoolId?: string) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    return apiRequest<{ success: boolean; deleted: number }>('/api/fees/payments/delete-batch', {
      method: 'POST',
      body: {
        ids,
        schoolId: schoolId || fallbackSlug || undefined,
      },
    })
  },
}

export interface StoreResponse {
  products?: any[]
  categories?: any[]
  sales?: any[]
}

export const storeApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<StoreResponse>(`/api/store${q}`)
  },
  update: (data: {
    products?: any[]
    categories?: any[]
    sales?: any[]
    schoolId?: string
  }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean } & StoreResponse>('/api/store', {
      method: 'PUT',
      body,
    })
  },
  createSale: (sale: any, schoolId?: string) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const q = (schoolId || fallbackSlug) ? `?slug=${encodeURIComponent(schoolId || fallbackSlug!)}` : ''
    return apiRequest<{ success: boolean; sale: any; products?: any[] }>(`/api/store/sales${q}`, {
      method: 'POST',
      body: sale,
    })
  },
}

export interface TransportResponse {
  vehicles?: any[]
  routes?: any[]
  assignments?: any[]
}

export const transportApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<TransportResponse>(`/api/transport${q}`)
  },
  update: (data: {
    vehicles?: any[]
    routes?: any[]
    assignments?: any[]
    schoolId?: string
  }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean } & TransportResponse>('/api/transport', {
      method: 'PUT',
      body,
    })
  },
}

export interface HostelResponse {
  rooms?: any[]
  assignments?: any[]
}

export const hostelApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<HostelResponse>(`/api/hostel${q}`)
  },
  update: (data: {
    rooms?: any[]
    assignments?: any[]
    schoolId?: string
  }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean } & HostelResponse>('/api/hostel', {
      method: 'PUT',
      body,
    })
  },
}

export interface OthersIncomeResponse {
  categories?: any[]
  assignments?: any[]
}

export const othersIncomeApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<OthersIncomeResponse>(`/api/others-income${q}`)
  },
  update: (data: {
    categories?: any[]
    assignments?: any[]
    schoolId?: string
  }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean } & OthersIncomeResponse>('/api/others-income', {
      method: 'PUT',
      body,
    })
  },
}

export interface ExpensesResponse {
  categories?: any[]
  expenses?: any[]
}

export const expensesApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<ExpensesResponse>(`/api/expenses${q}`)
  },
  update: (data: {
    categories?: any[]
    expenses?: any[]
    schoolId?: string
  }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean } & ExpensesResponse>('/api/expenses', {
      method: 'PUT',
      body,
    })
  },
}

export interface NotificationsResponse {
  storageMode?: string
  notifications?: any[]
}

export const notificationsApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<NotificationsResponse>(`/api/notifications${q}`)
  },
  update: (data: {
    notifications?: any[]
    schoolId?: string
  }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean; count?: number } & NotificationsResponse>('/api/notifications', {
      method: 'PUT',
      body,
    })
  },
  broadcast: (notification: any) => {
    return apiRequest<{ success: boolean; notification?: any; schoolsCount?: number }>('/api/notifications/broadcast', {
      method: 'POST',
      body: { notification },
    })
  },
}

export type PaymentMethodType = 'bkash' | 'nagad' | 'rocket' | 'upay' | 'bank'

export interface GatewayAccountConfig {
  number: string
  type: 'personal' | 'merchant' | 'agent'
  qrCodeUrl?: string
  instructions: string
  instructionsBn: string
  active: boolean
}

export interface BankAccountConfig {
  bankName: string
  accountName: string
  accountNumber: string
  branch: string
  routingNumber?: string
  instructions: string
  instructionsBn: string
  active: boolean
}

export interface PaymentGatewaysConfig {
  bkash: GatewayAccountConfig
  nagad: GatewayAccountConfig
  rocket: GatewayAccountConfig
  upay: GatewayAccountConfig
  bank: BankAccountConfig
}

export type BkashConfig = GatewayAccountConfig

export interface InstitutionPayment {
  id: string
  schoolId: string
  schoolName: string
  schoolSlug: string
  eiin?: string
  packageName: string
  packageId?: string
  amount: number
  months: number
  senderNumber: string
  senderBkashNumber: string // alias for backward compatibility
  trxId: string
  paymentMethod: PaymentMethodType
  status: 'pending' | 'approved' | 'rejected'
  submittedAt: string
  reviewedAt?: string
  reviewedBy?: string
  rejectionReason?: string
  notes?: string
}

export const institutionPaymentsApi = {
  getConfig: () =>
    apiRequest<{ config: BkashConfig; gateways?: PaymentGatewaysConfig }>('/api/institution-payments/config'),
  updateConfig: (config: Partial<BkashConfig> | { gateways?: Partial<PaymentGatewaysConfig> }) =>
    apiRequest<{ success: boolean; config: BkashConfig; gateways?: PaymentGatewaysConfig }>('/api/institution-payments/config', {
      method: 'PUT',
      body: config,
    }),
  updateGatewaysConfig: (gateways: Partial<PaymentGatewaysConfig>) =>
    apiRequest<{ success: boolean; gateways: PaymentGatewaysConfig; config: BkashConfig }>('/api/institution-payments/config', {
      method: 'PUT',
      body: { gateways },
    }),
  getAll: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<{ payments: InstitutionPayment[] }>(`/api/institution-payments${q}`)
  },
  submit: (data: Partial<InstitutionPayment>) =>
    apiRequest<{ success: boolean; payment: InstitutionPayment }>('/api/institution-payments', {
      method: 'POST',
      body: data,
    }),
  approve: (id: string, override?: { packageName?: string; months?: number }) =>
    apiRequest<{ success: boolean; payment: InstitutionPayment; school?: any }>(
      `/api/institution-payments/${encodeURIComponent(id)}/approve`,
      {
        method: 'POST',
        body: override || {},
      }
    ),
  reject: (id: string, reason: string) =>
    apiRequest<{ success: boolean; payment: InstitutionPayment }>(
      `/api/institution-payments/${encodeURIComponent(id)}/reject`,
      {
        method: 'POST',
        body: { reason },
      }
    ),
}

export interface HRResponse {
  increments?: any[]
  bonuses?: any[]
  promotions?: any[]
  funds?: any[]
  homeworkRecords?: any[]
  dailyReports?: any[]
  recommendations?: any[]
  monthlySalaryConfigs?: any[]
  facilities?: any[]
  teacherFacilities?: any[]
}

export const hrApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<HRResponse>(`/api/hr${q}`)
  },
  update: (data: HRResponse & { schoolId?: string }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean } & HRResponse>('/api/hr', {
      method: 'PUT',
      body,
    })
  },
}

export interface ExamsResponse {
  examConfigs?: any[]
  subjectMarkConfigs?: any[]
  studentMarks?: any[]
  routines?: any[]
  rooms?: any[]
  seatPlans?: any[]
  invigilators?: any[]
  attendances?: any[]
  omrConfigs?: any[]
  extraMarks?: any[]
  extraMarkTypes?: any[]
  marksheetConfigs?: any[]
  generalAbilities?: any[]
  gradeScales?: any[]
  workingDays?: any[]
  promotions?: any[]
  cumulativeSheets?: any[]
  marksEntryStatuses?: any[]
  omrTemplates?: any[]
  markAdjustments?: any[]
}

export const examsApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<ExamsResponse>(`/api/exams${q}`)
  },
  update: (data: ExamsResponse & { schoolId?: string }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean } & ExamsResponse>('/api/exams', {
      method: 'PUT',
      body,
    })
  },
  saveMarksBatch: (data: {
    marks: any[]
    entryStatus?: {
      examId: string
      classId: string
      sectionId: string
      subjectId: string
      teacherId?: string
      status: 'pending' | 'in-progress' | 'completed' | 'locked'
      totalStudents: number
      enteredCount: number
      lockedAt?: string | null
    }
    schoolId?: string
  }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    return apiRequest<{ success: boolean; count: number; updatedMarks: any[]; serverTime: string }>(
      '/api/exams/marks/batch',
      {
        method: 'POST',
        body: {
          ...data,
          schoolId: data.schoolId || fallbackSlug || undefined,
        },
      }
    )
  },
  saveAttendanceBatch: (data: { attendances: any[]; schoolId?: string }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    return apiRequest<{ success: boolean; count: number; attendances: any[] }>(
      '/api/exams/attendance/batch',
      {
        method: 'POST',
        body: {
          ...data,
          schoolId: data.schoolId || fallbackSlug || undefined,
        },
      }
    )
  },
}

export interface SyllabusResponse {
  syllabi: any[]
  storageMode?: string
}

export const syllabusApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<SyllabusResponse>(`/api/syllabus${q}`)
  },
  update: (data: { syllabi: any[]; schoolId?: string }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean; count: number } & SyllabusResponse>('/api/syllabus', {
      method: 'PUT',
      body,
    })
  },
}

export interface AssignmentsResponse {
  assignments?: any[]
  submissions?: any[]
  storageMode?: string
  message?: string
}

export const assignmentsApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<AssignmentsResponse>(`/api/assignments${q}`)
  },
  update: (data: { assignments?: any[]; submissions?: any[]; schoolId?: string }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean; count?: number; submissionsCount?: number } & AssignmentsResponse>('/api/assignments', {
      method: 'PUT',
      body,
    })
  },
}

export interface OnlineClassesResponse {
  classes?: any[]
  storageMode?: string
  message?: string
}

export const onlineClassesApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<OnlineClassesResponse>(`/api/online${q}`)
  },
  update: (data: { classes?: any[]; schoolId?: string }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean; count?: number } & OnlineClassesResponse>('/api/online', {
      method: 'PUT',
      body,
    })
  },
}

export interface OnlineClassResponse {
  classes?: any[]
  storageMode?: string
  message?: string
}

export const onlineApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<OnlineClassResponse>(`/api/online${q}`)
  },
  update: (data: { classes: any[]; schoolId?: string }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean; count?: number; storageMode?: string } & OnlineClassResponse>('/api/online', {
      method: 'PUT',
      body,
    })
  },
}

export interface NoticeData {
  id: string
  schoolId: string
  title: string
  titleBn: string | null
  content: string
  contentBn: string | null
  author: string | null
  authorBn: string | null
  target: string
  priority: string
  category: string
  pinned: boolean
  isActive: boolean
  publishedAt: string
  expiresAt: string | null
  storage: string | null
  localId: string | null
  createdAt: string
  updatedAt: string
}

export interface NoticeInput {
  title: string
  titleBn?: string | null
  content: string
  contentBn?: string | null
  author?: string | null
  authorBn?: string | null
  target: string
  priority: string
  category: string
  pinned: boolean
  isActive: boolean
  publishedAt: string
  expiresAt?: string | null
  storage?: string | null
}

export interface NoticeImportResult {
  imported: number
  skipped: number
  conflicts: Array<{ localId: string; title: string; reason: string }>
}

/**
 * Notices API (first localStorage→API domain migration).
 *
 * Tenant scope is always derived server-side from the authenticated session;
 * no institution id is ever sent by the client. `importLocal` is the one-time
 * migration path: each legacy record carries its old local id as `localId`,
 * which the server uses as a per-tenant idempotency key (re-imports skip,
 * conflicts are reported — nothing is overwritten or duplicated).
 */
export const noticesApi = {
  list: (params?: { schoolId?: string }) => {
    const query = params?.schoolId ? `?schoolId=${encodeURIComponent(params.schoolId)}` : ''
    return apiRequest<{ data: NoticeData[]; total: number }>(`/api/notices${query}`)
  },

  create: (data: NoticeInput) => apiRequest<NoticeData>('/api/notices', { method: 'POST', body: data }),

  update: (id: string, data: Partial<NoticeInput>) =>
    apiRequest<NoticeData>(`/api/notices/${id}`, { method: 'PUT', body: data }),

  remove: (id: string) => apiRequest<{ success: boolean }>(`/api/notices/${id}`, { method: 'DELETE' }),

  importLocal: (items: Array<NoticeInput & { localId: string }>) =>
    apiRequest<NoticeImportResult>('/api/notices/import', { method: 'POST', body: { items } }),

  categories: () => apiRequest<{ data: string[] }>('/api/notices/categories'),

  addCategory: (name: string) =>
    apiRequest<{ name: string }>('/api/notices/categories', { method: 'POST', body: { name } }),

  removeCategory: (name: string) =>
    apiRequest<{ success: boolean; reassigned: number }>(
      `/api/notices/categories/${encodeURIComponent(name)}`,
      { method: 'DELETE' }
    ),
}

export interface StudentRecord {
  id: string
  schoolId: string
  nameEn: string
  nameBn: string | null
  phone: string | null
  email: string | null
  photo: string | null
  class: string | null
  section: string | null
  roll?: string | null
  academicYear?: string | null
  dob?: string | null
  gender?: string | null
  bloodGroup?: string | null
  religion?: string | null
  nationality?: string | null
  admissionDate: string | null
  previousSchool?: string | null
  presentAddress?: string | null
  permanentAddress?: string | null
  status: string
  fatherNameEn: string | null
  fatherNameBn?: string | null
  fatherOccupation?: string | null
  fatherPhone: string | null
  fatherNid?: string | null
  motherNameEn: string | null
  motherNameBn?: string | null
  motherOccupation?: string | null
  motherPhone: string | null
  motherNid?: string | null
  guardianName?: string | null
  guardianRelation?: string | null
  guardianPhone?: string | null
  district: string | null
  teacherId?: string | null
  billingDate?: string | null
  approvedAt?: string | null
  approvedBy?: string | null
  inactiveAt?: string | null
  inactiveReason?: string | null
  active: boolean
  createdAt: string
  updatedAt: string
}

export const studentsApi = {
  list: (params?: { page?: number; pageSize?: number; class?: string; section?: string; academicYear?: string; status?: string; search?: string }) => {
    const qs = new URLSearchParams()
    if (params?.page) qs.set('page', String(params.page))
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize))
    if (params?.class) qs.set('class', params.class)
    if (params?.section) qs.set('section', params.section)
    if (params?.academicYear) qs.set('academicYear', params.academicYear)
    if (params?.status) qs.set('status', params.status)
    if (params?.search) qs.set('search', params.search)
    const qStr = qs.toString()
    return apiRequest<{ students: StudentRecord[]; total: number; page: number; pageSize: number; totalPages: number }>(
      `/api/students${qStr ? `?${qStr}` : ''}`
    )
  },
  get: (id: string) => apiRequest<{ student: StudentRecord }>(`/api/students/${encodeURIComponent(id)}`),
  create: (data: Partial<StudentRecord>) => apiRequest<{ student: StudentRecord }>('/api/students', { method: 'POST', body: data }),
  bulkSave: (students: Partial<StudentRecord>[]) => apiRequest<{ students: StudentRecord[]; count: number }>('/api/students/bulk', { method: 'POST', body: { students } }),
  update: (id: string, data: Partial<StudentRecord>) => apiRequest<{ student: StudentRecord }>(`/api/students/${encodeURIComponent(id)}`, { method: 'PUT', body: data }),
  delete: (id: string) => apiRequest<{ success: boolean }>(`/api/students/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

export interface BackupStatusResponse {
  database: string
  timestamp: string
  telegramConfigured: boolean
  counts: {
    schools: number
    teachers: number
    students: number
    departments: number
    notices: number
  }
}

export interface TelegramTestResponse {
  success: boolean
  message: string
  bot?: {
    username: string
    name: string
  }
  error?: string
}

export interface TelegramBackupResponse {
  success: boolean
  message: string
  filename?: string
  size?: string
  sha256?: string
  timestamp?: string
  error?: string
}

export const backupApi = {
  getStatus: () => apiRequest<BackupStatusResponse>('/api/backup/status'),
  testTelegram: (data: { botToken?: string; chatId?: string }) =>
    apiRequest<TelegramTestResponse>('/api/backup/telegram/test', {
      method: 'POST',
      body: data,
    }),
  sendTelegramBackup: (data: {
    botToken?: string
    chatId?: string
    schoolId?: string
    schoolSlug?: string
    schoolName?: string
    clientData?: Record<string, any>
  }) =>
    apiRequest<TelegramBackupResponse>('/api/backup/telegram/send', {
      method: 'POST',
      body: data,
    }),
  testEmail: (data: { email: string }) =>
    apiRequest<{ success: boolean; message: string; email: string }>('/api/backup/email/test', {
      method: 'POST',
      body: data,
    }),
  sendEmailBackup: (data: {
    email: string
    schoolSlug?: string
    schoolName?: string
    clientData?: Record<string, any>
  }) =>
    apiRequest<{ success: boolean; message: string; details?: any }>('/api/backup/email/send', {
      method: 'POST',
      body: data,
    }),
  getExportUrl: (schoolId?: string) =>
    `/api/backup/export${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`,
}

export interface AttendanceResponse {
  storageMode?: string
  attendance: Record<string, Record<string, any>>
  devices?: any[]
  rfidEntries?: any[]
  fpEntries?: any[]
  faceEntries?: any[]
  mobileDevices?: any[]
  deviceLogs?: any[]
}

export interface AttendancePunchPayload {
  personId?: string
  rfidCard?: string
  fpId?: number
  faceId?: number
  type?: 'in' | 'out'
  time?: string
  date?: string
  deviceId?: string
  method?: 'manual' | 'punch' | 'rfid' | 'fingerprint' | 'face' | 'mobile'
}

export const attendanceApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<AttendanceResponse>(`/api/attendance${q}`)
  },
  updateAttendance: (data: { attendance: Record<string, any>; schoolId?: string }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean; attendance: Record<string, any> }>('/api/attendance', {
      method: 'PUT',
      body,
    })
  },
  patchAttendanceBatch: (data: { attendance: Record<string, Record<string, any>>; schoolId?: string }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    return apiRequest<{ success: boolean }>('/api/attendance/batch', {
      method: 'PATCH',
      body: {
        ...data,
        schoolId: data.schoolId || fallbackSlug || undefined,
      },
    })
  },
  updateDevices: (data: {
    devices?: any[]
    rfidEntries?: any[]
    fpEntries?: any[]
    faceEntries?: any[]
    mobileDevices?: any[]
    deviceLogs?: any[]
    schoolId?: string
  }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean }>('/api/attendance/devices', {
      method: 'PUT',
      body,
    })
  },
  recordPunch: (data: AttendancePunchPayload) => {
    return apiRequest<{ success: boolean; personId: string; date: string; time: string; type: 'in' | 'out'; method: string; deviceId: string; punches: any[] }>('/api/attendance/punch', {
      method: 'POST',
      body: data,
    })
  },
}

export interface LibraryResponse {
  books?: any[]
  categories?: any[]
  copies?: any[]
  borrowings?: any[]
  digitalBooks?: any[]
  readingSessions?: any[]
  settings?: any
  storageMode?: string
  message?: string
}

export const libraryApi = {
  get: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<LibraryResponse>(`/api/library${q}`)
  },
  update: (data: {
    books?: any[]
    categories?: any[]
    copies?: any[]
    borrowings?: any[]
    digitalBooks?: any[]
    readingSessions?: any[]
    settings?: any
    schoolId?: string
  }) => {
    const fallbackSlug = typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined
    const body = {
      ...data,
      schoolId: data.schoolId || fallbackSlug || undefined,
    }
    return apiRequest<{ success: boolean; counts?: Record<string, number> } & LibraryResponse>('/api/library', {
      method: 'PUT',
      body,
    })
  },
}

export interface SmsBalancePayload {
  allocated: number
  used: number
  remaining: number
}

export interface SmsSchoolSummary {
  id: string
  name: string
  nameBn: string
  slug: string
  subdomain: string
  phone: string
  email: string
  eiin: string
  status: string
  balance: SmsBalancePayload
}

export interface SmsOverviewResponse {
  masterPool: {
    totalPurchased: number
    totalAllocated: number
    totalUsed: number
    available: number
  }
  gatewayConfig: {
    providerName: string
    providerType: 'bulksmsbd' | 'smsnetbd' | 'greenweb' | 'mimsms' | 'sslwireless' | 'sim_gateway' | 'http_api' | 'custom'
    apiUrl: string
    senderId: string
    username: string
    isActive: boolean
    hasApiKey: boolean
    maskedApiKey: string
    hasPassword: boolean
  }
  schools: SmsSchoolSummary[]
  purchases: Array<{
    id: string
    provider: string
    quantity: number
    unitPrice: number
    totalCost: number
    refId: string
    purchasedAt: string
    notes?: string | null
  }>
  allocations: Array<{
    id: string
    schoolId: string
    schoolName: string
    amount: number
    type: 'credit' | 'debit'
    note?: string | null
    allocatedAt: string
    allocatedBy?: string | null
  }>
  dispatchLogs: Array<{
    id: string
    schoolId?: string | null
    schoolName: string
    phone: string
    message: string
    triggerType: 'fee' | 'exam' | 'attendance' | 'admission' | 'manual' | 'broadcast' | 'test'
    provider: string
    providerMessageId?: string | null
    segments: number
    status: 'sent' | 'delivered' | 'failed'
    providerResponse?: string | null
    error?: string | null
    sentAt: string
  }>
}

export const smsApi = {
  getSuperAdminOverview: () => apiRequest<SmsOverviewResponse>('/api/sms/super-admin/overview'),

  checkProviderBalance: () =>
    apiRequest<{
      success: boolean
      provider: string
      balanceText?: string
      balanceNumeric?: number | null
      currency?: string
      error?: string
    }>('/api/sms/super-admin/provider-balance'),

  updateGateway: (data: {
    providerName: string
    providerType: string
    apiUrl?: string
    senderId?: string
    username?: string
    isActive: boolean
    apiKey?: string
    password?: string
    clearApiKey?: boolean
  }) =>
    apiRequest<{ success: boolean; gatewayConfig: SmsOverviewResponse['gatewayConfig'] }>('/api/sms/super-admin/gateway', {
      method: 'PUT',
      body: data,
    }),

  recordPurchase: (data: {
    provider: string
    quantity: number
    totalCost: number
    refId?: string
    notes?: string
  }) =>
    apiRequest<{
      success: boolean
      purchase: SmsOverviewResponse['purchases'][number]
      masterPool: SmsOverviewResponse['masterPool']
    }>('/api/sms/super-admin/purchases', {
      method: 'POST',
      body: data,
    }),

  allocateToSchool: (data: { schoolId: string; amount: number; type?: 'credit' | 'debit'; note?: string }) =>
    apiRequest<{
      success: boolean
      allocation: SmsOverviewResponse['allocations'][number]
      balance: SmsBalancePayload
      masterPool: SmsOverviewResponse['masterPool']
    }>('/api/sms/super-admin/allocations', {
      method: 'POST',
      body: data,
    }),

  distributeAll: (data: {
    mode: 'per_school' | 'split_total'
    amount: number
    schoolIds?: string[]
    onlyActive?: boolean
    note?: string
  }) =>
    apiRequest<{
      success: boolean
      distributedCount: number
      totalDistributed: number
      allocations: SmsOverviewResponse['allocations']
      masterPool: SmsOverviewResponse['masterPool']
    }>('/api/sms/super-admin/distribute-all', {
      method: 'POST',
      body: data,
    }),

  superAdminBroadcast: (data: {
    recipients?: string[]
    schoolIds?: string[]
    allSchools?: boolean
    message: string
    triggerType?: 'broadcast' | 'test'
  }) =>
    apiRequest<{
      success: boolean
      partialSuccess?: boolean
      sentCount: number
      failedCount: number
      skippedCount: number
      segmentsPerSms: number
      isUnicode: boolean
      error?: string
      logs: SmsOverviewResponse['dispatchLogs']
      masterPool: SmsOverviewResponse['masterPool']
    }>('/api/sms/super-admin/broadcast', {
      method: 'POST',
      body: data,
    }),

  getBalance: (schoolIdOrSlug?: string) => {
    const slug = schoolIdOrSlug || (typeof window !== 'undefined' ? (sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')) : undefined)
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : ''
    return apiRequest<{
      schoolId: string
      schoolName: string
      balance: SmsBalancePayload
      gatewayConfigured: boolean
      providerName: string
      allocations: SmsOverviewResponse['allocations']
      recentLogs: SmsOverviewResponse['dispatchLogs']
    }>(`/api/sms/balance${q}`)
  },

  sendSingle: (data: {
    phone: string
    message: string
    triggerType?: 'fee' | 'exam' | 'attendance' | 'admission' | 'manual'
    schoolId?: string
    slug?: string
  }) =>
    apiRequest<{
      success: boolean
      status: 'sent' | 'delivered' | 'failed'
      messageId: string
      segmentsUsed: number
      providerResponse?: string
      error?: string
      balance: SmsBalancePayload
    }>('/api/sms/send', {
      method: 'POST',
      body: data,
    }),

  sendBulk: (data: {
    phones: string[]
    message: string
    triggerType?: 'fee' | 'exam' | 'attendance' | 'admission' | 'manual'
    schoolId?: string
    slug?: string
  }) =>
    apiRequest<{
      success: boolean
      status: 'sent' | 'delivered' | 'failed'
      messageId: string
      sentCount: number
      failedCount: number
      segmentsUsed: number
      error?: string
      balance: SmsBalancePayload
    }>('/api/sms/send-bulk', {
      method: 'POST',
      body: data,
    }),
}

export type StorageRequestStatus =
  | 'pending'
  | 'approved_awaiting_local_pull'
  | 'completed'
  | 'rejected'
  | 'cancelled'

export interface StorageSummaryCounts {
  students?: number
  teachers?: number
  classes?: number
  departments?: number
  subjects?: number
  designations?: number
  notices?: number
  mediaCount?: number
  storageBytes?: number
}

export interface StorageSwitchRequestRecord {
  id: string
  schoolId: string
  schoolName: string
  schoolSlug: string
  eiin: string
  fromMode: 'cloud' | 'local_computer' | 'local_server' | string
  toMode: 'cloud' | 'local_computer' | string
  status: StorageRequestStatus
  reason: string
  requestedById: string | null
  requestedByName: string
  requestedByEmail: string
  localSummary: StorageSummaryCounts | null
  cloudSummary: StorageSummaryCounts | null
  cleanupSummary: (Record<string, unknown> & { freedBytes?: number; deletedMediaCount?: number }) | null
  hasStagedSnapshot: boolean
  reviewedBy: string
  reviewNote: string
  reviewedAt: string | null
  transferVerifiedAt: string | null
  cloudCleanedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface StorageCloudExportBundle {
  metadata: {
    app: string
    version: string
    exportedAt: string
    schoolId: string
    schoolSlug: string
    schoolName: string
    counts: StorageSummaryCounts
  }
  stores: Record<string, unknown>
}

export const storageRequestsApi = {
  create: (data: {
    toMode: 'cloud' | 'local_computer'
    reason?: string
    folderName?: string
    localSummary?: StorageSummaryCounts
    stagedSnapshot?: {
      metadata?: Record<string, unknown>
      stores: Record<string, unknown>
    }
  }) =>
    apiRequest<{ success: boolean; request: StorageSwitchRequestRecord }>('/api/storage-requests', {
      method: 'POST',
      body: data,
      useProviderCloud: true,
    }),

  getMine: (schoolId?: string) => {
    const q = schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''
    return apiRequest<{
      storageMode: string
      requests: StorageSwitchRequestRecord[]
      activeRequest: StorageSwitchRequestRecord | null
    }>(`/api/storage-requests/mine${q}`, { useProviderCloud: true })
  },

  refreshSnapshot: (
    id: string,
    data: {
      localSummary?: StorageSummaryCounts
      stagedSnapshot: {
        metadata?: Record<string, unknown>
        stores: Record<string, unknown>
      }
    }
  ) =>
    apiRequest<{ success: boolean; request: StorageSwitchRequestRecord }>(
      `/api/storage-requests/${encodeURIComponent(id)}/refresh-snapshot`,
      {
        method: 'POST',
        body: data,
        useProviderCloud: true,
      }
    ),

  cancel: (id: string) =>
    apiRequest<{ success: boolean; request: StorageSwitchRequestRecord }>(
      `/api/storage-requests/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        useProviderCloud: true,
      }
    ),

  getCloudExport: (id: string) =>
    apiRequest<StorageCloudExportBundle>(
      `/api/storage-requests/${encodeURIComponent(id)}/cloud-export`,
      { useProviderCloud: true }
    ),

  finalizeLocal: (
    id: string,
    data: { folderName?: string; verifiedCounts?: StorageSummaryCounts }
  ) =>
    apiRequest<{
      success: boolean
      request: StorageSwitchRequestRecord
      cleanupSummary: {
        deletedStudents: number
        deletedTeachers: number
        deletedDepartments: number
        deletedSubjects: number
        deletedDesignations: number
        deletedNotices: number
        deletedMediaCount: number
        freedBytes: number
      }
    }>(`/api/storage-requests/${encodeURIComponent(id)}/finalize-local`, {
      method: 'POST',
      body: data,
      useProviderCloud: true,
    }),

  listAll: (status = 'all') => {
    const q = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : ''
    return apiRequest<{
      requests: StorageSwitchRequestRecord[]
      pendingCount: number
      awaitingTransferCount: number
    }>(`/api/storage-requests${q}`, { useProviderCloud: true })
  },

  approve: (id: string, data?: { reviewNote?: string; forceImmediatePurge?: boolean }) =>
    apiRequest<{
      success: boolean
      request: StorageSwitchRequestRecord
      importedSummary?: StorageSummaryCounts
      cleanupSummary?: Record<string, unknown>
    }>(`/api/storage-requests/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      body: data || {},
      useProviderCloud: true,
    }),

  reject: (id: string, data?: { reviewNote?: string }) =>
    apiRequest<{ success: boolean; request: StorageSwitchRequestRecord }>(
      `/api/storage-requests/${encodeURIComponent(id)}/reject`,
      {
        method: 'POST',
        body: data || {},
        useProviderCloud: true,
      }
    ),
}




