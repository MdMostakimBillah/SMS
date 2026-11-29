import { useEffect, useState } from 'react'
import { useNavigate, useLocation, Navigate } from 'react-router-dom'
import {
  Crown, Building2, Users, Mail, Lock,
  CheckCircle, Plus, Database, CreditCard, MessageSquare, FileText, Globe,
  Bell, KeyRound, Copy, Check, Settings,
} from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { useAuth } from '@/contexts/AuthContext'
import { useCardReveal } from '@/hooks/useCardReveal'
import { SUPER_ADMIN_ROUTES, SUPER_ADMIN_PATH_MAP, SUPER_ADMIN_REVERSE_MAP } from '@/lib/superAdminRoutes'
import { Placeholder } from '@/components/shared/Placeholder'
import { getLoginSecret } from '@/lib/loginPath'
import { storageRequestsApi } from '@/lib/api'
import SchoolsPage from './SchoolsPage'
import CreateSchool from './CreateSchool'
import SMSPage from './SMSPage'
import PackagesPage from './PackagesPage'
import PaymentsPage from './PaymentsPage'
import RequestsPage from './RequestsPage'
import SuperAdminAccountsPage from './accounts'

const iconMap: Record<string, React.ReactNode> = {
  lock: <Lock size={20} />,
  'key-round': <KeyRound size={20} />,
  'building-2': <Building2 size={20} />,
  users: <Users size={20} />,
  'credit-card': <CreditCard size={20} />,
  'message-square': <MessageSquare size={20} />,
  database: <Database size={20} />,
  crown: <Plus size={20} />,
  bell: <Bell size={20} />,
  globe: <Globe size={20} />,
  'file-text': <FileText size={20} />,
}

const iconMapLg: Record<string, React.ReactNode> = {
  lock: <Lock size={28} />,
  'key-round': <KeyRound size={28} />,
  'building-2': <Building2 size={28} />,
  users: <Users size={28} />,
  'credit-card': <CreditCard size={28} />,
  'message-square': <MessageSquare size={28} />,
  database: <Database size={28} />,
  crown: <Plus size={28} />,
  bell: <Bell size={28} />,
  globe: <Globe size={28} />,
  'file-text': <FileText size={28} />,
}

