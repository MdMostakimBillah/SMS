import { useState, useEffect, useCallback } from 'react'
import { SettingsPanel } from '../components/SettingsPanel'
import { Monitor, Smartphone, Tablet, Trash2, AlertTriangle, RefreshCw } from 'lucide-react'
import { authApi } from '@/lib/api'
import { isLocalComputerMode } from '@/lib/storageMode'

interface Props {
  isBn: boolean
  onBack: () => void
}

interface SessionItem {
  id: string
  device: string
  browser: string
  createdAt: string
  expiresAt: string
  current: boolean
}

function parseCurrentClient(): { device: string; browser: string; IconType: 'mobile' | 'tablet' | 'desktop' } {
  if (typeof navigator === 'undefined') {
    return { device: 'Browser Session', browser: 'Web Client', IconType: 'desktop' }
  }
  const ua = navigator.userAgent || ''
  const isTablet = /iPad|Tablet/i.test(ua)
  const isMobile = /iPhone|Android.*Mobile|Mobile/i.test(ua)
  const device = isTablet
    ? 'Tablet'
    : isMobile
      ? 'Mobile Phone'
      : ua.includes('Mac')
        ? 'Mac Computer'
        : ua.includes('Linux')
          ? 'Linux Computer'
          : 'Windows PC'
  const browser = ua.includes('Firefox')
    ? 'Firefox'
    : ua.includes('Edg')
      ? 'Edge'
      : ua.includes('Chrome')
        ? 'Chrome'
        : ua.includes('Safari')
          ? 'Safari'
          : 'Web Browser'
  return { device, browser, IconType: isTablet ? 'tablet' : isMobile ? 'mobile' : 'desktop' }
}

function getDeviceIcon(device: string) {
  if (device.includes('Phone') || device.includes('iPhone') || device.includes('Android')) return Smartphone
  if (device.includes('Tablet') || device.includes('iPad')) return Tablet
  return Monitor
}

