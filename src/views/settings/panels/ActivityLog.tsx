import { useState, useEffect, useCallback } from 'react'
import { SettingsPanel } from '../components/SettingsPanel'
import { Activity, LogIn, LogOut, Settings, Shield, User, Download, RefreshCw } from 'lucide-react'
import { authApi } from '@/lib/api'
import { isLocalComputerMode } from '@/lib/storageMode'

interface Props {
  isBn: boolean
  onBack: () => void
}

interface ActivityLogItem {
  id: string
  action: string
  actionBn: string
  details: string
  detailsBn: string
  timestamp: string
  outcome: string
  type: 'login' | 'logout' | 'settings' | 'security' | 'user' | 'export'
}

const typeIcons: Record<string, typeof LogIn> = {
  login: LogIn,
  logout: LogOut,
  settings: Settings,
  security: Shield,
  user: User,
  export: Download,
}

const typeColors: Record<string, string> = {
  login: 'var(--green)',
  logout: 'var(--text-muted)',
  settings: 'var(--brand)',
  security: 'var(--amber)',
  user: 'var(--brand)',
  export: 'var(--text-muted)',
}

const ACTION_LABELS: Record<string, { en: string; bn: string; type: ActivityLogItem['type'] }> = {
  'auth.login.success': { en: 'Signed in', bn: 'লগইন সম্পন্ন', type: 'login' },
  'auth.session.started': { en: 'Session started', bn: 'সেশন শুরু', type: 'login' },
  'auth.logout': { en: 'Signed out', bn: 'লগআউট', type: 'logout' },
  'auth.session.ended': { en: 'Session ended', bn: 'সেশন সমাপ্ত', type: 'logout' },
  'auth.session.revoke': { en: 'Revoked remote session', bn: 'রিমোট সেশন বাতিল', type: 'security' },
  'auth.session.revoke_others': { en: 'Revoked all other sessions', bn: 'অন্যান্য সেশন বাতিল', type: 'security' },
  'auth.password.reset': { en: 'Password reset', bn: 'পাসওয়ার্ড রিসেট', type: 'security' },
  'auth.super_admin.verify': { en: 'Security PIN verified', bn: 'সিকিউরিটি পিন যাচাই', type: 'security' },
  'auth.super_admin.login_path_update': { en: 'Updated secret login URL', bn: 'গোপন লগইন লিংক আপডেট', type: 'security' },
}

function describeEvent(raw: {
  id: string
  action: string
  actorRole: string | null
  resourceId: string | null
  outcome: string
  timestamp: string
}): ActivityLogItem {
  const mapped = ACTION_LABELS[raw.action]
  const type: ActivityLogItem['type'] = mapped
    ? mapped.type
    : raw.action.includes('login')
      ? 'login'
      : raw.action.includes('logout')
        ? 'logout'
        : raw.action.includes('export') || raw.action.includes('backup')
          ? 'export'
          : raw.action.includes('auth') || raw.action.includes('permission')
            ? 'security'
            : raw.action.includes('teacher') || raw.action.includes('student')
              ? 'user'
              : 'settings'

  const prettyEn = mapped ? mapped.en : raw.action.replace(/[._]/g, ' ')
  const prettyBn = mapped ? mapped.bn : prettyEn
  const roleTag = raw.actorRole ? `Role: ${raw.actorRole}` : 'System'
  const resTag = raw.resourceId ? ` • ID: ${raw.resourceId.slice(0, 12)}` : ''

  return {
    id: raw.id,
    action: prettyEn,
    actionBn: prettyBn,
    details: `${roleTag}${resTag} • ${raw.outcome}`,
    detailsBn: `${roleTag}${resTag} • ${raw.outcome}`,
    timestamp: new Date(raw.timestamp).toLocaleString(),
    outcome: raw.outcome,
    type,
  }
}

export function ActivityLogPanel({ isBn, onBack }: Props) {
  const [logs, setLogs] = useState<ActivityLogItem[]>([])
  const [loading, setLoading] = useState(true)

  const loadLogs = useCallback(async () => {
    setLoading(true)
    if (isLocalComputerMode()) {
      setLogs([])
      setLoading(false)
      return
    }
    try {
      const res = await authApi.getActivityLog()
      setLogs((res.logs || []).map(describeEvent))
    } catch {
      setLogs([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadLogs()
  }, [loadLogs])

  return (
    <SettingsPanel title="Activity Log" titleBn="কার্যক্রম লগ" isBn={isBn} onBack={onBack}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[0.8125rem] text-[var(--text-muted)]">
            {isBn
              ? 'আপনার অ্যাকাউন্ট ও প্রতিষ্ঠানের সাম্প্রতিক নিরাপত্তা কার্যক্রম।'
              : 'Recent authentication and audit activity on your account.'}
          </p>
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={loading}
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--brand)] bg-[var(--bg-secondary)] border border-[var(--border)] cursor-pointer transition-colors"
            title={isBn ? 'রিফ্রেশ' : 'Refresh'}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {loading ? (
          <div className="text-[0.8125rem] text-[var(--text-muted)] py-6 text-center">
            {isBn ? 'লোড হচ্ছে...' : 'Loading activity...'}
          </div>
        ) : logs.length === 0 ? (
          <div className="p-6 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-center text-[0.8125rem] text-[var(--text-muted)]">
            {isLocalComputerMode()
              ? isBn
                ? 'লোকাল কম্পিউটার মোডে সার্ভার কার্যক্রম লগ সংরক্ষিত হয় না।'
                : 'Server activity logs are not recorded in Local Computer offline mode.'
              : isBn
                ? 'কোনো সাম্প্রতিক কার্যক্রম পাওয়া যায়নি।'
                : 'No recent server activity recorded yet.'}
          </div>
        ) : (
          <div className="relative">
            <div className="absolute left-5 top-0 bottom-0 w-px bg-[var(--border)]" />

            <div className="space-y-4">
              {logs.map((log) => {
                const Icon = typeIcons[log.type] || Activity
                const color = typeColors[log.type] || 'var(--text-muted)'
                return (
                  <div key={log.id} className="flex items-start gap-3 relative">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 z-10"
                      style={{ background: `${color}15`, color }}
                    >
                      <Icon size={16} />
                    </div>
                    <div className="flex-1 min-w-0 pb-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[0.8125rem] font-medium text-[var(--text-primary)]">
                          {isBn ? log.actionBn : log.action}
                        </div>
                        <div className="text-[0.625rem] text-[var(--text-muted)] shrink-0">
                          {log.timestamp}
                        </div>
                      </div>
                      <div className="text-[0.6875rem] text-[var(--text-muted)] mt-0.5">
                        {isBn ? log.detailsBn : log.details}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </SettingsPanel>
  )
}
