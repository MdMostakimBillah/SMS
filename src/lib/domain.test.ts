import { describe, it, expect, afterEach, vi } from 'vitest'
import { getBaseDomain, getInstitutionPathUrl } from './domain'
import { resolveInstitution } from '@/hooks/useSubdomain'
import { PACKAGES, type Institution } from '@/store/superAdminStore'

function makeInstitution(overrides: Partial<Institution> = {}): Institution {
  return {
    id: 'inst-1',
    name: 'Demo School',
    nameBn: 'ডেমো স্কুল',
    email: 'demo@school.local',
    phone: '01700000000',
    address: 'Dhaka',
    addressBn: 'ঢাকা',
    eiin: '123456',
    website: '',
    subdomain: 'demo',
    slug: 'demo',
    status: 'active',
    package: PACKAGES[0],
    expiresAt: null,
    storageMode: 'cloud',
    serverUrl: '',
    folderName: '',
    storageBytes: 0,
    mediaCount: 0,
    createdAt: '2026-01-01',
    lastLogin: '-',
    logo: '',
    banner: '',
    brandColor: '#6366f1',
    brandName: 'Demo',
    motto: '',
    mottoBn: '',
    startTime: '07:30',
    endTime: '14:30',
    sessions: ['2025-26'],
    accessModes: { pathBased: true, subdomainBased: true, customDomain: '' },
    ...overrides,
  }
}

describe('domain resolution', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('uses explicit NEXT_PUBLIC_BASE_DOMAIN / VITE_BASE_DOMAIN when configured', () => {
    vi.stubEnv('VITE_BASE_DOMAIN', 'https://edutech.pro.bd/')
    expect(getBaseDomain()).toBe('edutech.pro.bd')
    expect(getInstitutionPathUrl('green-valley')).toBe('edutech.pro.bd/i/green-valley')
  })

  it('falls back to window.location.hostname on *.pages.dev without false subdomain match', () => {
    const inst = makeInstitution()
    vi.stubEnv('VITE_BASE_DOMAIN', '')
    const resolvedPath = resolveInstitution('edutech-sms.pages.dev', '/i/demo', [inst])
    expect(resolvedPath?.mode).toBe('path')
    expect(resolvedPath?.slug).toBe('demo')
  })

  it('resolves subdomain mode when custom base domain is configured', () => {
    const inst = makeInstitution()
    vi.stubEnv('VITE_BASE_DOMAIN', 'edutech.pro.bd')
    const resolved = resolveInstitution('demo.edutech.pro.bd', '/', [inst])
    expect(resolved?.mode).toBe('subdomain')
    expect(resolved?.slug).toBe('demo')
  })
})