function formatDateTime(iso: string, isBn: boolean): string {
  try {
    return new Date(iso).toLocaleString(isBn ? 'bn-BD' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

export function ActiveSessionsPanel({ isBn, onBack }: Props) {
  const [sessions, setSessions] = useState<SessionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showRevokeAll, setShowRevokeAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const currentClient = parseCurrentClient()

  const loadSessions = useCallback(async () => {
    setLoading(true)
    setError(null)
    if (isLocalComputerMode()) {
      setSessions([
        {
          id: 'local-current',
          device: currentClient.device,
          browser: currentClient.browser,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          current: true,
        },
      ])
      setLoading(false)
      return
    }
    try {
      const res = await authApi.getSessions()
      const mapped = (res.sessions || []).map((s) => ({
        id: s.id,
        device: s.current ? currentClient.device : isBn ? 'অন্য ডিভাইস' : 'Remote Device',
        browser: s.current ? currentClient.browser : isBn ? 'ওয়েব সেশন' : 'Web Session',
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        current: s.current,
      }))
      setSessions(mapped)
    } catch {
      setSessions([
        {
          id: 'browser-current',
          device: currentClient.device,
          browser: currentClient.browser,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          current: true,
        },
      ])
      setError(isBn ? 'সার্ভার সেশন লোড করা যায়নি' : 'Could not fetch remote sessions')
    } finally {
      setLoading(false)
    }
  }, [currentClient.browser, currentClient.device, isBn])

  useEffect(() => {
    void loadSessions()
  }, [loadSessions])

  const handleRevoke = async (id: string) => {
    setBusy(true)
    try {
      await authApi.revokeSession(id)
      setSessions((prev) => prev.filter((s) => s.id !== id))
    } catch {
      setError(isBn ? 'সেশন বাতিল করা যায়নি' : 'Failed to revoke session')
    } finally {
      setBusy(false)
    }
  }

  const handleRevokeAll = async () => {
    setBusy(true)
    try {
      await authApi.revokeOtherSessions()
      setSessions((prev) => prev.filter((s) => s.current))
      setShowRevokeAll(false)
    } catch {
      setError(isBn ? 'অন্যান্য সেশন বাতিল করা যায়নি' : 'Failed to revoke other sessions')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsPanel title="Active Sessions" titleBn="সক্রিয় সেশন" isBn={isBn} onBack={onBack}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[0.8125rem] text-[var(--text-muted)]">
            {isBn
              ? 'আপনার অ্যাকাউন্টে লগইন করা সকল সক্রিয় সেশন দেখুন।'
              : 'View active server sessions logged into your account.'}
          </p>
          <button
            type="button"
            onClick={() => void loadSessions()}
            disabled={loading}
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--brand)] bg-[var(--bg-secondary)] border border-[var(--border)] cursor-pointer transition-colors"
            title={isBn ? 'রিফ্রেশ' : 'Refresh'}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {error && (
          <div className="text-[0.75rem] text-[var(--amber)] bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
            {error}
          </div>
        )}

        <div className="space-y-3">
          {sessions.map((session) => {
            const DeviceIcon = getDeviceIcon(session.device)
            return (
              <div
                key={session.id}
                className={`p-4 rounded-xl border transition-all ${
                  session.current
                    ? 'border-[var(--brand)]/30 bg-[var(--brand-light)]/30'
                    : 'border-[var(--border)] bg-[var(--bg-secondary)]'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        session.current ? 'bg-[var(--brand)]/10' : 'bg-[var(--bg-primary)]'
                      }`}
                    >
                      <DeviceIcon size={20} className={session.current ? 'text-[var(--brand)]' : 'text-[var(--text-muted)]'} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                          {session.device}
                        </span>
                        {session.current && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[var(--brand)]/10 text-[0.5625rem] font-semibold text-[var(--brand)]">
                            {isBn ? 'বর্তমান' : 'CURRENT'}
                          </span>
                        )}
                      </div>
                      <div className="text-[0.6875rem] text-[var(--text-muted)] mt-0.5">
                        {session.browser} • {isBn ? 'শুরু' : 'Signed in'}: {formatDateTime(session.createdAt, isBn)}
                      </div>
                      <div className="text-[0.625rem] text-[var(--text-muted)] mt-0.5">
                        {isBn ? 'মেয়াদ শেষ' : 'Expires'}: {formatDateTime(session.expiresAt, isBn)}
                      </div>
                    </div>
                  </div>
                  {!session.current && (
                    <button
                      onClick={() => void handleRevoke(session.id)}
                      disabled={busy}
                      className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--red)] hover:bg-[var(--red)]/10 cursor-pointer bg-transparent border-none transition-colors disabled:opacity-50"
                      title={isBn ? 'সেশন বাতিল করুন' : 'Revoke session'}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {sessions.length > 1 && (
          <button
            onClick={() => setShowRevokeAll(true)}
            disabled={busy}
            className="w-full h-10 rounded-xl bg-[var(--red)]/10 text-[var(--red)] text-[0.8125rem] font-semibold border border-[var(--red)]/20 cursor-pointer hover:bg-[var(--red)]/20 transition-colors disabled:opacity-50"
          >
            {isBn ? 'অন্য সব সেশন বাতিল করুন' : 'Revoke All Other Sessions'}
          </button>
        )}
      </div>

      {showRevokeAll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-[var(--bg-primary)] rounded-2xl border border-[var(--border)] p-6 w-full max-w-sm mx-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-[var(--red)]/10 flex items-center justify-center">
                <AlertTriangle size={20} className="text-[var(--red)]" />
              </div>
              <h3 className="text-[0.9375rem] font-bold text-[var(--text-primary)]">
                {isBn ? 'সব সেশন বাতিল করবেন?' : 'Revoke all sessions?'}
              </h3>
            </div>
            <p className="text-[0.8125rem] text-[var(--text-muted)] mb-6">
              {isBn
                ? 'এটি অন্য সকল ডিভাইসে লগইন বাতিল করবে।'
                : 'This will log you out from all other devices.'}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowRevokeAll(false)}
                className="flex-1 h-10 rounded-xl bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-semibold border border-[var(--border)] cursor-pointer hover:bg-[var(--bg-tertiary)] transition-colors"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                onClick={() => void handleRevokeAll()}
                disabled={busy}
                className="flex-1 h-10 rounded-xl bg-[var(--red)] text-white text-[0.8125rem] font-semibold border-none cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {isBn ? 'বাতিল করুন' : 'Revoke All'}
              </button>
            </div>
          </div>
        </div>
      )}
    </SettingsPanel>
  )
}
