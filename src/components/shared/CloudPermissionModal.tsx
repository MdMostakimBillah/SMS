import React, { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Cloud,
  FolderSync,
  HardDrive,
  Laptop,
  Loader2,
  Lock,
  Send,
  ShieldAlert,
} from 'lucide-react'
import { PortalModalShell } from './PortalModalShell'
import {
  storageRequestsApi,
  type StorageSummaryCounts,
  type StorageSwitchRequestRecord,
} from '@/lib/api'
import { collectFullLocalSnapshot } from '@/lib/storageMigration'
import { useVault } from '@/hooks/useVault'
import { vaultConnectFolder } from '@/lib/vault/vault'

interface CloudPermissionModalProps {
  isOpen: boolean
  onClose: () => void
  isBn: boolean
  schoolName?: string
  schoolSlug?: string
  direction?: 'to_cloud' | 'to_local'
  providerBytes?: number
  providerMediaCount?: number
  activeRequest?: StorageSwitchRequestRecord | null
  onSubmitted?: (request: StorageSwitchRequestRecord) => void
}

function formatBytesShort(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

/**
 * Interactive request modal sent to Super Admin for switching storage between
 * Local PC and Provider Cloud, including live snapshot staging or Vault preparation.
 */
export const CloudPermissionModal: React.FC<CloudPermissionModalProps> = ({
  isOpen,
  onClose,
  isBn,
  schoolName,
  schoolSlug,
  direction = 'to_cloud',
  providerBytes = 0,
  providerMediaCount = 0,
  activeRequest,
  onSubmitted,
}) => {
  const vault = useVault()
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submittedReq, setSubmittedReq] = useState<StorageSwitchRequestRecord | null>(null)
  const [localPreview, setLocalPreview] = useState<StorageSummaryCounts | null>(null)

  const isToCloud = direction === 'to_cloud'

  useEffect(() => {
    if (!isOpen) return
    setError(null)
    setSubmittedReq(null)
    setReason('')
    if (isToCloud) {
      collectFullLocalSnapshot(schoolSlug)
        .then((res) => setLocalPreview(res.localSummary))
        .catch(() => setLocalPreview(null))
    }
  }, [isOpen, isToCloud, schoolSlug])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      if (isToCloud) {
        const snapshot = await collectFullLocalSnapshot(schoolSlug)
        const res = await storageRequestsApi.create({
          toMode: 'cloud',
          reason: reason.trim() || undefined,
          localSummary: snapshot.localSummary,
          stagedSnapshot: snapshot.stagedSnapshot,
        })
        setSubmittedReq(res.request)
        onSubmitted?.(res.request)
      } else {
        const res = await storageRequestsApi.create({
          toMode: 'local_computer',
          reason: reason.trim() || undefined,
          folderName: vault.folderName || undefined,
        })
        setSubmittedReq(res.request)
        onSubmitted?.(res.request)
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isBn
            ? 'অনুরোধ পাঠাতে ব্যর্থ হয়েছে।'
            : 'Failed to send request to Super Admin.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  const title = isToCloud
    ? isBn
      ? 'প্রোভাইডার ক্লাউডে পরিবর্তনের অনুরোধ'
      : 'Request Switch to Provider Cloud'
    : isBn
      ? 'লোকাল পিসি স্টোরেজে পরিবর্তনের অনুরোধ'
      : 'Request Switch to Local PC Storage'

  const subtitle = isToCloud
    ? isBn
      ? 'সুপার অ্যাডমিনের অনুমোদনের পর সকল লোকাল ডাটা ক্লাউডে সংরক্ষিত হবে'
      : 'Super Admin approval migrates all Local PC records to Provider Cloud'
    : isBn
      ? 'অনুমোদনের পর সব ডাটা পিসিতে ডাউনলোড হবে এবং ক্লাউড সম্পূর্ণ খালি করা হবে'
      : 'Approved requests transfer all data to your PC and clean Provider Cloud'

  return (
    <PortalModalShell
      open={isOpen}
      title={title}
      subtitle={subtitle}
      icon={
        isToCloud ? (
          <Cloud size={18} className="text-[var(--brand)]" />
        ) : (
          <Laptop size={18} className="text-amber-500" />
        )
      }
      iconBgClass={
        isToCloud
          ? 'bg-[var(--brand)]/10 border-[var(--brand)]/20'
          : 'bg-amber-500/10 border-amber-500/20'
      }
      accentColor={isToCloud ? 'var(--brand)' : '#f59e0b'}
      titleId="storage-switch-request-modal-title"
      onClose={onClose}
      closeLabel={isBn ? 'বন্ধ করুন' : 'Close dialog'}
      maxWidthClass="max-w-lg"
    >
      {submittedReq || (activeRequest && activeRequest.status === 'pending') ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 flex items-start gap-3">
            <CheckCircle2 size={18} className="shrink-0 mt-0.5 text-emerald-500" />
            <div className="space-y-1 text-[0.8125rem]">
              <div className="font-semibold">
                {isBn
                  ? 'অনুরোধ সুপার অ্যাডমিনের কাছে পাঠানো হয়েছে!'
                  : 'Request Sent to Super Admin!'}
              </div>
              <p className="m-0 text-[0.75rem] opacity-90 leading-relaxed">
                {isBn
                  ? 'সুপার অ্যাডমিনের ইনবক্স ও নোটিফিকেশনে একটি বার্তা পাঠানো হয়েছে। অনুমোদন পেলেই পরবর্তী ধাপ সক্রিয় হবে।'
                  : 'A notification message has been delivered to Super Admin. Your transition will proceed as soon as Super Admin approves.'}
              </p>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-5 rounded-lg bg-[var(--brand)] text-white text-[0.8125rem] font-medium border-none cursor-pointer"
            >
              {isBn ? 'ঠিক আছে' : 'Done'}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-500 text-[0.75rem]">
              {error}
            </div>
          )}

          {/* Policy & Data Overview */}
          <div className="p-3.5 rounded-xl border border-blue-500/25 bg-blue-500/8 text-[var(--text-secondary)] text-[0.75rem] flex items-start gap-2.5">
            <ShieldAlert size={17} className="text-blue-500 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Lock size={13} className="text-amber-500" />
                {isBn ? 'সুপার অ্যাডমিন অনুমোদন আবশ্যক' : 'Super Admin Approval Required'}
              </div>
              <p className="m-0 leading-relaxed text-[var(--text-muted)]">
                {isToCloud
                  ? isBn
                    ? `"${schoolName || 'আপনার প্রতিষ্ঠান'}"-এর লোকাল ডাটা স্ন্যাপশট অনুরোধের সাথে যুক্ত হবে। সুপার অ্যাডমিন অনুমোদন করলে সব তথ্য প্রোভাইডার ক্লাউড (PostgreSQL + R2)-এ সংরক্ষিত হবে।`
                    : `Your current Local PC records will be securely staged with this request. Once Super Admin approves, "${schoolName || 'your institution'}" will migrate directly to Provider Cloud.`
                  : isBn
                    ? `সুপার অ্যাডমিন অনুমোদন করলে আপনার সকল ডাটা ও ছবি লোকাল পিসিতে ডাউনলোড হবে এবং প্রোভাইডার ক্লাউডের সব তথ্য ও ফাইল মুছে স্টোরেজ ফ্রি করা হবে।`
                    : `After Super Admin approves, all database records and cloud files will download to your Local PC, and Provider Cloud storage for "${schoolName || 'this school'}" will be cleaned and freed.`}
              </p>
            </div>
          </div>

          {/* Live Data Volume Preview */}
          {isToCloud && localPreview ? (
            <div className="p-3 rounded-xl bg-[var(--bg-secondary)]/70 border border-[var(--border)] space-y-2">
              <div className="text-[0.75rem] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                <HardDrive size={14} className="text-[var(--brand)]" />
                {isBn ? 'ক্লাউডে পাঠানোর জন্য প্রস্তুত লোকাল ডাটা' : 'Local PC Data Staged for Cloud Upload'}
              </div>
              <div className="grid grid-cols-4 gap-2 text-center text-[0.75rem]">
                <div className="p-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)]">
                  <div className="font-semibold text-[var(--text-primary)] tabular-nums">
                    {localPreview.students ?? 0}
                  </div>
                  <div className="text-[0.625rem] text-[var(--text-muted)]">
                    {isBn ? 'শিক্ষার্থী' : 'Students'}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)]">
                  <div className="font-semibold text-[var(--text-primary)] tabular-nums">
                    {localPreview.teachers ?? 0}
                  </div>
                  <div className="text-[0.625rem] text-[var(--text-muted)]">
                    {isBn ? 'শিক্ষক' : 'Teachers'}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)]">
                  <div className="font-semibold text-[var(--text-primary)] tabular-nums">
                    {localPreview.classes ?? 0}
                  </div>
                  <div className="text-[0.625rem] text-[var(--text-muted)]">
                    {isBn ? 'শ্রেণি' : 'Classes'}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)]">
                  <div className="font-semibold text-[var(--text-primary)] tabular-nums">
                    {localPreview.mediaCount ?? 0}
                  </div>
                  <div className="text-[0.625rem] text-[var(--text-muted)]">
                    {isBn ? 'ছবি/মিডিয়া' : 'Images'}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            !isToCloud && (
              <div className="p-3 rounded-xl bg-[var(--bg-secondary)]/70 border border-[var(--border)] space-y-2.5">
                <div className="flex items-center justify-between text-[0.75rem]">
                  <span className="font-medium text-[var(--text-primary)]">
                    {isBn ? 'প্রোভাইডার ক্লাউড থেকে ফ্রি হবে:' : 'Provider Cloud Space to Free:'}
                  </span>
                  <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatBytesShort(providerBytes)} ({providerMediaCount}{' '}
                    {isBn ? 'টি ফাইল' : 'files'})
                  </span>
                </div>

                {vault.supported && (
                  <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
                    <div className="text-[0.75rem] text-[var(--text-muted)] truncate">
                      {vault.connected ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                          {isBn
                            ? `ফোল্ডার সংযুক্ত: ${vault.folderName}`
                            : `Local folder ready: ${vault.folderName}`}
                        </span>
                      ) : (
                        <span>
                          {isBn
                            ? 'ঐচ্ছিক: এখনই পিসি ফোল্ডার বাছাই করুন'
                            : 'Optional: Select destination PC folder now'}
                        </span>
                      )}
                    </div>
                    {!vault.connected && (
                      <button
                        type="button"
                        onClick={() => void vaultConnectFolder()}
                        disabled={vault.busy}
                        className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] hover:bg-[var(--bg-secondary)] text-[0.75rem] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <FolderSync size={13} />
                        {isBn ? 'ফোল্ডার বাছাই' : 'Choose Folder'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          )}

          {/* Optional Reason / Note */}
          <div>
            <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
              {isBn ? 'সুপার অ্যাডমিনের জন্য বার্তা (ঐচ্ছিক)' : 'Note for Super Admin (Optional)'}
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isToCloud
                  ? isBn
                    ? 'যেমন: সকল ক্যাম্পাস থেকে অ্যাক্সেসের জন্য ক্লাউডে যেতে চাই...'
                    : 'e.g. Upgrading to multi-campus access via Provider Cloud...'
                  : isBn
                    ? 'যেমন: অফলাইনে পিসিতে সকল ডাটা সংরক্ষণ করতে চাই...'
                    : 'e.g. Moving institution database to local office PC...'
              }
              className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] resize-none"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[var(--border)] bg-transparent text-[var(--text-secondary)] text-[0.8125rem] font-medium cursor-pointer hover:bg-[var(--bg-secondary)]"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-5 rounded-lg bg-[var(--brand)] hover:opacity-95 text-white border-none text-[0.8125rem] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Send size={14} />
              )}
              {submitting
                ? isBn
                  ? 'পাঠানো হচ্ছে...'
                  : 'Sending...'
                : isToCloud
                  ? isBn
                    ? 'অনুরোধ ও ডাটা পাঠান'
                    : 'Send Cloud Request'
                  : isBn
                    ? 'সুপার অ্যাডমিনকে অনুরোধ পাঠান'
                    : 'Send Local PC Request'}
            </button>
          </div>
        </form>
      )}
    </PortalModalShell>
  )
}
