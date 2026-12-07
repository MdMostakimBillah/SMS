import { useState, useEffect, useCallback } from 'react'
import { Globe, CheckCircle2, AlertCircle, RefreshCw, Database, Server, Wifi } from 'lucide-react'
import { backupApi, resolveApiBase, type BackupStatusResponse } from '@/lib/api'

interface Props {
  isBn: boolean
}

interface HealthCheckResult {
  status: string
  database?: string
  latencyMs?: number
  timestamp?: string
}

export default function StatusPage({ isBn }: Props) {
  const [health, setHealth] = useState<HealthCheckResult | null>(null)
  const [backupStatus, setBackupStatus] = useState<BackupStatusResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const checkHealth = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const base = resolveApiBase()
      const url = base ? `${base}/health?check=db` : '/health?check=db'
      const [hRes, bRes] = await Promise.all([
        fetch(url, { credentials: 'include' }).then((r) => r.json() as Promise<HealthCheckResult>),
        backupApi.getStatus().catch(() => null),
      ])
      setHealth(hRes)
      setBackupStatus(bRes)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Health check failed')
      setHealth({ status: 'unreachable', database: 'disconnected' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void checkHealth()
  }, [checkHealth])

  const isHealthy = health?.status === 'ok' && health?.database === 'connected'

  const items = [
    {
      title: isBn ? 'API সার্ভার' : 'API Server',
      status: health?.status === 'ok' ? (isBn ? 'সচল' : 'Operational') : (isBn ? 'বিচ্ছিন্ন' : 'Degraded'),
      ok: health?.status === 'ok',
      detail: resolveApiBase() || (typeof window !== 'undefined' ? window.location.origin : ''),
      icon: Server,
    },
    {
      title: isBn ? 'PostgreSQL ডাটাবেজ' : 'PostgreSQL Database',
      status: health?.database === 'connected' ? (isBn ? 'সংযুক্ত' : 'Connected') : (isBn ? 'বিচ্ছিন্ন' : 'Disconnected'),
      ok: health?.database === 'connected',
      detail: health?.latencyMs !== undefined ? `${health.latencyMs} ms` : '—',
      icon: Database,
    },
    {
      title: isBn ? 'নেটওয়ার্ক ও টেলিগ্রাম' : 'Network & Telegram',
      status: typeof navigator !== 'undefined' && navigator.onLine ? (isBn ? 'অনলাইন' : 'Online') : (isBn ? 'অফলাইন' : 'Offline'),
      ok: typeof navigator !== 'undefined' ? navigator.onLine : true,
      detail: backupStatus?.telegramConfigured
        ? isBn ? 'টেলিগ্রাম বট প্রস্তুত' : 'Telegram backup bot configured'
        : isBn ? 'টেলিগ্রাম বট সেট করা নেই' : 'Telegram bot not configured',
      icon: Wifi,
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-[#10b981]/10 text-[#10b981]">
            <Globe size={20} />
          </div>
          <div>
            <h1 className="text-[1.125rem] font-bold text-[var(--text-primary)]">
              {isBn ? 'সিস্টেম স্ট্যাটাস' : 'System Status'}
            </h1>
            <p className="text-[0.75rem] text-[var(--text-muted)]">
              {isBn ? 'লাইভ সার্ভার ও ডাটাবেজ স্বাস্থ্য পরীক্ষা' : 'Live API and PostgreSQL health diagnostics'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void checkHealth()}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[0.75rem] font-medium text-[var(--text-primary)] cursor-pointer hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          {isBn ? 'আবার পরীক্ষা করুন' : 'Re-check'}
        </button>
      </div>

      <div
        className={`flex items-center gap-3 p-4 rounded-2xl border ${
          isHealthy
            ? 'bg-green-500/10 border-green-500/20 text-[var(--green)]'
            : 'bg-amber-500/10 border-amber-500/20 text-[var(--amber)]'
        }`}
      >
        {isHealthy ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
        <div>
          <div className="text-[0.875rem] font-semibold">
            {loading
              ? isBn ? 'স্বাস্থ্য পরীক্ষা চলছে...' : 'Running health diagnostics...'
              : isHealthy
                ? isBn ? 'সকল মূল সিস্টেম সচল আছে' : 'All core services operational'
                : error || (isBn ? 'কিছু সেবা প্রাপ্য নয়' : 'One or more services degraded')}
          </div>
          {health?.timestamp && (
            <div className="text-[0.6875rem] opacity-80">
              {isBn ? 'শেষ পরীক্ষা' : 'Last checked'}: {new Date(health.timestamp).toLocaleString()}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <div key={item.title} className="glass rounded-xl p-4 border border-[var(--border)] space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                  <Icon size={16} className="text-[var(--brand)]" />
                  <span>{item.title}</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[0.625rem] font-semibold ${
                    item.ok ? 'bg-green-500/10 text-[var(--green)]' : 'bg-red-500/10 text-[var(--red)]'
                  }`}
                >
                  {item.status}
                </span>
              </div>
              <div className="text-[0.75rem] text-[var(--text-muted)] font-mono truncate">{item.detail}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
