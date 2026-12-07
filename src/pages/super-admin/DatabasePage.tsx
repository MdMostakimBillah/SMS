import { useState, useEffect, useCallback } from 'react'
import { Database, Download, Send, RefreshCw, CheckCircle2, AlertCircle, Building2, Users, GraduationCap, Bell, Layers } from 'lucide-react'
import { backupApi, resolveApiBase, type BackupStatusResponse } from '@/lib/api'
import { useAppStore } from '@/store/appStore'

interface Props {
  isBn: boolean
}

export default function DatabasePage({ isBn }: Props) {
  const settings = useAppStore((s) => s.settings)
  const [status, setStatus] = useState<BackupStatusResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tgBusy, setTgBusy] = useState(false)
  const [tgResult, setTgResult] = useState<{ ok: boolean; msg: string } | null>(null)

  const loadStatus = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await backupApi.getStatus()
      setStatus(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load database status')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  const handleDownloadSnapshot = () => {
    const base = resolveApiBase()
    const exportPath = backupApi.getExportUrl()
    const url = base ? `${base}${exportPath}` : exportPath
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handleSendTelegram = async () => {
    setTgBusy(true)
    setTgResult(null)
    try {
      const tg = settings.telegramBackup
      const res = await backupApi.sendTelegramBackup({
        ...(tg?.botToken ? { botToken: tg.botToken } : {}),
        ...(tg?.chatId ? { chatId: tg.chatId } : {}),
        schoolName: 'EduTech Platform',
        schoolSlug: 'edutech',
      })
      setTgResult({
        ok: Boolean(res.success),
        msg: res.message || (isBn ? 'টেলিগ্রামে ব্যাকআপ পাঠানো হয়েছে' : 'Backup sent to Telegram'),
      })
    } catch (err) {
      setTgResult({
        ok: false,
        msg: err instanceof Error ? err.message : (isBn ? 'টেলিগ্রাম ব্যাকআপ ব্যর্থ হয়েছে' : 'Telegram backup failed'),
      })
    } finally {
      setTgBusy(false)
    }
  }

  const counts = status?.counts
  const statCards = [
    { label: isBn ? 'প্রতিষ্ঠান' : 'Schools', value: counts?.schools ?? 0, icon: Building2, color: '#14b8a6' },
    { label: isBn ? 'শিক্ষক ও স্টাফ' : 'Teachers', value: counts?.teachers ?? 0, icon: Users, color: '#6366f1' },
    { label: isBn ? 'শিক্ষার্থী' : 'Students', value: counts?.students ?? 0, icon: GraduationCap, color: '#3b82f6' },
    { label: isBn ? 'বিভাগ' : 'Departments', value: counts?.departments ?? 0, icon: Layers, color: '#8b5cf6' },
    { label: isBn ? 'নোটিশ' : 'Notices', value: counts?.notices ?? 0, icon: Bell, color: '#f97316' },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-[#22c55e]/10 text-[#22c55e]">
            <Database size={20} />
          </div>
          <div>
            <h1 className="text-[1.125rem] font-bold text-[var(--text-primary)]">
              {isBn ? 'ডাটাবেজ ও ব্যাকআপ' : 'Database & Backups'}
            </h1>
            <p className="text-[0.75rem] text-[var(--text-muted)]">
              {isBn ? 'PostgreSQL পরিসংখ্যান ও পূর্ণ স্ন্যাপশট এক্সপোর্ট' : 'PostgreSQL record totals and platform snapshot export'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[0.75rem] font-medium text-[var(--text-primary)] cursor-pointer hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          {isBn ? 'রিফ্রেশ' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-[0.8125rem] text-[var(--red)]">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {statCards.map((c) => {
          const Icon = c.icon
          return (
            <div key={c.label} className="glass rounded-xl p-4 border border-[var(--border)]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[0.75rem] text-[var(--text-muted)]">{c.label}</span>
                <Icon size={16} style={{ color: c.color }} />
              </div>
              <div className="text-[1.25rem] font-bold text-[var(--text-primary)] tabular-nums">
                {loading ? '—' : c.value.toLocaleString()}
              </div>
            </div>
          )
        })}
      </div>

      <div className="glass rounded-2xl p-5 border border-[var(--border)] space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">
              {isBn ? 'প্ল্যাটফর্ম ব্যাকআপ' : 'Platform Snapshots'}
            </h2>
            <p className="text-[0.75rem] text-[var(--text-muted)]">
              {status?.database === 'connected'
                ? isBn
                  ? 'ডাটাবেজ সংযোগ সক্রিয় আছে'
                  : 'PostgreSQL connected and ready for export'
                : isBn
                  ? 'সংযোগ যাচাই হচ্ছে...'
                  : 'Checking database connection...'}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[0.6875rem] font-semibold ${
              status?.telegramConfigured ? 'bg-green-500/10 text-[var(--green)]' : 'bg-[var(--bg-secondary)] text-[var(--text-muted)]'
            }`}
          >
            {status?.telegramConfigured
              ? isBn ? 'টেলিগ্রাম কনফিগার্ড' : 'Telegram Ready'
              : isBn ? 'টেলিগ্রাম সেট নেই' : 'Telegram Unconfigured'}
          </span>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleDownloadSnapshot}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--brand)] text-white text-[0.8125rem] font-semibold border-none cursor-pointer hover:opacity-90 transition-opacity"
          >
            <Download size={16} />
            {isBn ? 'JSON ব্যাকআপ ডাউনলোড' : 'Download JSON Export'}
          </button>
          <button
            type="button"
            onClick={() => void handleSendTelegram()}
            disabled={tgBusy}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-primary)] text-[0.8125rem] font-semibold cursor-pointer hover:bg-[var(--bg-tertiary)] transition-colors disabled:opacity-50"
          >
            <Send size={16} />
            {tgBusy
              ? isBn ? 'পাঠানো হচ্ছে...' : 'Sending...'
              : isBn ? 'টেলিগ্রামে ব্যাকআপ পাঠান' : 'Send Backup to Telegram'}
          </button>
        </div>

        {tgResult && (
          <div
            className={`flex items-center gap-2 p-3 rounded-xl text-[0.8125rem] border ${
              tgResult.ok
                ? 'bg-green-500/10 border-green-500/20 text-[var(--green)]'
                : 'bg-red-500/10 border-red-500/20 text-[var(--red)]'
            }`}
          >
            {tgResult.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{tgResult.msg}</span>
          </div>
        )}
      </div>
    </div>
  )
}
