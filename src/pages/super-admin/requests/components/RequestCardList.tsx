import React from 'react'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  HardDrive,
  Laptop,
  Loader2,
  MessageSquare,
  XCircle,
} from 'lucide-react'
import type { StorageSwitchRequestRecord } from '@/lib/api'
import { formatStorageBytes } from './RequestsSummaryBar'

interface RequestCardListProps {
  isBn: boolean
  requests: StorageSwitchRequestRecord[]
  busyId: string | null
  onApprove: (request: StorageSwitchRequestRecord) => void
  onDownloadAndPurge: (request: StorageSwitchRequestRecord) => void
  onOpenReject: (request: StorageSwitchRequestRecord) => void
}

/**
 * Interactive request cards showing institution message, snapshot/cloud metrics, and approval controls.
 */
export const RequestCardList = React.memo(function RequestCardList({
  isBn,
  requests,
  busyId,
  onApprove,
  onDownloadAndPurge,
  onOpenReject,
}: RequestCardListProps) {
  if (requests.length === 0) {
    return (
      <div className="py-12 px-6 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-center space-y-2">
        <Building2 size={28} className="mx-auto text-[var(--text-muted)] opacity-50" />
        <div className="text-[0.875rem] font-medium text-[var(--text-primary)]">
          {isBn ? 'কোনো স্টোরেজ পরিবর্তনের অনুরোধ নেই' : 'No storage switch requests found'}
        </div>
        <p className="text-[0.75rem] text-[var(--text-muted)] m-0">
          {isBn
            ? 'কোনো প্রতিষ্ঠান লোকাল পিসি ও প্রোভাইডার ক্লাউডের মধ্যে স্টোরেজ পরিবর্তন চাইলে এখানে বার্তা দেখা যাবে।'
            : 'When institutions request switching between Local PC and Provider Cloud, requests appear here.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {requests.map((req) => {
        const isToCloud = req.toMode === 'cloud'
        const isBusy = busyId === req.id
        const isPending = req.status === 'pending'
        const isAwaitingPull = req.status === 'approved_awaiting_local_pull'
        const counts = isToCloud ? req.localSummary : req.cloudSummary

        return (
          <div
            key={req.id}
            className="rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] overflow-hidden shadow-xs"
          >
            <div
              className="h-[2px] w-full"
              style={{
                backgroundColor: isToCloud ? 'var(--brand)' : '#f59e0b',
              }}
            />
            <div className="p-4 sm:p-5 space-y-3.5">
              {/* Top Row: Institution & Status */}
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-[0.9375rem] font-semibold text-[var(--text-primary)] m-0">
                      {req.schoolName}
                    </h3>
                    <span className="text-[0.6875rem] font-mono text-[var(--text-muted)]">
                      @{req.schoolSlug}
                      {req.eiin ? ` • EIIN ${req.eiin}` : ''}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium border ${
                        isToCloud
                          ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                          : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                      }`}
                    >
                      {isToCloud ? <Laptop size={12} /> : <Cloud size={12} />}
                      <ArrowRight size={11} />
                      {isToCloud ? <Cloud size={12} /> : <Laptop size={12} />}
                      <span>
                        {req.fromMode === 'local_server'
                          ? isToCloud
                            ? isBn
                              ? 'নিজস্ব সার্ভার (VPS) → প্রোভাইডার ক্লাউড'
                              : 'Own Server (VPS) → Provider Cloud'
                            : isBn
                              ? 'নিজস্ব সার্ভার (VPS) → লোকাল পিসি'
                              : 'Own Server (VPS) → Local PC'
                          : isToCloud
                            ? isBn
                              ? 'লোকাল পিসি → প্রোভাইডার ক্লাউড'
                              : 'Local PC → Provider Cloud'
                            : isBn
                              ? 'প্রোভাইডার ক্লাউড → লোকাল পিসি'
                              : 'Provider Cloud → Local PC'}
                      </span>
                    </span>
                  </div>

                  <div className="text-[0.75rem] text-[var(--text-muted)] flex flex-wrap items-center gap-x-3 gap-y-1">
                    {req.requestedByEmail && (
                      <span>
                        {isBn ? 'আবেদনকারী:' : 'Requested by:'}{' '}
                        <strong className="font-medium text-[var(--text-secondary)]">
                          {req.requestedByName || req.requestedByEmail}
                        </strong>{' '}
                        ({req.requestedByEmail})
                      </span>
                    )}
                    <span className="tabular-nums">
                      {new Date(req.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>

                <RequestStatusBadge status={req.status} isBn={isBn} />
              </div>

              {/* Message / Reason Box */}
              {req.reason && (
                <div className="p-3 rounded-lg bg-[var(--bg-secondary)]/60 border border-[var(--border)] text-[0.8125rem] text-[var(--text-primary)] flex items-start gap-2">
                  <MessageSquare size={14} className="text-[var(--text-muted)] shrink-0 mt-0.5" />
                  <p className="m-0 leading-relaxed">{req.reason}</p>
                </div>
              )}

              {/* Data Footprint Preview */}
              <div className="flex flex-wrap items-center gap-3 text-[0.75rem] text-[var(--text-secondary)] p-3 rounded-lg bg-[var(--bg-secondary)]/40 border border-[var(--border)] tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <HardDrive size={14} className="text-[var(--brand)]" />
                  {isToCloud
                    ? req.hasStagedSnapshot
                      ? isBn
                        ? 'স্টেজড লোকাল স্ন্যাপশট সংযুক্ত:'
                        : 'Staged Local PC Snapshot:'
                      : isBn
                        ? 'কোনো লোকাল স্ন্যাপশট নেই'
                        : 'No staged snapshot'
                    : isBn
                      ? 'বর্তমান প্রোভাইডার ক্লাউড ডাটা:'
                      : 'Provider Cloud Data:'}
                </span>

                {counts && (
                  <>
                    <span>
                      {counts.students ?? 0} {isBn ? 'শিক্ষার্থী' : 'students'}
                    </span>
                    <span>•</span>
                    <span>
                      {counts.teachers ?? 0} {isBn ? 'শিক্ষক' : 'teachers'}
                    </span>
                    <span>•</span>
                    <span>
                      {counts.notices ?? 0} {isBn ? 'নোটিশ' : 'notices'}
                    </span>
                    {(counts.mediaCount !== undefined || counts.storageBytes !== undefined) && (
                      <>
                        <span>•</span>
                        <span>
                          {counts.mediaCount ?? 0} {isBn ? 'টি ছবি/ফাইল' : 'media'} (
                          {formatStorageBytes(counts.storageBytes)})
                        </span>
                      </>
                    )}
                  </>
                )}

                {req.status === 'completed' && !isToCloud && req.cleanupSummary && (
                  <span className="ml-auto font-medium text-emerald-600 dark:text-emerald-400">
                    {isBn
                      ? `ক্লাউড ফ্রি: ${formatStorageBytes(req.cleanupSummary.freedBytes)} ও ${req.cleanupSummary.deletedMediaCount ?? 0} ফাইল পরিষ্কার`
                      : `Freed ${formatStorageBytes(req.cleanupSummary.freedBytes)} (${req.cleanupSummary.deletedMediaCount ?? 0} R2 files cleaned)`}
                  </span>
                )}
              </div>

              {req.reviewNote && (
                <div className="text-[0.75rem] text-[var(--text-muted)]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {isBn ? 'সুপার অ্যাডমিন নোট:' : 'Review note:'}
                  </span>{' '}
                  {req.reviewNote}
                </div>
              )}

              {/* Actions Footer */}
              {(isPending || isAwaitingPull) && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--border)]">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onOpenReject(req)}
                    className="h-8 px-3.5 rounded-lg border border-red-500/25 bg-red-500/8 hover:bg-red-500/15 text-red-600 dark:text-red-400 text-[0.75rem] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <XCircle size={14} />
                    {isBn ? 'বাতিল করুন' : 'Reject'}
                  </button>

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
                      className="h-8 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-secondary)]/80 text-[var(--text-primary)] text-[0.75rem] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Download size={14} />
                      {isBn ? 'ZIP ডাউনলোড ও ক্লাউড ফ্রি' : 'Download ZIP & Purge Cloud'}
                    </button>
                  )}

                  {isPending && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onApprove(req)}
                      className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white border-none text-[0.75rem] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={14} />
                      )}
                      {isToCloud
                        ? isBn
                          ? 'অনুমোদন ও ক্লাউডে সংরক্ষণ'
                          : 'Approve & Migrate to Cloud'
                        : isBn
                          ? 'লোকাল পিসি অনুমোদন'
                          : 'Approve Switch to Local PC'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
})

function RequestStatusBadge({ status, isBn }: { status: string; isBn: boolean }) {
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        {isBn ? 'সম্পন্ন' : 'Completed'}
      </span>
    )
  }
  if (status === 'approved_awaiting_local_pull') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 shrink-0">
        <Laptop size={11} />
        {isBn ? 'অনুমোদিত · পিসি ডাউনলোড বাকি' : 'Approved · Awaiting PC Pull'}
      </span>
    )
  }
  if (status === 'rejected' || status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 shrink-0">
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
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
      <Clock size={11} />
      {isBn ? 'অপেক্ষমাণ' : 'Pending'}
    </span>
  )
}
