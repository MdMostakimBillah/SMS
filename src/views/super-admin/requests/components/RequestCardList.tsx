import React from 'react'
import {
  Building2,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  HardDrive,
  Laptop,
  Loader2,
  MessageSquare,
  RotateCcw,
  XCircle,
} from 'lucide-react'
import type { StorageSwitchRequestRecord } from '@/lib/api'
import { useWindowSize } from '@/hooks/useWindowSize'
import { formatStorageBytes } from '@/lib/formatBytes'

interface RequestCardListProps {
  isBn: boolean
  loading?: boolean
  requests: StorageSwitchRequestRecord[]
  busyId: string | null
  hasActiveFilters?: boolean
  onResetFilters?: () => void
  onApprove: (request: StorageSwitchRequestRecord) => void
  onDownloadAndPurge: (request: StorageSwitchRequestRecord) => void
  onOpenReject: (request: StorageSwitchRequestRecord) => void
}

function getRouteLabel(req: StorageSwitchRequestRecord, isBn: boolean): string {
  const isToCloud = req.toMode === 'cloud'
  if (req.fromMode === 'local_server') {
    if (isToCloud) {
      return isBn ? 'নিজস্ব সার্ভার (VPS) → প্রোভাইডার ক্লাউড' : 'Own Server (VPS) → Provider Cloud'
    }
    return isBn ? 'নিজস্ব সার্ভার (VPS) → লোকাল পিসি' : 'Own Server (VPS) → Local PC'
  }
  if (isToCloud) {
    return isBn ? 'লোকাল পিসি → প্রোভাইডার ক্লাউড' : 'Local PC → Provider Cloud'
  }
  return isBn ? 'প্রোভাইডার ক্লাউড → লোকাল পিসি' : 'Provider Cloud → Local PC'
}

function RequestStatusBadge({ status, isBn }: { status: string; isBn: boolean }) {
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        {isBn ? 'সম্পন্ন' : 'Completed'}
      </span>
    )
  }
  if (status === 'approved_awaiting_local_pull') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 shrink-0 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
        {isBn ? 'অনুমোদিত · ডাউনলোড বাকি' : 'Approved · Awaiting PC Pull'}
      </span>
    )
  }
  if (status === 'rejected' || status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 shrink-0 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
        {status === 'cancelled'
          ? isBn
            ? 'বাতিলকৃত'
            : 'Cancelled'
          : isBn
            ? 'প্রত্যাখ্যাত'
            : 'Rejected'}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0 whitespace-nowrap">
      <Clock size={11} />
      {isBn ? 'অপেক্ষমাণ' : 'Pending'}
    </span>
  )
}

function SnapshotSummaryCell({ req, isBn }: { req: StorageSwitchRequestRecord; isBn: boolean }) {
  const isToCloud = req.toMode === 'cloud'
  const counts = isToCloud ? req.localSummary : req.cloudSummary
  const title = isToCloud
    ? req.hasStagedSnapshot
      ? isBn
        ? 'স্টেজড লোকাল স্ন্যাপশট'
        : 'Staged Local PC Snapshot'
      : isBn
        ? 'কোনো স্ন্যাপশট নেই'
        : 'No staged snapshot'
    : isBn
      ? 'প্রোভাইডার ক্লাউড ডাটা'
      : 'Provider Cloud Data'

  return (
    <div className="space-y-1">
      <div className="inline-flex items-center gap-1.5 text-[0.75rem] font-medium text-[var(--text-primary)]">
        <HardDrive size={12} className="text-[var(--text-muted)] shrink-0" />
        <span>{title}</span>
      </div>

      {counts && (
        <div className="grid grid-cols-[max-content_max-content] gap-x-3.5 gap-y-0.5 text-[0.75rem] text-[var(--text-secondary)] tabular-nums">
          <span className="whitespace-nowrap">
            <strong className="font-medium text-[var(--text-primary)]">{counts.students ?? 0}</strong>{' '}
            {isBn ? 'শিক্ষার্থী' : 'students'}
          </span>
          <span className="whitespace-nowrap">
            <strong className="font-medium text-[var(--text-primary)]">{counts.teachers ?? 0}</strong>{' '}
            {isBn ? 'শিক্ষক' : 'teachers'}
          </span>
          <span className="whitespace-nowrap">
            <strong className="font-medium text-[var(--text-primary)]">{counts.notices ?? 0}</strong>{' '}
            {isBn ? 'নোটিশ' : 'notices'}
          </span>
          {(counts.mediaCount !== undefined || counts.storageBytes !== undefined) && (
            <span className="whitespace-nowrap">
              <strong className="font-medium text-[var(--text-primary)]">{counts.mediaCount ?? 0}</strong>{' '}
              {isBn ? 'মিডিয়া' : 'media'} ({formatStorageBytes(counts.storageBytes)})
            </span>
          )}
        </div>
      )}

      {req.status === 'completed' && !isToCloud && req.cleanupSummary && (
        <div className="text-[0.75rem] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
          {isBn
            ? `ক্লাউড ফ্রি: ${formatStorageBytes(req.cleanupSummary.freedBytes)} (${req.cleanupSummary.deletedMediaCount ?? 0} ফাইল পরিষ্কার)`
            : `Freed ${formatStorageBytes(req.cleanupSummary.freedBytes)} (${req.cleanupSummary.deletedMediaCount ?? 0} R2 files cleaned)`}
        </div>
      )}
    </div>
  )
}