export default function SuperAdminPage() {
  const isBn = useBn()
  const navigate = useNavigate()
  const location = useLocation()
  const containerRef = useCardReveal([location.pathname])
  const { user } = useAuth()
  const [pendingStorageRequests, setPendingStorageRequests] = useState(0)

  const currentPage = SUPER_ADMIN_PATH_MAP[location.pathname] || 'home'

  useEffect(() => {
    if (user?.role !== 'super_admin' || currentPage !== 'home') return
    if (typeof storageRequestsApi?.listAll !== 'function') return
    storageRequestsApi
      .listAll('all')
      .then((res) => {
        setPendingStorageRequests((res.pendingCount || 0) + (res.awaitingTransferCount || 0))
      })
      .catch(() => {})
  }, [user?.role, currentPage])

  if (user && user.role !== 'super_admin') {
    const slug = sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug') || user.subdomain
    const role = (user.role === 'school_admin' || user.role === 'super_admin') ? 'admin' : user.role
    if (slug) return <Navigate to={`/i/${slug}/${role}/dashboard`} replace />
    return <Navigate to="/register" replace />
  }

  if (currentPage === 'notices') {
    return <Navigate to="/super-admin/admin/notifications" replace />
  }

  const goTo = (id: string) => {
    if (id === 'notices') {
      navigate('/super-admin/admin/notifications')
      return
    }
    navigate(SUPER_ADMIN_REVERSE_MAP[id])
  }

  return (
    <div ref={containerRef} className="space-y-5">
      {currentPage !== 'home' && (
        <button onClick={() => goTo('home')}
          className="anim-card flex items-center gap-2 text-[0.8125rem] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer bg-transparent border-none transition-colors">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
          {isBn ? 'ফিরে যান' : 'Back'}
        </button>
      )}

      {currentPage === 'home' && (
        <>
          <div className="anim-card relative overflow-hidden rounded-3xl p-6" style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #4338ca 100%)' }}>
            <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle at 20% 50%, #fff 1px, transparent 1px)', backgroundSize: '24px 24px' }} />
            <div className="relative flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center bg-white/10 backdrop-blur-sm">
                <Crown size={26} className="text-white" />
              </div>
              <div className="flex-1">
                <h1 className="text-[1.25rem] font-bold text-white">{isBn ? 'সুপার অ্যাডমিন' : 'Super Admin'}</h1>
                <p className="text-[0.8125rem] text-white/60 mt-0.5">{user?.email || 'admin'}</p>
              </div>
            </div>
          </div>

          <div className="anim-card grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-[0.625rem]">
            {SUPER_ADMIN_ROUTES.map((a) => (
              <button key={a.id} onClick={() => goTo(a.id)}
                className="group relative glass rounded-[0.75rem] p-4 cursor-pointer text-left transition-all duration-200"
                onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 8px 32px rgba(0,0,0,0.12)' }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = 'none' }}>
                {!a.functional && (
                  <span className="absolute top-3 right-3 px-1.5 py-0.5 rounded text-[0.5rem] font-semibold bg-[var(--bg-secondary)] text-[var(--text-muted)] uppercase">
                    {isBn ? 'শীঘ্রই' : 'Soon'}
                  </span>
                )}
                {a.id === 'requests' && pendingStorageRequests > 0 && (
                  <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full text-[0.625rem] font-semibold bg-amber-500 text-white tabular-nums">
                    {pendingStorageRequests}
                  </span>
                )}
                <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3 group-hover:scale-110 transition-transform"
                  style={{ background: `${a.color}12`, color: a.color }}>
                  {iconMap[a.icon]}
                </div>
                <div className="text-[0.8125rem] font-semibold text-[var(--text-primary)] mb-0.5 leading-tight">{isBn ? a.labelBn : a.label}</div>
                <div className="text-[0.6875rem] text-[var(--text-muted)] leading-snug">{isBn ? a.descBn : a.desc}</div>
              </button>
            ))}
          </div>
        </>
      )}

      {currentPage === 'account' && <AccountSettings isBn={isBn} />}

      {currentPage === 'accounts' && <SuperAdminAccountsPage isBn={isBn} />}

      {currentPage === 'schools' && <SchoolsPage isBn={isBn} />}

      {currentPage === 'requests' && <RequestsPage isBn={isBn} />}

      {currentPage === 'add-school' && <CreateSchool />}

      {currentPage === 'sms' && <SMSPage isBn={isBn} />}

      {currentPage === 'subscriptions' && <PackagesPage isBn={isBn} />}

      {currentPage === 'payments' && <PaymentsPage isBn={isBn} />}

      {currentPage !== 'home' && currentPage !== 'account' && currentPage !== 'accounts' && currentPage !== 'schools' && currentPage !== 'requests' && currentPage !== 'add-school' && currentPage !== 'sms' && currentPage !== 'subscriptions' && currentPage !== 'payments' && (() => {
        const route = SUPER_ADMIN_ROUTES.find((r) => r.id === currentPage)
        if (!route) return null
        return <Placeholder title={isBn ? route.labelBn : route.label} icon={iconMapLg[route.icon]} color={route.color} isBn={isBn} />
      })()}
    </div>
  )
}

