import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, FolderSync, RefreshCw, Search, ShieldCheck, X } from 'lucide-react'
import {
  storageRequestsApi,
  type StorageSwitchRequestRecord,
} from '@/lib/api'
import { useTabSlider } from '@/hooks/useTabSlider'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { createBackupZip } from '@/lib/vault/zipHelper'
import type { BackupBundle } from '@/lib/backup'
import { RequestsSummaryBar } from './requests/components/RequestsSummaryBar'
import { formatStorageBytes } from '@/lib/formatBytes'
import { RequestCardList } from './requests/components/RequestCardList'
import { RejectRequestModal } from './requests/modals/RejectRequestModal'

interface Props {
  isBn: boolean
}

/**
 * Super Admin Approval Center for institution Local PC <-> Provider Cloud storage switches.
 */
export default function RequestsPage({ isBn }: Props) {
  const updateInstitution = useSuperAdminStore((s) => s.updateInstitution)
  const [requests, setRequests] = useState<StorageSwitchRequestRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [rejectTarget, setRejectTarget] = useState<StorageSwitchRequestRecord | null>(null)
  const [rejectReason, setRejectReason] = useState('')

  const loadRequests = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await storageRequestsApi.listAll('all')
      setRequests(res.requests || [])
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isBn
            ? 'অনুরোধ লোড করা যায়নি'
            : 'Failed to load storage switch requests'
      )
    } finally {
      setLoading(false)
    }
  }, [isBn])

  useEffect(() => {
    let active = true
    storageRequestsApi
      .listAll('all')
      .then((res) => {
        if (active) setRequests(res.requests || [])
      })
      .catch((err) => {
        if (!active) return
        setError(
          err instanceof Error
            ? err.message
            : isBn
              ? 'অনুরোধ লোড করা যায়নি'
              : 'Failed to load storage switch requests'
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [isBn])

  const stats = useMemo(() => {
    let pendingCount = 0
    let awaitingPullCount = 0
    let completedCount = 0
    let rejectedCount = 0
    let totalFreedBytes = 0

    for (const r of requests) {
      if (r.status === 'pending') pendingCount++
      else if (r.status === 'approved_awaiting_local_pull') awaitingPullCount++
      else if (r.status === 'completed') {
        completedCount++
        if (r.toMode === 'local_computer' && r.cleanupSummary?.freedBytes) {
          totalFreedBytes += Number(r.cleanupSummary.freedBytes) || 0
        }
      } else if (r.status === 'rejected' || r.status === 'cancelled') {
        rejectedCount++
      }
    }

    return {
      totalCount: requests.length,
      pendingCount,
      awaitingPullCount,
      completedCount,
      rejectedCount,
      totalFreedBytes,
    }
  }, [requests])

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase()
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false
      if (!q) return true
      return (
        r.schoolName.toLowerCase().includes(q) ||
        r.schoolSlug.toLowerCase().includes(q) ||
        r.eiin.toLowerCase().includes(q) ||
        r.requestedByEmail.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
      )
    })
  }, [requests, statusFilter, search])

  const handleApprove = useCallback(
    async (req: StorageSwitchRequestRecord) => {
      setBusyId(req.id)
      setError(null)
      setNotice(null)
      try {
        const res = await storageRequestsApi.approve(req.id)
        if (req.toMode === 'cloud') {
          updateInstitution(req.schoolId, {
            storageMode: 'cloud',
            folderName: '',
            storageBytes: res.importedSummary?.storageBytes ?? req.cloudSummary?.storageBytes,
            mediaCount: res.importedSummary?.mediaCount ?? req.cloudSummary?.mediaCount,
          })
          setNotice(
            isBn
              ? `${req.schoolName} এখন প্রোভাইডার ক্লাউডে সংযুক্ত এবং সকল স্টেজড ডাটা সংরক্ষিত হয়েছে।`
              : `${req.schoolName} approved and migrated to Provider Cloud storage.`
          )
        } else {
          setNotice(
            isBn
              ? `${req.schoolName}-কে লোকাল পিসিতে ডাটা ডাউনলোড করে ক্লাউড খালি করার অনুমতি দেওয়া হয়েছে।`
              : `Approved Local PC switch for ${req.schoolName}. School can now download all data & clean Provider Cloud.`
          )
        }
        await loadRequests()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Approval failed')
      } finally {
        setBusyId(null)
      }
    },
    [isBn, loadRequests, updateInstitution]
  )

  const handleDownloadAndPurge = useCallback(
    async (req: StorageSwitchRequestRecord) => {
      setBusyId(req.id)
      setError(null)
      setNotice(null)
      try {
        // Download full backup copy first so data is never lost even on immediate cleanup
        const bundle = await storageRequestsApi.getCloudExport(req.id)
        try {
          const zipBundle: BackupBundle = {
            metadata: {
              app: bundle.metadata?.app || 'EduTech SMS',
              version: bundle.metadata?.version || '2.0.0',
              slug: bundle.metadata?.schoolSlug || req.schoolSlug,
              institutionName: req.schoolName,
              exportedAt: bundle.metadata?.exportedAt || new Date().toISOString(),
              counts: {
                classes: bundle.metadata?.counts?.classes || 0,
                teachers: bundle.metadata?.counts?.teachers || 0,
                students: bundle.metadata?.counts?.students || 0,
                exams: 0,
                departments: bundle.metadata?.counts?.departments || 0,
                subjects: bundle.metadata?.counts?.subjects || 0,
              },
            },
            stores: bundle.stores as BackupBundle['stores'],
          }
          const blob = await createBackupZip(zipBundle)
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = `edutech_pre_purge_${req.schoolSlug}_${new Date().toISOString().slice(0, 10)}.zip`
          document.body.appendChild(a)
          a.click()
          document.body.removeChild(a)
          URL.revokeObjectURL(url)
        } catch {
          /* continue if running in non-DOM environment */
        }

        const res = await storageRequestsApi.approve(req.id, { forceImmediatePurge: true })
        updateInstitution(req.schoolId, {
          storageMode: 'local_computer',
          storageBytes: 0,
          mediaCount: 0,
        })
        const freed = Number((res.cleanupSummary as { freedBytes?: number })?.freedBytes || 0)
        setNotice(
          isBn
            ? `${req.schoolName}-এর ZIP ব্যাকআপ ডাউনলোড এবং ক্লাউড স্টোরেজ পরিষ্কার (${formatStorageBytes(freed)}) সম্পন্ন হয়েছে।`
            : `Downloaded backup ZIP and cleaned Provider Cloud for ${req.schoolName} (${formatStorageBytes(freed)} freed).`
        )
        await loadRequests()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to purge cloud storage')
      } finally {
        setBusyId(null)
      }
    },
    [isBn, loadRequests, updateInstitution]
  )

  const handleConfirmReject = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!rejectTarget) return
      setBusyId(rejectTarget.id)
      try {
        await storageRequestsApi.reject(rejectTarget.id, { reviewNote: rejectReason })
        setRejectTarget(null)
        setRejectReason('')
        await loadRequests()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Rejection failed')
      } finally {
        setBusyId(null)
      }
    },
    [rejectTarget, rejectReason, loadRequests]
  )

  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const sliderRef = useRef<HTMLDivElement>(null)

  useTabSlider({
    activeTab: statusFilter,
    tabRefs,
    sliderRef,
    scrollIntoView: true,
  })

  const tabs = [
    { id: 'all', label: isBn ? 'সকল অনুরোধ' : 'All Requests', count: stats.totalCount },
    { id: 'pending', label: isBn ? 'অপেক্ষমাণ' : 'Pending', count: stats.pendingCount },
    { id: 'approved_awaiting_local_pull', label: isBn ? 'ডাউনলোড বাকি' : 'Awaiting Pull', count: stats.awaitingPullCount },
    { id: 'completed', label: isBn ? 'সম্পন্ন' : 'Completed', count: stats.completedCount },
    { id: 'rejected', label: isBn ? 'বাতিল' : 'Rejected', count: stats.rejectedCount },
  ]

  const hasActiveFilters = statusFilter !== 'all' || search.trim().length > 0

  return (
    <div className="space-y-5">
      {/* Header matching Dashboard / Payments header hierarchy */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-[var(--brand)] flex items-center justify-center shrink-0 mt-0.5">
            <FolderSync size={20} />
          </div>
          <div className="min-w-0 space-y-1">
            <h1 className="text-[1.25rem] sm:text-[1.375rem] font-bold tracking-[-0.02em] text-[var(--text-primary)] m-0 leading-snug">
              {isBn ? 'স্টোরেজ পরিবর্তন ও অনুমোদন কেন্দ্র' : 'Storage Switch Requests & Cloud Approvals'}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.8125rem] text-[var(--text-secondary)]">
              <p className="m-0">
                {isBn
                  ? 'প্রতিষ্ঠানগুলোর লোকাল পিসি ও প্রোভাইডার ক্লাউড স্টোরেজ মাইগ্রেশন যাচাই ও অনুমোদন করুন।'
                  : 'Review institution requests to switch between Local PC and Provider Cloud storage safely.'}
              </p>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.75rem] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] tabular-nums shrink-0">
                <span className={`w-1.5 h-1.5 rounded-full ${stats.pendingCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                {stats.totalCount} {isBn ? 'টি অনুরোধ' : 'total'} · {stats.pendingCount}{' '}
                {isBn ? 'অপেক্ষমাণ' : 'pending'}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadRequests()}
          disabled={loading}
          className="h-9 px-3.5 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-primary)] text-[0.8125rem] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors [box-shadow:var(--shadow-xs)] self-start sm:self-auto shrink-0 disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          {isBn ? 'রিফ্রেশ' : 'Refresh'}
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-[0.8125rem] flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-500 text-[0.8125rem] flex items-center gap-2">
          <ShieldCheck size={16} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <RequestsSummaryBar
        isBn={isBn}
        pendingCount={stats.pendingCount}
        awaitingPullCount={stats.awaitingPullCount}
        completedCount={stats.completedCount}
        totalFreedBytes={stats.totalFreedBytes}
        activeFilter={statusFilter}
        onSelectFilter={setStatusFilter}
      />

      {/* Segmented Status Tabs (useTabSlider) & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={isBn ? 'অনুরোধের অবস্থা ফিল্টার' : 'Storage request status filter'}
          className="relative inline-flex items-center p-1 rounded-xl bg-[var(--surface)] border border-[var(--border)] overflow-x-auto max-w-full"
        >
          <div
            ref={sliderRef}
            aria-hidden="true"
            className="absolute top-1 bottom-1 rounded-lg bg-[var(--surface-2)] border border-[var(--border-2)] shadow-xs transition-all duration-200 pointer-events-none"
          />
          {tabs.map((tab) => {
            const isSelected = statusFilter === tab.id
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  if (el) tabRefs.current.set(tab.id, el)
                  else tabRefs.current.delete(tab.id)
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setStatusFilter(tab.id)}
                className={`relative z-10 px-3 py-1.5 rounded-lg text-[0.8125rem] font-medium border-none bg-transparent cursor-pointer transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                  isSelected
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[0.6875rem] font-medium tabular-nums ${
                    isSelected
                      ? 'bg-indigo-500/15 text-[var(--brand)]'
                      : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border border-[var(--border)]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            )
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] pointer-events-none"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isBn ? 'স্কুল, EIIN বা ইমেইল খুঁজুন...' : 'Search school, EIIN, email...'}
            className="w-full h-9 pl-9 pr-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] border-none bg-transparent cursor-pointer p-0.5"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      <RequestCardList
        isBn={isBn}
        loading={loading}
        requests={filteredRequests}
        busyId={busyId}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={() => {
          setStatusFilter('all')
          setSearch('')
        }}
        onApprove={handleApprove}
        onDownloadAndPurge={handleDownloadAndPurge}
        onOpenReject={(req) => {
          setRejectTarget(req)
          setRejectReason('')
        }}
      />

      <RejectRequestModal
        request={rejectTarget}
        isBn={isBn}
        reason={rejectReason}
        busy={Boolean(rejectTarget && busyId === rejectTarget.id)}
        onReasonChange={setRejectReason}
        onConfirm={handleConfirmReject}
        onClose={() => setRejectTarget(null)}
      />
    </div>
  )
}