function RequestActions({
  req,
  isBn,
  isBusy,
  onApprove,
  onDownloadAndPurge,
  onOpenReject,
}: {
  req: StorageSwitchRequestRecord
  isBn: boolean
  isBusy: boolean
  onApprove: (request: StorageSwitchRequestRecord) => void
  onDownloadAndPurge: (request: StorageSwitchRequestRecord) => void
  onOpenReject: (request: StorageSwitchRequestRecord) => void
}) {
  const isToCloud = req.toMode === 'cloud'
  const isPending = req.status === 'pending'
  const isAwaitingPull = req.status === 'approved_awaiting_local_pull'

  if (!isPending && !isAwaitingPull) {
    return (
      <span className="text-[0.75rem] text-[var(--text-muted)] tabular-nums">
        {req.reviewedAt ? new Date(req.reviewedAt).toLocaleDateString() : '—'}
      </span>
    )
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {isPending && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onApprove(req)}
          className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white border-none text-[0.75rem] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          {isBusy ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
          {isToCloud
            ? isBn
              ? 'অনুমোদন ও ক্লাউডে সংরক্ষণ'
              : 'Approve & Migrate to Cloud'
            : isBn
              ? 'লোকাল পিসি অনুমোদন'
              : 'Approve Switch to Local PC'}
        </button>
      )}

      {!isToCloud && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onDownloadAndPurge(req)}
          title={
            isBn
              ? 'প্রথমে ZIP ব্যাকআপ ডাউনলোড করে সার্ভার থেকে সব ডাটা এখনই পরিষ্কার করুন'
              : 'Download full ZIP backup first, then clean institution cloud data immediately'
          }
          className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.75rem] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <Download size={12} />
          {isBn ? 'ZIP ও ক্লাউড ফ্রি' : 'Download ZIP & Purge Cloud'}
        </button>
      )}

      <button
        type="button"
        disabled={isBusy}
        onClick={() => onOpenReject(req)}
        className="h-7 px-2.5 rounded-lg border border-red-500/25 bg-red-500/10 hover:bg-red-500/15 text-red-600 dark:text-red-400 text-[0.75rem] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 whitespace-nowrap"
      >
        <XCircle size={12} />
        {isBn ? 'বাতিল করুন' : 'Reject'}
      </button>
    </div>
  )
}

function RequestsSkeleton() {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)] overflow-hidden">
      {[1, 2, 3].map((row) => (
        <div key={row} className="p-4 flex items-center justify-between gap-4 animate-pulse">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-lg bg-[var(--surface-2)] shrink-0" />
            <div className="space-y-2 flex-1 max-w-sm">
              <div className="h-3.5 w-44 rounded bg-[var(--surface-2)]" />
              <div className="h-3 w-64 rounded bg-[var(--surface-2)]" />
            </div>
          </div>
          <div className="hidden md:block h-6 w-36 rounded-md bg-[var(--surface-2)]" />
          <div className="h-6 w-24 rounded-full bg-[var(--surface-2)]" />
        </div>
      ))}
    </div>
  )
}

