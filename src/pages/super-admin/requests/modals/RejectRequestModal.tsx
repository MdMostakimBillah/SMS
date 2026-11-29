import React from 'react'
import { XCircle } from 'lucide-react'
import type { StorageSwitchRequestRecord } from '@/lib/api'
import { PortalModalShell } from '@/components/shared/PortalModalShell'

interface RejectRequestModalProps {
  request: StorageSwitchRequestRecord | null
  isBn: boolean
  reason: string
  busy: boolean
  onReasonChange: (value: string) => void
  onConfirm: (e: React.FormEvent) => void
  onClose: () => void
}

const PRESETS = [
  {
    en: 'Please create a full local backup before switching storage mode.',
    bn: 'স্টোরেজ পরিবর্তনের আগে অনুগ্রহ করে সম্পূর্ণ ব্যাকআপ নিন।',
  },
  {
    en: 'Current package tier does not match requested storage mode.',
    bn: 'বর্তমান প্যাকেজটি নির্বাচিত স্টোরেজ মোডের সাথে সামঞ্জস্যপূর্ণ নয়।',
  },
  {
    en: 'Incomplete institution verification or snapshot missing.',
    bn: 'প্রতিষ্ঠানের তথ্য বা লোকাল স্ন্যাপশট অসম্পূর্ণ।',
  },
]

export const RejectRequestModal = React.memo(function RejectRequestModal({
  request,
  isBn,
  reason,
  busy,
  onReasonChange,
  onConfirm,
  onClose,
}: RejectRequestModalProps) {
  return (
    <PortalModalShell
      open={Boolean(request)}
      title={isBn ? 'স্টোরেজ অনুরোধ বাতিল করুন' : 'Reject Storage Switch Request'}
      subtitle={request?.schoolName}
      icon={<XCircle size={18} className="text-red-500" />}
      iconBgClass="bg-red-500/10 border-red-500/20"
      accentColor="#dc2626"
      titleId="reject-storage-request-title"
      onClose={onClose}
      closeLabel={isBn ? 'বন্ধ করুন' : 'Close dialog'}
      maxWidthClass="max-w-md"
    >
      {request && (
        <form onSubmit={onConfirm} className="space-y-4">
          <div className="space-y-1.5">
            {PRESETS.map((p) => {
              const text = isBn ? p.bn : p.en
              return (
                <button
                  key={p.en}
                  type="button"
                  onClick={() => onReasonChange(text)}
                  className={`w-full text-left px-3 py-2 rounded-lg border text-[0.75rem] cursor-pointer transition-colors ${
                    reason === text
                      ? 'bg-red-500/10 border-red-500/40 text-red-600 dark:text-red-400 font-medium'
                      : 'bg-[var(--bg-secondary)]/50 border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                  }`}
                >
                  {text}
                </button>
              )
            })}
          </div>

          <div>
            <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
              {isBn ? 'বাতিলের কারণ' : 'Explanation for Institution'}
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => onReasonChange(e.target.value)}
              placeholder={
                isBn ? 'প্রশাসনিক কারণ লিখুন...' : 'Enter rejection reason for school admin...'
              }
              className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-red-500 resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[var(--border)] bg-transparent text-[var(--text-secondary)] text-[0.8125rem] font-medium cursor-pointer"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-5 rounded-lg bg-red-600 hover:bg-red-700 text-white border-none text-[0.8125rem] font-medium cursor-pointer disabled:opacity-50"
            >
              {isBn ? 'নিশ্চিত করুন' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      )}
    </PortalModalShell>
  )
})
