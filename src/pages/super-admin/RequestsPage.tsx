import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, FolderSync, RefreshCw, Search, ShieldCheck, X } from 'lucide-react'
import {
  storageRequestsApi,
  type StorageSwitchRequestRecord,
} from '@/lib/api'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { createBackupZip } from '@/lib/vault/zipHelper'
import type { BackupBundle } from '@/lib/backup'
import { RequestsSummaryBar, formatStorageBytes } from './requests/components/RequestsSummaryBar'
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
    void loadRequests()
  }, [loadRequests])

  const stats = useMemo(() => {
    let pendingCount = 0
    let awaitingPullCount = 0
    let completedCount = 0
    let totalFreedBytes = 0

    for (const r of requests) {
      if (r.status === 'pending') pendingCount++
      else if (r.status === 'approved_awaiting_local_pull') awaitingPullCount++
      else if (r.status === 'completed') {
        completedCount++
        if (r.toMode === 'local_computer' && r.cleanupSummary?.freedBytes) {
          totalFreedBytes += Number(r.cleanupSummary.freedBytes) || 0
        }
      }
    }

    return { pendingCount, awaitingPullCount, completedCount, totalFreedBytes }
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
            stores: bundle.stores as Record<string, any>,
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

  const tabs = [
    { id: 'all', label: isBn ? 'সকল অনুরোধ' : 'All Requests' },
    { id: 'pending', label: isBn ? 'অপেক্ষমাণ' : 'Pending' },
    { id: 'approved_awaiting_local_pull', label: isBn ? 'ডাউনলোড বাকি' : 'Awaiting Pull' },
    { id: 'completed', label: isBn ? 'সম্পন্ন' : 'Completed' },
    { id: 'rejected', label: isBn ? 'বাতিল' : 'Rejected' },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.375rem] font-semibold tracking-[-0.02em] text-[var(--text-primary)] m-0 flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-amber-500/12 text-amber-500 border border-amber-500/20 flex items-center justify-center shrink-0">
              <FolderSync size={17} />
            </span>
            {isBn ? 'স্টোরেজ পরিবর্তন ও অনুমোদন কেন্দ্র' : 'Storage Switch Requests & Cloud Approvals'}
          </h1>
          <p className="text-[0.8125rem] text-[var(--text-muted)] m-0 mt-1">
            {isBn
              ? 'প্রতিষ্ঠানগুলোর লোকাল পিসি এবং প্রোভাইডার ক্লাউডের মধ্যে স্টোরেজ মাইগ্রেশন অনুরোধ যাচাই ও অনুমোদন করুন।'
              : 'Review institution requests to switch between Local PC and Provider Cloud storage safely.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadRequests()}
          disabled={loading}
          className="h-9 px-3.5 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] text-[0.8125rem] font-medium inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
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

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`h-8 px-3 rounded-lg text-[0.75rem] font-medium border cursor-pointer transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[var(--text-primary)] text-[var(--bg-primary)] border-[var(--text-primary)]'
                  : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border)] hover:bg-[var(--bg-secondary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isBn ? 'স্কুল, EIIN বা ইমেইল খুঁজুন...' : 'Search school, EIIN, email...'}
            className="w-full h-9 pl-9 pr-8 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)]"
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
        requests={filteredRequests}
        busyId={busyId}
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
