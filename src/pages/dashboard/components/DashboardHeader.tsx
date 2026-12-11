import React, { useState, useRef, useEffect } from 'react'
import {
  Download,
  Plus,
  RefreshCw,
  ChevronDown,
  Cloud,
  Server,
  FileArchive,
  Database,
  CheckCircle2,
} from 'lucide-react'
import { downloadLocalBackup } from '@/lib/backup'
import { backupApi } from '@/lib/api'

interface Props {
  isBn: boolean
  isMobile: boolean
  userName: string
  storageMode: 'cloud' | 'local_computer' | 'local_server'
  isRefreshing: boolean
  lastSyncAt: number | null
  syncError: string | null
  schoolSlug: string
  schoolName: string
  onRefresh: () => void
  onAddNewTask: () => void
  showAdminActions?: boolean
  disableFadeUp?: boolean
}

export const DashboardHeader: React.FC<Props> = ({
  isBn,
  isMobile,
  userName,
  storageMode,
  isRefreshing,
  lastSyncAt,
  syncError,
  schoolSlug,
  schoolName,
  onRefresh,
  onAddNewTask,
  showAdminActions = true,
  disableFadeUp = false,
}) => {
  const [showExportMenu, setShowExportMenu] = useState(false)
  const [exportNotice, setExportNotice] = useState<string | null>(null)
  const exportMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!showExportMenu) return
    const handleClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showExportMenu])

  const formattedDate = new Date().toLocaleDateString(isBn ? 'bn-BD' : 'en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  const formatSyncTime = (ts: number | null): string => {
    if (!ts) return isBn ? 'কখনো না' : 'Never'
    const diffSec = Math.floor((Date.now() - ts) / 1000)
    if (diffSec < 45) return isBn ? 'এইমাত্র' : 'Just now'
    const diffMin = Math.floor(diffSec / 60)
    if (diffMin < 60) return isBn ? `${diffMin} মিনিট আগে` : `${diffMin}m ago`
    return new Date(ts).toLocaleTimeString()
  }

  const handleDownloadLocalBackup = async () => {
    setShowExportMenu(false)
    try {
      await downloadLocalBackup(schoolSlug, schoolName)
      setExportNotice(
        isBn
          ? 'লোকাল পিসি ব্যাকআপ (.zip) ডাউনলোড শুরু হয়েছে'
          : 'Local PC backup (.zip) download started'
      )
      setTimeout(() => setExportNotice(null), 3500)
    } catch {
      setExportNotice(isBn ? 'ব্যাকআপ ডাউনলোড ব্যর্থ হয়েছে' : 'Failed to download backup')
      setTimeout(() => setExportNotice(null), 3500)
    }
  }

  const handleServerExport = () => {
    setShowExportMenu(false)
    try {
      window.open(backupApi.getExportUrl(), '_blank')
      setExportNotice(
        isBn ? 'সার্ভার ডাটাবেজ ব্যাকআপ শুরু হয়েছে' : 'Server database backup export started'
      )
      setTimeout(() => setExportNotice(null), 3500)
    } catch {
      setExportNotice(isBn ? 'এক্সপোর্ট ব্যর্থ হয়েছে' : 'Export failed')
      setTimeout(() => setExportNotice(null), 3500)
    }
  }

  return (
    <div
      className={disableFadeUp ? undefined : 'gsap-fade-up'}
      style={{
        display: 'flex',
        alignItems: isMobile ? 'flex-start' : 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem',
        paddingBottom: '0.25rem',
      }}
    >
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <h1
            style={{
              fontSize: isMobile ? '1.25rem' : '1.5rem',
              fontWeight: 500,
              color: 'var(--text-primary)',
              letterSpacing: '-0.02em',
              lineHeight: 1.15,
              margin: 0,
            }}
          >
            {isBn ? `${schoolName} · সারসংক্ষেপ` : `${schoolName} Overview`}
          </h1>

          {/* Storage & Database Mode Tag (Only rendered for external server/cloud, hidden in default Local PC mode) */}
          {storageMode !== 'local_computer' && (
            <div
              className="font-mono"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.375rem',
                padding: '0.25rem 0.5rem',
                borderRadius: '0.375rem',
                fontSize: '0.6875rem',
                fontWeight: 400,
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
              }}
              title={
                storageMode === 'local_server'
                  ? isBn
                    ? 'কাস্টম সার্ভার সংযুক্ত'
                    : 'Custom Server Connected'
                  : isBn
                    ? 'প্রোভাইডার ক্লাউড ডাটাবেজ সংযুক্ত'
                    : 'Provider Cloud Database Connected'
              }
            >
              {storageMode === 'local_server' ? (
                <Server size={12} strokeWidth={1.5} />
              ) : (
                <Cloud size={12} strokeWidth={1.5} />
              )}
              <span>
                {storageMode === 'local_server'
                  ? isBn
                    ? 'লোকাল সার্ভার'
                    : 'Local Server'
                  : isBn
                    ? 'ক্লাউড ডাটাবেজ'
                    : 'Cloud Database'}
              </span>
            </div>
          )}
        </div>

        <p
          style={{
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
            marginTop: '0.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <span>{userName || (isBn ? 'ব্যবহারকারী' : 'User')}</span>
          <span style={{ color: 'var(--dash-muted, var(--text-muted))' }}>·</span>
          <span className="font-mono" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {formattedDate}
          </span>
          <span style={{ color: 'var(--dash-muted, var(--text-muted))' }}>·</span>
          <span
            className="font-mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.375rem',
              fontSize: '0.6875rem',
              fontVariantNumeric: 'tabular-nums',
              color: syncError ? 'var(--red)' : 'var(--dash-muted, var(--text-muted))',
            }}
          >
            <span
              style={{
                width: '0.375rem',
                height: '0.375rem',
                borderRadius: '50%',
                background: syncError ? 'var(--red)' : 'var(--green)',
                flexShrink: 0,
              }}
              aria-hidden="true"
            />
            {syncError
              ? isBn
                ? 'সিঙ্ক সতর্কতা (অফলাইন লোকাল ক্যাশ)'
                : 'Sync note (offline local cache)'
              : `${isBn ? 'সর্বশেষ সিঙ্ক' : 'Last synced'}: ${formatSyncTime(lastSyncAt)}`}
          </span>
        </p>

        {exportNotice && (
          <div
            style={{
              marginTop: '0.5rem',
              fontSize: '0.75rem',
              color: 'var(--brand)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
            }}
          >
            <CheckCircle2 size={14} strokeWidth={1.5} />
            {exportNotice}
          </div>
        )}
      </div>

      {/* Header Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        {/* Refresh / Sync Button */}
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="btn-minimal dash-focus"
          title={
            storageMode === 'local_computer'
              ? isBn
                ? 'লোকাল ডেটা রিফ্রেশ করুন'
                : 'Refresh Local PC Data'
              : isBn
                ? 'ডাটাবেস ও ব্যাকএন্ড থেকে ডেটা সিঙ্ক করুন'
                : 'Sync data from Database & Backend'
          }
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', height: '2.25rem', padding: '0 0.75rem' }}
        >
          <RefreshCw size={15} strokeWidth={1.5} className={isRefreshing ? 'animate-spin' : ''} />
          {!isMobile && (
            <span>
              {isRefreshing
                ? isBn
                  ? 'সিঙ্ক হচ্ছে...'
                  : 'Syncing...'
                : isBn
                  ? 'ডাটাবেজ সিঙ্ক'
                  : 'DB Sync'}
            </span>
          )}
        </button>

        {/* Export Dropdown & Add Task (Admin only) */}
        {showAdminActions && (
          <>
            <div ref={exportMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setShowExportMenu(!showExportMenu)}
                className="btn-minimal dash-focus"
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', height: '2.25rem', padding: '0 0.75rem' }}
              >
                <Download size={15} strokeWidth={1.5} />
                {!isMobile && <span>{isBn ? 'এক্সপোর্ট' : 'Export'}</span>}
                <ChevronDown size={13} strokeWidth={1.5} />
              </button>

              {showExportMenu && (
                <div
                  className="dash-surface"
                  style={{
                    position: 'absolute',
                    top: '100%',
                    right: 0,
                    marginTop: '0.25rem',
                    zIndex: 40,
                    minWidth: '14rem',
                    boxShadow: 'var(--shadow-md)',
                    padding: '0.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.25rem',
                  }}
                >
                  <button
                    type="button"
                    onClick={handleDownloadLocalBackup}
                    className="dash-row dash-focus"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.75rem',
                      color: 'var(--text-primary)',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <FileArchive size={15} strokeWidth={1.5} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                    <div>
                      <div style={{ fontWeight: 500 }}>
                        {isBn ? 'লোকাল পিসি ব্যাকআপ (.zip)' : 'Local PC Backup (.zip)'}
                      </div>
                      <div style={{ fontSize: '0.6875rem', color: 'var(--dash-muted, var(--text-muted))' }}>
                        {isBn ? 'কম্পিউটারে সম্পূর্ণ ব্যাকআপ ফাইল সেভ করুন' : 'Save local archive to your PC'}
                      </div>
                    </div>
                  </button>

                  {storageMode !== 'local_computer' && (
                    <button
                      type="button"
                      onClick={handleServerExport}
                      className="dash-row dash-focus"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.5rem 0.75rem',
                        fontSize: '0.75rem',
                        color: 'var(--text-primary)',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <Database size={15} strokeWidth={1.5} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                      <div>
                        <div style={{ fontWeight: 500 }}>
                          {isBn ? 'সার্ভার ডাটাবেজ ব্যাকআপ' : 'Server Database Backup'}
                        </div>
                        <div style={{ fontSize: '0.6875rem', color: 'var(--dash-muted, var(--text-muted))' }}>
                          {isBn ? 'ক্লাউড ডাটাবেজ থেকে সম্পূর্ণ এক্সপোর্ট' : 'Full export from cloud server'}
                        </div>
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Add New Task Button */}
            <button
              type="button"
              className="btn-minimal btn-brand dash-focus"
              onClick={onAddNewTask}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', height: '2.25rem', padding: '0 0.75rem' }}
            >
              <Plus size={15} strokeWidth={1.5} />
              <span>{isBn ? 'নতুন কাজ' : 'Add Task'}</span>
            </button>
          </>
        )}
      </div>
    </div>
  )
}