function AccountSettings({ isBn }: { isBn: boolean }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [copied, setCopied] = useState(false)
  const secret = getLoginSecret()
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://edutech.pro.bd'
  const fullSecretUrl = secret ? `${origin}/${secret}` : `${origin}/super-admin/login`

  const handleCopy = () => {
    navigator.clipboard?.writeText(fullSecretUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="max-w-xl mx-auto space-y-4">
      {/* Secret Login URL Card */}
      <div className="anim-card glass rounded-[0.75rem] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--glass-border)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: '#ec489915', color: '#ec4899' }}>
              <KeyRound size={17} />
            </div>
            <div>
              <h2 className="text-[0.875rem] font-semibold text-[var(--text-primary)]">
                {isBn ? 'গোপন লগইন লিংক' : 'Secret Super Admin Login URL'}
              </h2>
              <p className="text-[0.6875rem] text-[var(--text-muted)]">
                {isBn ? 'এই ইউআরএলটি গোপন রাখুন' : 'Keep this URL secure'}
              </p>
            </div>
          </div>
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[0.75rem] font-medium transition-all cursor-pointer bg-[var(--brand)] text-white hover:opacity-90 active:scale-95 border-none"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? (isBn ? 'কপি করা হয়েছে' : 'Copied!') : (isBn ? 'কপি লিংক' : 'Copy URL')}</span>
          </button>
        </div>
        <div className="p-5 space-y-3">
          <div className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] font-mono text-[0.8125rem] text-[var(--text-primary)] break-all select-all">
            {fullSecretUrl}
          </div>
          <p className="text-[0.6875rem] text-[var(--text-muted)]">
            {isBn
              ? 'এই গোপন পথে ঢুকলে সরাসরি সুপার অ্যাডমিন লগইন পেজ প্রদর্শিত হবে।'
              : 'Connecting to this secret path directly displays the Super Admin login page.'}
          </p>
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => navigate('/super-admin/admin/settings?panel=email-password&tab=login-path')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[0.75rem] font-medium border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] hover:border-[var(--brand)] transition-colors cursor-pointer"
            >
              <KeyRound size={13} />
              <span>{isBn ? 'লগইন পাথ পরিবর্তন করুন' : 'Change Login Path'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="anim-card glass rounded-[0.75rem] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--glass-border)] flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: '#6366f115', color: '#6366f1' }}>
            <Mail size={17} />
          </div>
          <div>
            <h2 className="text-[0.875rem] font-semibold text-[var(--text-primary)]">{isBn ? 'সুপার অ্যাডমিন ইমেইল' : 'Super Admin Email'}</h2>
            <p className="text-[0.6875rem] text-[var(--text-muted)]">{isBn ? 'ডাটাবেজ থেকে পড়া হচ্ছে' : 'Read from database'}</p>
          </div>
        </div>
        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3 p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)]">
            <div className="w-10 h-10 rounded-xl bg-[var(--brand-light)] flex items-center justify-center">
              <Mail size={16} className="text-[var(--brand)]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[0.6875rem] text-[var(--text-muted)] mb-0.5">{isBn ? 'ইমেইল' : 'Email'}</div>
              <div className="text-[0.9375rem] font-semibold text-[var(--text-primary)] truncate">{user?.email || 'admin'}</div>
            </div>
            <CheckCircle size={18} className="text-[var(--green)] shrink-0" />
          </div>

          <div className="p-4 rounded-xl bg-blue-500/5 border border-blue-500/15">
            <div className="flex items-start gap-3">
              <FileText size={16} className="text-blue-500 shrink-0 mt-0.5" />
              <div className="text-[0.75rem] text-[var(--text-secondary)]">
                {isBn ? (
                  <>ইমেইল ও পাসওয়ার্ড পরিবর্তন করতে <code className="px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[0.6875rem] font-mono">Settings → Email &amp; Password</code> এ যান। পাসওয়ার্ড ডেটাবেসে Argon2id হ্যাশ হিসেবে সংরক্ষিত থাকে।</>
                ) : (
                  <>Change email or password from <code className="px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[0.6875rem] font-mono">Settings → Email &amp; Password</code>. The password is stored in the database as an Argon2id hash.</>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/super-admin/admin/settings?panel=email-password')}
            className="w-full py-2.5 px-4 rounded-xl text-[0.75rem] font-semibold text-white bg-[var(--brand)] hover:opacity-90 flex items-center justify-center gap-2 border-none cursor-pointer transition-all shadow-sm"
          >
            <Settings size={14} />
            <span>{isBn ? 'ইমেইল পরিবর্তন করতে সেটিংসে যান' : 'Go to Email Settings'}</span>
          </button>
        </div>
      </div>

      <div className="anim-card glass rounded-[0.75rem] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--glass-border)] flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: '#8b5cf615', color: '#8b5cf6' }}>
            <Lock size={17} />
          </div>
          <div>
            <h2 className="text-[0.875rem] font-semibold text-[var(--text-primary)]">{isBn ? 'সুপার অ্যাডমিন পাসওয়ার্ড' : 'Super Admin Password'}</h2>
            <p className="text-[0.6875rem] text-[var(--text-muted)]">{isBn ? '.env ফাইল থেকে পড়া হচ্ছে' : 'Read from .env file'}</p>
          </div>
        </div>
        <div className="p-5 space-y-4">
          <div className="p-4 rounded-xl bg-blue-500/5 border border-blue-500/15">
            <div className="flex items-start gap-3">
              <FileText size={16} className="text-blue-500 shrink-0 mt-0.5" />
              <div className="text-[0.75rem] text-[var(--text-secondary)]">
                {isBn ? (
                  <>পাসওয়ার্ড পরিবর্তন করতে <code className="px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[0.6875rem] font-mono">সেটিংস</code> পৃষ্ঠায় যান।</>
                ) : (
                  <>To change password, go to the <code className="px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[0.6875rem] font-mono">Settings</code> page.</>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/super-admin/admin/settings?panel=email-password')}
            className="w-full py-2.5 px-4 rounded-xl text-[0.75rem] font-semibold text-white bg-[#8b5cf6] hover:opacity-90 flex items-center justify-center gap-2 border-none cursor-pointer transition-all shadow-sm"
          >
            <Settings size={14} />
            <span>{isBn ? 'পাসওয়ার্ড পরিবর্তন করতে সেটিংসে যান' : 'Go to Password Settings'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