/**
 * Structured request ledger on desktop and clean compact cards on mobile.
 */
export const RequestCardList = React.memo(function RequestCardList({
  isBn,
  loading = false,
  requests,
  busyId,
  hasActiveFilters = false,
  onResetFilters,
  onApprove,
  onDownloadAndPurge,
  onOpenReject,
}: RequestCardListProps) {
  const { isMobile } = useWindowSize()

  if (loading && requests.length === 0) {
    return <RequestsSkeleton />
  }

  if (requests.length === 0) {
    return (
      <div className="py-12 px-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-center space-y-3 [box-shadow:var(--shadow-xs)]">
        <div className="w-11 h-11 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--text-secondary)]">
          <Building2 size={20} />
        </div>
        <div className="space-y-1">
          <div className="text-[0.875rem] font-medium text-[var(--text-primary)]">
            {isBn ? 'কোনো স্টোরেজ পরিবর্তনের অনুরোধ নেই' : 'No storage switch requests found'}
          </div>
          <p className="text-[0.75rem] text-[var(--text-secondary)] m-0 max-w-md mx-auto">
            {hasActiveFilters
              ? isBn
                ? 'ফিল্টার বা সার্চ শর্ত পরিবর্তন করে আবার চেষ্টা করুন।'
                : 'Try clearing the status filter or search query to see all requests.'
              : isBn
                ? 'কোনো প্রতিষ্ঠান লোকাল পিসি ও প্রোভাইডার ক্লাউডের মধ্যে স্টোরেজ পরিবর্তন চাইলে এখানে তালিকা দেখা যাবে।'
                : 'When institutions submit storage migration requests between Local PC and Provider Cloud, they appear here.'}
          </p>
        </div>
        {hasActiveFilters && onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="h-8 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.75rem] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw size={13} />
            {isBn ? 'ফিল্টার রিসেট করুন' : 'Reset filters'}
          </button>
        )}
      </div>
    )
  }

  if (isMobile) {
    return (
      <div className="space-y-3">
        {requests.map((req) => {
          const isToCloud = req.toMode === 'cloud'
          const isBusy = busyId === req.id
          const routeLabel = getRouteLabel(req, isBn)

          return (
            <div
              key={req.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3 [box-shadow:var(--shadow-xs)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-[var(--brand)] font-semibold text-[0.75rem] flex items-center justify-center shrink-0">
                    {req.schoolName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[0.875rem] font-semibold text-[var(--text-primary)] m-0 truncate">
                      {req.schoolName}
                    </h3>
                    <div className="text-[0.6875rem] font-mono text-[var(--text-secondary)] truncate">
                      @{req.schoolSlug}
                      {req.eiin ? ` · EIIN ${req.eiin}` : ''}
                    </div>
                  </div>
                </div>
                <RequestStatusBadge status={req.status} isBn={isBn} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[0.75rem]">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-primary)] font-medium">
                  {isToCloud ? <Cloud size={12} className="text-[var(--brand)]" /> : <Laptop size={12} className="text-amber-500" />}
                  {routeLabel}
                </span>
                <span className="text-[var(--text-secondary)] text-[0.6875rem] tabular-nums">
                  {new Date(req.createdAt).toLocaleDateString()}
                </span>
              </div>

              {req.requestedByEmail && (
                <div className="text-[0.75rem] text-[var(--text-secondary)]">
                  {isBn ? 'আবেদনকারী:' : 'Requested by'}{' '}
                  <span className="text-[var(--text-primary)] font-medium">
                    {req.requestedByName || req.requestedByEmail}
                  </span>
                </div>
              )}

              {req.reason && (
                <div className="p-2.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[0.75rem] text-[var(--text-secondary)] flex items-start gap-2">
                  <MessageSquare size={13} className="text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  <p className="m-0 leading-relaxed">{req.reason}</p>
                </div>
              )}

              <div className="p-2.5 rounded-lg bg-[var(--surface-2)]/70 border border-[var(--border)]">
                <SnapshotSummaryCell req={req} isBn={isBn} />
              </div>

              {req.reviewNote && (
                <div className="text-[0.75rem] text-[var(--text-secondary)]">
                  <span className="font-medium text-[var(--text-primary)]">
                    {isBn ? 'সুপার অ্যাডমিন নোট:' : 'Review note:'}
                  </span>{' '}
                  {req.reviewNote}
                </div>
              )}

              {(req.status === 'pending' || req.status === 'approved_awaiting_local_pull') && (
                <div className="pt-2 border-t border-[var(--border)]">
                  <RequestActions
                    req={req}
                    isBn={isBn}
                    isBusy={isBusy}
                    onApprove={onApprove}
                    onDownloadAndPurge={onDownloadAndPurge}
                    onOpenReject={onOpenReject}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] [box-shadow:var(--shadow-xs)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[0.8125rem]">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-secondary)] text-[0.75rem] font-medium">
              <th className="py-2.5 pl-4 pr-3">{isBn ? 'প্রতিষ্ঠান ও আবেদনকারী' : 'Institution'}</th>
              <th className="py-2.5 px-3">{isBn ? 'মাইগ্রেশন ও সময়' : 'Migration Route'}</th>
              <th className="py-2.5 px-3">{isBn ? 'ডাটা ও স্টোরেজ' : 'Data Snapshot'}</th>
              <th className="py-2.5 px-3">{isBn ? 'অবস্থা' : 'Status'}</th>
              <th className="py-2.5 pl-3 pr-4 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {requests.map((req) => {
              const isToCloud = req.toMode === 'cloud'
              const isBusy = busyId === req.id
              const routeLabel = getRouteLabel(req, isBn)

              return (
                <tr key={req.id} className="hover:bg-[var(--surface-2)]/55 transition-colors align-top">
                  <td className="py-3.5 pl-4 pr-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-[var(--brand)] font-semibold text-[0.75rem] flex items-center justify-center shrink-0 mt-0.5 select-none">
                        {req.schoolName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[var(--text-primary)] leading-snug">
                            {req.schoolName}
                          </span>
                          <span className="text-[0.6875rem] font-mono text-[var(--text-secondary)]">
                            @{req.schoolSlug}
                            {req.eiin ? ` · EIIN ${req.eiin}` : ''}
                          </span>
                        </div>
                        {req.requestedByEmail && (
                          <div className="text-[0.75rem] text-[var(--text-secondary)] break-words">
                            {req.requestedByName || req.requestedByEmail} ({req.requestedByEmail})
                          </div>
                        )}
                        {req.reason && (
                          <div className="text-[0.75rem] text-[var(--text-secondary)] flex items-start gap-1.5 pt-1">
                            <MessageSquare size={12} className="text-[var(--text-secondary)] shrink-0 mt-0.5" />
                            <span className="leading-snug">{req.reason}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--surface-2)] border border-[var(--border)] text-[0.75rem] font-medium text-[var(--text-primary)]">
                      {isToCloud ? (
                        <Cloud size={12} className="text-[var(--brand)] shrink-0" />
                      ) : (
                        <Laptop size={12} className="text-amber-500 shrink-0" />
                      )}
                      <span>{routeLabel}</span>
                    </span>
                    <div className="text-[0.6875rem] text-[var(--text-secondary)] tabular-nums mt-1.5 pl-0.5">
                      {new Date(req.createdAt).toLocaleString()}
                    </div>
                  </td>

                  <td className="py-3.5 px-3">
                    <SnapshotSummaryCell req={req} isBn={isBn} />
                  </td>

                  <td className="py-3.5 px-3">
                    <div className="space-y-1">
                      <RequestStatusBadge status={req.status} isBn={isBn} />
                      {req.reviewNote && (
                        <div className="text-[0.6875rem] text-[var(--text-secondary)] max-w-[12rem] leading-snug">
                          {req.reviewNote}
                        </div>
                      )}
                    </div>
                  </td>

                  <td className="py-3.5 pl-3 pr-4 text-right">
                    <RequestActions
                      req={req}
                      isBn={isBn}
                      isBusy={isBusy}
                      onApprove={onApprove}
                      onDownloadAndPurge={onDownloadAndPurge}
                      onOpenReject={onOpenReject}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
})
