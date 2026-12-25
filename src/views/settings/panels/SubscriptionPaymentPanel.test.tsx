import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { SubscriptionPaymentPanel } from './SubscriptionPaymentPanel'
import { GatewayRailsDeck } from '@/pages/super-admin/payments/components/GatewayRailsDeck'
import { useInstitutionPaymentStore, DEFAULT_GATEWAYS_CONFIG } from '@/store/institutionPaymentStore'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { AuthContext } from '@/contexts/AuthContext'
import { institutionPaymentsApi } from '@/lib/api'

const mockAuthAdmin = {
  user: {
    id: 'user-admin',
    name: 'School Principal',
    email: 'principal@demo.edu.bd',
    role: 'school_admin',
    schoolId: 'inst-demo',
    institutionId: 'inst-demo',
    subdomain: 'demo',
  },
  token: 'mock-token',
  login: async () => {},
  logout: () => {},
  register: async () => {},
  isLoading: false,
  error: null,
  isAuthenticated: true,
  checkAuth: async () => {},
} as never

describe('SubscriptionPaymentPanel UI & Payment Method Cards', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem('edutech_inst_slug', 'demo')

    useSuperAdminStore.setState({
      institutions: [
        {
          id: 'inst-demo',
          name: 'Demo Model School',
          nameBn: 'ডেমো মডেল স্কুল',
          email: 'info@demo.edu.bd',
          phone: '01711112233',
          address: 'Dhaka',
          addressBn: 'ঢাকা',
          eiin: '654321',
          website: '',
          subdomain: 'demo',
          slug: 'demo',
          status: 'active',
          package: {
            id: 'pkg-standard',
            name: 'Standard',
            nameBn: 'স্ট্যান্ডার্ড',
            maxStudents: 400,
            maxTeachers: 50,
            maxClasses: 999,
            pricePerStudent: 8,
            price: 2200,
            duration: 30,
            isActive: true,
          },
          expiresAt: '2026-12-30T00:00:00.000Z',
          createdAt: '2025-01-01',
          lastLogin: '2026-12-01',
          logo: '',
          banner: '',
          brandColor: '#6366f1',
          brandName: 'Demo',
          motto: '',
          mottoBn: '',
          startTime: '08:00',
          endTime: '14:00',
          optionalSubjects: [],
          sessions: ['2026'],
          accessModes: { pathBased: true, subdomainBased: false, customDomain: '' },
          language: 'en',
          theme: 'light',
        },
      ],
      packages: [
        {
          id: 'pkg-standard',
          name: 'Standard',
          nameBn: 'স্ট্যান্ডার্ড',
          hostingType: 'cloud',
          maxStudents: 400,
          maxTeachers: 50,
          maxClasses: 999,
          pricePerStudent: 8,
          price: 2200,
          duration: 30,
          isPopular: true,
          isActive: true,
        },
        {
          id: 'pkg-premium',
          name: 'Premium',
          nameBn: 'প্রিমিয়াম',
          hostingType: 'cloud',
          maxStudents: 800,
          maxTeachers: 100,
          maxClasses: 999,
          pricePerStudent: 6,
          price: 3500,
          duration: 30,
          isActive: true,
        },
        {
          id: 'pkg-lifetime',
          name: 'System Lifetime License',
          nameBn: 'সিস্টেম লাইফটাইম লাইসেন্স',
          hostingType: 'system_only',
          maxStudents: 9999,
          maxTeachers: 9999,
          maxClasses: 999,
          pricePerStudent: 0,
          price: 15000,
          duration: 0,
          isActive: true,
        },
      ],
    })

    useInstitutionPaymentStore.setState({
      gatewaysConfig: JSON.parse(JSON.stringify(DEFAULT_GATEWAYS_CONFIG)),
      payments: [],
      isLoading: false,
      serverSynced: true,
      error: null,
    })

    vi.spyOn(institutionPaymentsApi, 'getConfig').mockResolvedValue({
      config: DEFAULT_GATEWAYS_CONFIG.bkash,
      gateways: DEFAULT_GATEWAYS_CONFIG,
    })
    vi.spyOn(institutionPaymentsApi, 'getAll').mockResolvedValue({ payments: [] })
  })

  it('renders payment method cards without any top color lines', async () => {
    const { container } = render(
      <AuthContext.Provider value={mockAuthAdmin}>
        <SubscriptionPaymentPanel isBn={false} onBack={() => {}} />
      </AuthContext.Provider>
    )

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    // No 2px top accent bar inside payment gateway cards or details card
    expect(container.querySelector('.h-\\[2px\\]')).toBeNull()
    const gatewayBtn = screen.getByRole('button', { name: /bKash/i })
    expect(gatewayBtn.querySelector('.top-0')).toBeNull()
  })

  it('renders GatewayRailsDeck cards without top color lines', () => {
    const { container } = render(
      <GatewayRailsDeck
        isBn={false}
        gatewaysConfig={DEFAULT_GATEWAYS_CONFIG}
        byGateway={{
          bkash: { count: 1, amount: 2200 },
          nagad: { count: 0, amount: 0 },
          rocket: { count: 0, amount: 0 },
          upay: { count: 0, amount: 0 },
          bank: { count: 0, amount: 0 },
        }}
        copiedId={null}
        gatewayFilter="all"
        onCopy={() => {}}
        onConfigureGateway={() => {}}
        onSelectGatewayFilter={() => {}}
      />
    )

    expect(container.querySelector('.h-\\[2px\\]')).toBeNull()
  })

  it('keeps Current Rate showing the active subscription rate when another package is selected and handles lifetime plans', async () => {
    render(
      <AuthContext.Provider value={mockAuthAdmin}>
        <SubscriptionPaymentPanel isBn={false} onBack={() => {}} embedded />
      </AuthContext.Provider>
    )

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    // Select Premium (৳3,500)
    fireEvent.click(screen.getByText('Premium'))
    // Current Rate remains ৳2,200 while Total Payable updates to ৳3,500 BDT
    expect(screen.getAllByText(/৳3,500 BDT/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/2,200/).length).toBeGreaterThanOrEqual(1)

    // Select System Lifetime License (৳15,000, one-time)
    fireEvent.click(screen.getByText('System Lifetime License'))
    expect(screen.getByText('One-Time Lifetime License')).toBeTruthy()
    expect(screen.getAllByText(/৳15,000 BDT/).length).toBeGreaterThanOrEqual(1)
  })
})
