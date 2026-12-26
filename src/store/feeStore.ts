import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createNamespacedStorage, registerStoreReset, registerStoreLoad, getSlug } from '@/lib/storage'
import { markExplicitUserDelete, isRecentExplicitDelete } from '@/lib/vault/bridge'
import { isLocalComputerMode } from '@/lib/storageMode'
import { feesApi } from '@/lib/api'
import { useNotificationStore, notificationId } from './notificationStore'

export interface FeeCategory {
  id: string
  name: string
  nameBn: string
  description: string
  descriptionBn: string
  type: 'monthly' | 'onetime'
  isActive: boolean
  createdAt: string
}

export interface FeeStructure {
  id: string
  name: string
  nameBn: string
  class: string
  section?: string
  academicYear: string
  amount: number
  description: string
  descriptionBn: string
  isActive: boolean
  type: 'monthly' | 'onetime'
  categoryId?: string
  studentId?: string
  applicableMonths?: number[]
  createdAt: string
}

export interface FeePayment {
  id: string
  studentId: string
  feeStructureId: string
  amount: number
  discount: number
  paidAt: string
  method: 'cash' | 'bank' | 'mobile' | 'other'
  reference: string
  note: string
  collectedBy: string
  createdAt: string
  batchId?: string
  forMonth?: string
  receiptNo?: string
}

export interface OnlinePaymentRequest {
  id: string
  studentId: string
  studentName?: string
  studentRoll?: string
  studentClass?: string
  feeStructureId: string
  feeTitle: string
  feeTitleBn?: string
  amount: number
  method: 'bkash' | 'nagad' | 'rocket' | 'bank'
  phone: string
  trxId: string
  status: 'pending' | 'approved' | 'rejected'
  submittedAt: string
  reviewedAt?: string
  reviewedBy?: string
  rejectionReason?: string
  receiptNo?: string
}

export function formatReceiptNo(num: number): string {
  return String(num).padStart(6, '0')
}

export function parseReceiptNumber(receiptNo?: string): number | null {
  if (!receiptNo) return null
  const clean = String(receiptNo).trim()
  if (/^\d+$/.test(clean)) {
    const n = parseInt(clean, 10)
    return isNaN(n) ? null : n
  }
  const match = clean.match(/(\d+)/)
  if (match) {
    const n = parseInt(match[1], 10)
    return isNaN(n) ? null : n
  }
  return null
}

export function getNextReceiptNo(payments: FeePayment[]): string {
  let max = 0
  for (const p of payments) {
    const n = parseReceiptNumber(p.receiptNo)
    if (n !== null && n > max) max = n
  }
  return formatReceiptNo(max + 1)
}

export function ensureReceiptNumbers(payments: FeePayment[]): FeePayment[] {
  let needsUpdate = false
  for (const p of payments) {
    if (!p.receiptNo) {
      needsUpdate = true
      break
    }
  }
  if (!needsUpdate) return payments

  let max = 0
  for (const p of payments) {
    const n = parseReceiptNumber(p.receiptNo)
    if (n !== null && n > max) max = n
  }

  const batchMap = new Map<string, string>()
  return payments.map((p) => {
    if (p.receiptNo) return p
    const key = p.batchId || `${p.studentId}__${p.paidAt}__${p.method}`
    if (!batchMap.has(key)) {
      max += 1
      batchMap.set(key, formatReceiptNo(max))
    }
    return {
      ...p,
      receiptNo: batchMap.get(key)!,
    }
  })
}

export interface FeeWaiver {
  id: string
  studentId: string
  feeStructureId: string
  amount: number
  reason: string
  reasonBn: string
  approvedBy: string
  createdAt: string
  forMonth?: string
}

export interface WaiverCategory {
  id: string
  name: string
  nameBn: string
  description: string
  descriptionBn: string
  isActive: boolean
  createdAt: string
}

export interface WaiverEntry {
  id: string
  categoryId: string
  studentId: string
  feeStructureId: string
  mode: 'amount' | 'percent'
  value: number
  months: number[]
  reason: string
  reasonBn: string
  notes?: string
  approvedBy: string
  createdAt: string
}

export interface StudentWaiver {
  id: string
  studentId: string
  waiverCategoryId: string
  feeStructureId: string
  mode: 'amount' | 'percent'
  value: number
  academicYear: string
  isActive: boolean
  reason: string
  reasonBn: string
  notes?: string
  approvedBy: string
  createdAt: string
}

export interface FeeDue {
  studentId: string
  studentName: string
  studentNameBn: string
  class: string
  section: string
  roll: string
  photo: string
  feeStructureId: string
  feeName: string
  feeNameBn: string
  totalAmount: number
  paidAmount: number
  waivedAmount: number
  dueAmount: number
  isActive: boolean
  inactiveAt?: string
  inactiveReason?: string
  forMonth?: string
}

interface StudentInfo {
  id: string
  nameEn: string
  nameBn: string
  class: string
  section: string
  roll: string
  photo: string
  active?: boolean
  inactiveAt?: string
  inactiveReason?: string
}

interface FeeState {
  structures: FeeStructure[]
  payments: FeePayment[]
  feeCategories: FeeCategory[]
  waiverCategories: WaiverCategory[]
  waiverEntries: WaiverEntry[]
  studentWaivers: StudentWaiver[]
  onlinePaymentRequests: OnlinePaymentRequest[]

  addOnlinePaymentRequest: (req: OnlinePaymentRequest) => void
  approveOnlinePaymentRequest: (id: string, reviewedBy?: string) => FeePayment | null
  rejectOnlinePaymentRequest: (id: string, reason?: string, reviewedBy?: string) => void

  addFeeCategory: (c: FeeCategory) => void
  updateFeeCategory: (id: string, data: Partial<FeeCategory>) => void
  deleteFeeCategory: (id: string) => void
  toggleFeeCategoryActive: (id: string) => void

  addStructure: (s: FeeStructure) => void
  updateStructure: (id: string, data: Partial<FeeStructure>) => void
  deleteStructure: (id: string) => void
  toggleStructureActive: (id: string) => void
  bulkAddStructures: (structures: FeeStructure[]) => void

  addPayment: (p: FeePayment) => void
  addPaymentsBatch: (payments: FeePayment[]) => Promise<{ receiptNo: string; payments: FeePayment[] }>
  deletePayment: (id: string) => void
  deletePaymentsBatch: (ids: string[]) => Promise<void>

  addWaiverCategory: (c: WaiverCategory) => void
  updateWaiverCategory: (id: string, data: Partial<WaiverCategory>) => void
  deleteWaiverCategory: (id: string) => void
  toggleWaiverCategoryActive: (id: string) => void

  addWaiverEntry: (e: WaiverEntry) => void
  addWaiverEntries: (entries: WaiverEntry[]) => void
  updateWaiverEntry: (id: string, data: Partial<WaiverEntry>) => void
  deleteWaiverEntry: (id: string) => void
  deleteWaiverEntriesByCategory: (categoryId: string) => void

  addStudentWaiver: (w: StudentWaiver) => void
  updateStudentWaiver: (id: string, data: Partial<StudentWaiver>) => void
  deleteStudentWaiver: (id: string) => void
  toggleStudentWaiverActive: (id: string) => void

  generateWaivers: (students?: StudentInfo[]) => FeeWaiver[]
  calculateDues: (students: StudentInfo[], classId?: string, sectionId?: string, onlyInactive?: boolean) => FeeDue[]
  getStudentPayments: (studentId: string) => FeePayment[]
  getPaymentsByStructure: (structureId: string) => FeePayment[]
  getCollectionSummary: (students?: StudentInfo[]) => {
    totalCollected: number
    totalPending: number
    totalOverdue: number
    totalWaived: number
    collectedThisMonth: number
    paymentCount: number
  }
  getClassWiseSummary: (students: StudentInfo[]) => { className: string; section: string; totalDue: number; totalPaid: number; studentCount: number }[]

  serverSynced: boolean
  syncing: boolean
  syncError: string | null
  syncFromServer: (slugOrId?: string) => Promise<void>
  syncToServer: () => Promise<void>
}

function computeWaiverAmount(entry: WaiverEntry, feeAmount: number): number {
  if (entry.mode === 'percent') {
    return Math.round(feeAmount * entry.value / 100)
  }
  return entry.value
}

let serverSyncTimer: any = null
let feeSyncPromise: Promise<void> | null = null
let lastFeeSyncAt = 0
const FEE_SYNC_MIN_INTERVAL_MS = 2000

/**
 * Syncs structural fee configurations, categories, waivers, and online payment requests
 * without overwriting the high-concurrency `payments` ledger.
 */
function queueServerSync(get: () => FeeState) {
  try {
    if (isLocalComputerMode()) return
    const state = get()
    if (!state.serverSynced && state.structures.length === 0 && state.feeCategories.length === 0) {
      return
    }
    if (serverSyncTimer) clearTimeout(serverSyncTimer)
    serverSyncTimer = setTimeout(async () => {
      try {
        const s = get()
        if (
          s.structures.length === 0 &&
          s.feeCategories.length === 0 &&
          s.waiverCategories.length === 0 &&
          s.waiverEntries.length === 0 &&
          s.studentWaivers.length === 0 &&
          (s.onlinePaymentRequests || []).length === 0 &&
          !isRecentExplicitDelete()
        ) {
          return
        }
        await feesApi.update({
          structures: s.structures,
          feeCategories: s.feeCategories,
          waiverCategories: s.waiverCategories,
          waiverEntries: s.waiverEntries,
          studentWaivers: s.studentWaivers,
          onlinePaymentRequests: s.onlinePaymentRequests,
        })
      } catch {
        // Warning only
      }
    }, 400)
  } catch {
    /* ignore */
  }
}

function onStateMutated(get: () => FeeState) {
  queueServerSync(get)
}

export const useFeeStore = create<FeeState>()(
  persist(
    (set, get) => ({
      structures: [],
      payments: [],
      feeCategories: [],
      waiverCategories: [],
      waiverEntries: [],
      studentWaivers: [],
      onlinePaymentRequests: [],
      serverSynced: false,
      syncing: false,
      syncError: null,

      addFeeCategory: (c) => {
        set((state) => ({ feeCategories: [...state.feeCategories, c] }))
        onStateMutated(get)
      },

      updateFeeCategory: (id, data) => {
        set((state) => ({
          feeCategories: state.feeCategories.map((c) => (c.id === id ? { ...c, ...data } : c)),
        }))
        onStateMutated(get)
      },

      deleteFeeCategory: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          feeCategories: state.feeCategories.filter((c) => c.id !== id),
          structures: state.structures.map((s) => (s.categoryId === id ? { ...s, categoryId: undefined } : s)),
        }))
        onStateMutated(get)
      },

      toggleFeeCategoryActive: (id) => {
        set((state) => ({
          feeCategories: state.feeCategories.map((c) => (c.id === id ? { ...c, isActive: !c.isActive } : c)),
        }))
        onStateMutated(get)
      },

      addStructure: (s) => {
        set((state) => ({ structures: [...state.structures, s] }))
        onStateMutated(get)
      },

      updateStructure: (id, data) => {
        set((state) => ({
          structures: state.structures.map((s) => (s.id === id ? { ...s, ...data } : s)),
        }))
        onStateMutated(get)
      },

      deleteStructure: (id) => {
        markExplicitUserDelete()
        const deletedPaymentIds = get()
          .payments.filter((p) => p.feeStructureId === id)
          .map((p) => p.id)
        set((state) => ({
          structures: state.structures.filter((s) => s.id !== id),
          payments: state.payments.filter((p) => p.feeStructureId !== id),
          waiverEntries: state.waiverEntries.filter((e) => e.feeStructureId !== id),
        }))
        onStateMutated(get)
        if (deletedPaymentIds.length > 0 && !isLocalComputerMode()) {
          void feesApi.deletePaymentsBatch(deletedPaymentIds).catch(() => {})
        }
      },

      toggleStructureActive: (id) => {
        set((state) => ({
          structures: state.structures.map((s) => (s.id === id ? { ...s, isActive: !s.isActive } : s)),
        }))
        onStateMutated(get)
      },

      bulkAddStructures: (newStructures) => {
        set((state) => ({ structures: [...state.structures, ...newStructures] }))
        onStateMutated(get)
      },

      addPaymentsBatch: async (items) => {
        if (!items || items.length === 0) {
          return { receiptNo: getNextReceiptNo(get().payments), payments: [] }
        }
        const fallbackReceiptNo = items[0].receiptNo || getNextReceiptNo(get().payments)
        const prepared = items.map((p) => ({
          ...p,
          receiptNo: p.receiptNo || fallbackReceiptNo,
        }))

        set((state) => ({ payments: [...state.payments, ...prepared] }))

        if (isLocalComputerMode()) {
          return { receiptNo: fallbackReceiptNo, payments: prepared }
        }

        try {
          const res = await feesApi.createPaymentsBatch(prepared)
          const serverReceiptNo = res?.receiptNo || fallbackReceiptNo
          const serverPayments = Array.isArray(res?.payments) && res.payments.length > 0 ? res.payments : null
          if (serverPayments || serverReceiptNo !== fallbackReceiptNo) {
            const byId = new Map<string, FeePayment>((serverPayments || []).map((sp) => [sp.id, sp]))
            const sentIds = new Set(prepared.map((p) => p.id))
            set((state) => ({
              payments: state.payments.map((p) => {
                const updated = byId.get(p.id)
                if (updated) return updated
                if (sentIds.has(p.id)) return { ...p, receiptNo: serverReceiptNo }
                return p
              }),
            }))
          }
          return {
            receiptNo: serverReceiptNo,
            payments: serverPayments || prepared.map((p) => ({ ...p, receiptNo: serverReceiptNo })),
          }
        } catch {
          return { receiptNo: fallbackReceiptNo, payments: prepared }
        }
      },

      addPayment: (p) => {
        void get().addPaymentsBatch([p])
      },

      deletePaymentsBatch: async (ids) => {
        if (!ids || ids.length === 0) return
        markExplicitUserDelete()
        const idSet = new Set(ids)
        set((state) => ({
          payments: state.payments.filter((p) => !idSet.has(p.id)),
        }))
        if (!isLocalComputerMode()) {
          try {
            await feesApi.deletePaymentsBatch(ids)
          } catch {
            // Warning only
          }
        }
      },

      deletePayment: (id) => {
        void get().deletePaymentsBatch([id])
      },

      addOnlinePaymentRequest: (req) => {
        set((state) => ({
          onlinePaymentRequests: [req, ...(state.onlinePaymentRequests || []).filter((r) => r.id !== req.id)],
        }))
        onStateMutated(get)
      },

      approveOnlinePaymentRequest: (id, reviewedBy = 'Institution Finance') => {
        const state = get()
        const req = (state.onlinePaymentRequests || []).find((r) => r.id === id)
        if (!req) return null

        const reviewedAt = new Date().toISOString()
        const receiptNo = getNextReceiptNo(state.payments)

        const payment: FeePayment = {
          id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          studentId: req.studentId,
          feeStructureId: req.feeStructureId,
          amount: req.amount,
          discount: 0,
          paidAt: reviewedAt.split('T')[0],
          method: req.method === 'bank' ? 'bank' : 'mobile',
          reference: req.trxId,
          note: `Online Payment Approved (${req.method.toUpperCase()}) - ${req.feeTitle}`,
          collectedBy: reviewedBy,
          createdAt: reviewedAt,
          receiptNo,
        }

        const updatedRequests = (state.onlinePaymentRequests || []).map((r) =>
          r.id === id ? { ...r, status: 'approved' as const, reviewedAt, reviewedBy, receiptNo } : r
        )

        set((s) => ({
          onlinePaymentRequests: updatedRequests,
          payments: [...s.payments, payment],
        }))
        onStateMutated(get)
        if (!isLocalComputerMode()) {
          void feesApi.createPaymentsBatch([payment]).catch(() => {})
        }

        // Update child portal fee in localStorage if present
        try {
          const childKey = `edutech_parent_portal_fees_${req.studentId}`
          const raw = localStorage.getItem(childKey)
          if (raw) {
            const fees = JSON.parse(raw)
            if (Array.isArray(fees)) {
              const updated = fees.map((f: any) =>
                (f.id === req.feeStructureId || f.pendingRequestId === req.id)
                  ? {
                      ...f,
                      paid: (f.paid || 0) + req.amount,
                      due: Math.max(0, (f.due || req.amount) - req.amount),
                      status: (f.due || req.amount) - req.amount <= 0 ? 'paid' : 'partial',
                      pendingRequestId: undefined,
                      pendingTrxId: undefined,
                      pendingMethod: undefined,
                      pendingDate: undefined,
                    }
                  : f
              )
              localStorage.setItem(childKey, JSON.stringify(updated))
            }
          }
        } catch { /* ignore */ }

        // Dispatch real-time approval notification to parents and institution
        try {
          const notifStore = useNotificationStore.getState()
          notifStore.addNotification({
            id: notificationId(),
            title: `Online Fee Payment Approved (৳${req.amount.toLocaleString()})`,
            titleBn: `অনলাইন ফি পরিশোধ অনুমোদিত (৳${req.amount.toLocaleString()})`,
            message: `Payment of ৳${req.amount.toLocaleString()} for student ${req.studentName || req.studentId} (TrxID: ${req.trxId}) has been verified and approved by ${reviewedBy}. Invoice is now PAID.`,
            messageBn: `${req.studentName || req.studentId}-এর ৳${req.amount.toLocaleString()} পেমেন্ট (TrxID: ${req.trxId}) ${reviewedBy} কর্তৃক অনুমোদিত হয়েছে। ফি সফলভাবে পরিশোধিত।`,
            type: 'success',
            category: 'billing',
            read: false,
            link: '/finance?view=payments',
            sender: reviewedBy,
            senderRole: 'institution_admin',
            broadcastToAll: true,
            targetType: 'all',
            createdAt: reviewedAt,
          })
        } catch { /* ignore */ }

        return payment
      },

      rejectOnlinePaymentRequest: (id, reason = 'Transaction ID not verified', reviewedBy = 'Institution Finance') => {
        const state = get()
        const req = (state.onlinePaymentRequests || []).find((r) => r.id === id)
        if (!req) return

        const reviewedAt = new Date().toISOString()
        const updatedRequests = (state.onlinePaymentRequests || []).map((r) =>
          r.id === id
            ? {
                ...r,
                status: 'rejected' as const,
                reviewedAt,
                reviewedBy,
                rejectionReason: reason,
              }
            : r
        )

        set({ onlinePaymentRequests: updatedRequests })
        onStateMutated(get)

        // Revert child portal fee record back to due in localStorage
        try {
          const childKey = `edutech_parent_portal_fees_${req.studentId}`
          const raw = localStorage.getItem(childKey)
          if (raw) {
            const fees = JSON.parse(raw)
            if (Array.isArray(fees)) {
              const updated = fees.map((f: any) =>
                (f.id === req.feeStructureId || f.pendingRequestId === req.id)
                  ? {
                      ...f,
                      status: f.due > 0 ? 'due' : 'paid',
                      pendingRequestId: undefined,
                      pendingTrxId: undefined,
                      pendingMethod: undefined,
                      pendingDate: undefined,
                    }
                  : f
              )
              localStorage.setItem(childKey, JSON.stringify(updated))
            }
          }
        } catch { /* ignore */ }

        // Dispatch rejection notification
        try {
          const notifStore = useNotificationStore.getState()
          notifStore.addNotification({
            id: notificationId(),
            title: `Online Fee Payment Rejected (TrxID: ${req.trxId})`,
            titleBn: `অনলাইন ফি পরিশোধ বাতিল (TrxID: ${req.trxId})`,
            message: `Payment request of ৳${req.amount.toLocaleString()} for student ${req.studentName || req.studentId} was rejected. Reason: ${reason}. Please re-check the Trx ID.`,
            messageBn: `${req.studentName || req.studentId}-এর ৳${req.amount.toLocaleString()} পেমেন্ট (TrxID: ${req.trxId}) বাতিল করা হয়েছে। কারণ: ${reason}।`,
            type: 'error',
            category: 'billing',
            read: false,
            link: '/finance?view=payments',
            sender: reviewedBy,
            senderRole: 'institution_admin',
            broadcastToAll: true,
            targetType: 'all',
            createdAt: reviewedAt,
          })
        } catch { /* ignore */ }
      },

      addWaiverCategory: (c) => {
        set((state) => ({ waiverCategories: [...state.waiverCategories, c] }))
        onStateMutated(get)
      },

      updateWaiverCategory: (id, data) => {
        set((state) => ({
          waiverCategories: state.waiverCategories.map((c) => (c.id === id ? { ...c, ...data } : c)),
        }))
        onStateMutated(get)
      },

      deleteWaiverCategory: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          waiverCategories: state.waiverCategories.filter((c) => c.id !== id),
          waiverEntries: state.waiverEntries.filter((e) => e.categoryId !== id),
        }))
        onStateMutated(get)
      },

      toggleWaiverCategoryActive: (id) => {
        set((state) => ({
          waiverCategories: state.waiverCategories.map((c) => (c.id === id ? { ...c, isActive: !c.isActive } : c)),
        }))
        onStateMutated(get)
      },

      addWaiverEntry: (e) => {
        set((state) => ({ waiverEntries: [...state.waiverEntries, e] }))
        onStateMutated(get)
      },

      addWaiverEntries: (entries) => {
        set((state) => ({ waiverEntries: [...state.waiverEntries, ...entries] }))
        onStateMutated(get)
      },

      updateWaiverEntry: (id, data) => {
        set((state) => ({
          waiverEntries: state.waiverEntries.map((e) => (e.id === id ? { ...e, ...data } : e)),
        }))
        onStateMutated(get)
      },

      deleteWaiverEntry: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          waiverEntries: state.waiverEntries.filter((e) => e.id !== id),
        }))
        onStateMutated(get)
      },

      deleteWaiverEntriesByCategory: (categoryId) => {
        markExplicitUserDelete()
        set((state) => ({
          waiverEntries: state.waiverEntries.filter((e) => e.categoryId !== categoryId),
        }))
        onStateMutated(get)
      },

      addStudentWaiver: (w) => {
        set((state) => ({ studentWaivers: [...state.studentWaivers, w] }))
        onStateMutated(get)
      },

      updateStudentWaiver: (id, data) => {
        set((state) => ({
          studentWaivers: state.studentWaivers.map((w) => (w.id === id ? { ...w, ...data } : w)),
        }))
        onStateMutated(get)
      },

      deleteStudentWaiver: (id) => {
        markExplicitUserDelete()
        set((state) => ({
          studentWaivers: state.studentWaivers.filter((w) => w.id !== id),
        }))
        onStateMutated(get)
      },

      toggleStudentWaiverActive: (id) => {
        set((state) => ({
          studentWaivers: state.studentWaivers.map((w) => (w.id === id ? { ...w, isActive: !w.isActive } : w)),
        }))
        onStateMutated(get)
      },

      syncFromServer: async (slugOrId?: string) => {
        if (isLocalComputerMode()) {
          set({ serverSynced: true, syncing: false })
          return
        }
        if (feeSyncPromise) return feeSyncPromise
        const current = get()
        if (current.serverSynced && Date.now() - lastFeeSyncAt < FEE_SYNC_MIN_INTERVAL_MS) return
        set({ syncing: true, syncError: null })

        feeSyncPromise = (async () => {
          try {
            const res = await feesApi.get(slugOrId)
            if (res) {
              const hasStructures = Array.isArray(res.structures) && res.structures.length > 0
              const hasPayments = Array.isArray(res.payments) && res.payments.length > 0
              const hasCategories = Array.isArray(res.feeCategories) && res.feeCategories.length > 0
              const hasWaivers =
                (Array.isArray(res.waiverEntries) && res.waiverEntries.length > 0) ||
                (Array.isArray(res.studentWaivers) && res.studentWaivers.length > 0)
              const hasOnlineReqs = Array.isArray(res.onlinePaymentRequests) && res.onlinePaymentRequests.length > 0
              const state = get()

              if (hasStructures || hasPayments || hasCategories || hasWaivers || hasOnlineReqs) {
                set({
                  structures: res.structures || [],
                  payments: res.payments || [],
                  feeCategories: res.feeCategories || [],
                  waiverCategories: res.waiverCategories || [],
                  waiverEntries: res.waiverEntries || [],
                  studentWaivers: res.studentWaivers || [],
                  ...(res.onlinePaymentRequests !== undefined ? { onlinePaymentRequests: res.onlinePaymentRequests } : {}),
                  serverSynced: true,
                  syncing: false,
                  syncError: null,
                })
              } else if (state.structures.length > 0 || state.payments.length > 0) {
                await feesApi.update({
                  structures: state.structures,
                  payments: state.payments,
                  feeCategories: state.feeCategories,
                  waiverCategories: state.waiverCategories,
                  waiverEntries: state.waiverEntries,
                  studentWaivers: state.studentWaivers,
                  onlinePaymentRequests: state.onlinePaymentRequests,
                  schoolId: slugOrId,
                })
                set({ serverSynced: true, syncing: false, syncError: null })
              } else {
                set({ serverSynced: true, syncing: false, syncError: null })
              }
              lastFeeSyncAt = Date.now()
            } else {
              set({ serverSynced: true, syncing: false, syncError: null })
            }
          } catch (err: any) {
            console.warn('[feeStore] syncFromServer failed:', err)
            set({ syncing: false, syncError: err?.message || 'Failed to sync fees' })
          } finally {
            feeSyncPromise = null
          }
        })()

        return feeSyncPromise
      },

      syncToServer: async () => {
        if (isLocalComputerMode()) return
        set({ syncing: true })
        try {
          const state = get()
          await feesApi.update({
            structures: state.structures,
            payments: state.payments,
            feeCategories: state.feeCategories,
            waiverCategories: state.waiverCategories,
            waiverEntries: state.waiverEntries,
            studentWaivers: state.studentWaivers,
            onlinePaymentRequests: state.onlinePaymentRequests,
          })
          set({ serverSynced: true, syncing: false, syncError: null })
        } catch (err: any) {
          console.warn('[feeStore] syncToServer failed:', err)
          set({ syncing: false, syncError: err?.message || 'Failed to push fees' })
        }
      },

      generateWaivers: (students?) => {
        const { waiverEntries, structures, studentWaivers } = get()
        const result: FeeWaiver[] = []
        const structureById = new Map<string, FeeStructure>()
        for (const s of structures) {
          structureById.set(s.id, s)
        }
        const year = new Date().getFullYear()

        for (const entry of waiverEntries) {
          const structure = structureById.get(entry.feeStructureId)
          if (!structure) continue
          const perPeriod = computeWaiverAmount(entry, structure.amount)
          if (perPeriod <= 0) continue
          if (structure.type === 'monthly') {
            for (const m of entry.months) {
              const monthKey = `${year}-${String(m + 1).padStart(2, '0')}`
              result.push({
                id: `WVR-${entry.id}-${m}`,
                studentId: entry.studentId,
                feeStructureId: entry.feeStructureId,
                amount: perPeriod,
                reason: entry.reason,
                reasonBn: entry.reasonBn,
                approvedBy: entry.approvedBy,
                createdAt: entry.createdAt,
                forMonth: monthKey,
              })
            }
          } else {
            result.push({
              id: `WVR-${entry.id}`,
              studentId: entry.studentId,
              feeStructureId: entry.feeStructureId,
              amount: perPeriod,
              reason: entry.reason,
              reasonBn: entry.reasonBn,
              approvedBy: entry.approvedBy,
              createdAt: entry.createdAt,
            })
          }
        }

        if (students && students.length > 0 && studentWaivers.length > 0) {
          const studentSet = new Set<string>(students.map((st) => st.id))
          for (const sw of studentWaivers) {
            if (!sw.isActive || !studentSet.has(sw.studentId)) continue
            const structure = structureById.get(sw.feeStructureId)
            if (!structure) continue
            const perPeriod = sw.mode === 'percent' ? Math.round(structure.amount * sw.value / 100) : Math.min(sw.value, structure.amount)
            if (perPeriod <= 0) continue
            if (structure.type === 'monthly') {
              for (let m = 0; m < 12; m++) {
                const monthKey = `${year}-${String(m + 1).padStart(2, '0')}`
                result.push({
                  id: `SWVR-${sw.id}-${structure.id}-${m}`,
                  studentId: sw.studentId,
                  feeStructureId: structure.id,
                  amount: perPeriod,
                  reason: sw.reason,
                  reasonBn: sw.reasonBn,
                  approvedBy: sw.approvedBy,
                  createdAt: sw.createdAt,
                  forMonth: monthKey,
                })
              }
            } else {
              result.push({
                id: `SWVR-${sw.id}-${structure.id}`,
                studentId: sw.studentId,
                feeStructureId: structure.id,
                amount: perPeriod,
                reason: sw.reason,
                reasonBn: sw.reasonBn,
                approvedBy: sw.approvedBy,
                createdAt: sw.createdAt,
              })
            }
          }
        }

        return result
      },

      calculateDues: (students, classId, sectionId, onlyInactive) => {
        const { structures, payments, generateWaivers } = get()
        const waivers = generateWaivers(students)
        const dues: FeeDue[] = []

        const structuresByClass = new Map<string, FeeStructure[]>()
        let hasActiveStructure = false
        for (const s of structures) {
          if (!s.isActive) continue
          if (classId && s.class !== classId) continue
          if (sectionId && s.section && s.section !== sectionId) continue
          hasActiveStructure = true
          const arr = structuresByClass.get(s.class)
          if (arr) arr.push(s)
          else structuresByClass.set(s.class, [s])
        }

        if (!hasActiveStructure) return dues

        const paidByStudentFee = new Map<string, number>()
        for (const p of payments) {
          const key = `${p.studentId}|${p.feeStructureId}`
          paidByStudentFee.set(key, (paidByStudentFee.get(key) || 0) + p.amount)
        }

        const waivedByStudentFee = new Map<string, number>()
        for (const w of waivers) {
          const key = `${w.studentId}|${w.feeStructureId}`
          waivedByStudentFee.set(key, (waivedByStudentFee.get(key) || 0) + w.amount)
        }

        for (const student of students) {
          if (onlyInactive ? student.active !== false : student.active === false) continue
          const classStructures = structuresByClass.get(student.class)
          if (!classStructures) continue

          for (const fee of classStructures) {
            if (fee.section && fee.section !== student.section) continue
            if (fee.studentId && fee.studentId !== student.id) continue
            const key = `${student.id}|${fee.id}`
            const paid = paidByStudentFee.get(key) || 0
            const waived = waivedByStudentFee.get(key) || 0
            const due = fee.amount - paid - waived

            if (due > 0) {
              dues.push({
                studentId: student.id,
                studentName: student.nameEn,
                studentNameBn: student.nameBn,
                class: student.class,
                section: student.section,
                roll: student.roll,
                photo: student.photo,
                feeStructureId: fee.id,
                feeName: fee.name,
                feeNameBn: fee.nameBn,
                totalAmount: fee.amount,
                paidAmount: paid,
                waivedAmount: waived,
                dueAmount: Math.max(0, due),
                isActive: student.active !== false,
                inactiveAt: student.inactiveAt,
                inactiveReason: student.inactiveReason,
              })
            }
          }
        }

        return dues
      },

      getStudentPayments: (studentId) => {
        return get().payments.filter((p) => p.studentId === studentId)
      },

      getPaymentsByStructure: (structureId) => {
        return get().payments.filter((p) => p.feeStructureId === structureId)
      },

      getCollectionSummary: (students?: StudentInfo[]) => {
        const { structures, payments, generateWaivers } = get()
        const waivers = generateWaivers(students)
        const now = new Date()
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0]

        let totalCollected = 0
        let collectedThisMonth = 0
        const paidByStruct = new Map<string, number>()
        for (const p of payments) {
          totalCollected += p.amount
          if (p.paidAt >= monthStart) collectedThisMonth += p.amount
          paidByStruct.set(p.feeStructureId, (paidByStruct.get(p.feeStructureId) || 0) + p.amount)
        }

        let totalWaived = 0
        const waivedByStruct = new Map<string, number>()
        for (const w of waivers) {
          totalWaived += w.amount
          waivedByStruct.set(w.feeStructureId, (waivedByStruct.get(w.feeStructureId) || 0) + w.amount)
        }

        let totalPending = 0
        for (const s of structures) {
          if (!s.isActive) continue
          const totalPaid = paidByStruct.get(s.id) || 0
          const totalWaivedForStruct = waivedByStruct.get(s.id) || 0
          const remaining = s.amount - totalPaid - totalWaivedForStruct
          if (remaining > 0) {
            totalPending += remaining
          }
        }

        return {
          totalCollected,
          totalPending,
          totalOverdue: 0,
          totalWaived,
          collectedThisMonth,
          paymentCount: payments.length,
        }
      },

      getClassWiseSummary: (students) => {
        const { structures, payments, generateWaivers } = get()
        const waivers = generateWaivers(students)
        const classMap = new Map<string, { totalDue: number; totalPaid: number; studentCount: Set<string> }>()

        const structuresByClass = new Map<string, FeeStructure[]>()
        for (const s of structures) {
          if (!s.isActive) continue
          const arr = structuresByClass.get(s.class)
          if (arr) arr.push(s)
          else structuresByClass.set(s.class, [s])
        }

        const paidByStudentFee = new Map<string, number>()
        for (const p of payments) {
          const k = `${p.studentId}|${p.feeStructureId}`
          paidByStudentFee.set(k, (paidByStudentFee.get(k) || 0) + p.amount)
        }

        const waivedByStudentFee = new Map<string, number>()
        for (const w of waivers) {
          const k = `${w.studentId}|${w.feeStructureId}`
          waivedByStudentFee.set(k, (waivedByStudentFee.get(k) || 0) + w.amount)
        }

        for (const student of students) {
          if (student.active === false) continue
          const classStructures = structuresByClass.get(student.class)
          if (!classStructures) continue

          for (const fee of classStructures) {
            if (fee.section && fee.section !== student.section) continue
            if (fee.studentId && fee.studentId !== student.id) continue
            const key = `${student.class}__${student.section || ''}`
            let entry = classMap.get(key)
            if (!entry) {
              entry = { totalDue: 0, totalPaid: 0, studentCount: new Set() }
              classMap.set(key, entry)
            }
            entry.studentCount.add(student.id)
            const sfKey = `${student.id}|${fee.id}`
            entry.totalPaid += (paidByStudentFee.get(sfKey) || 0) + (waivedByStudentFee.get(sfKey) || 0)
            entry.totalDue += fee.amount
          }
        }

        return Array.from(classMap.entries())
          .map(([key, data]) => {
            const [className, section] = key.split('__')
            return {
              className,
              section,
              totalDue: data.totalDue,
              totalPaid: data.totalPaid,
              studentCount: data.studentCount.size,
            }
          })
          .sort((a, b) => a.className.localeCompare(b.className) || a.section.localeCompare(b.section))
      },
    }),
    {
      name: 'edutech-fees',
      storage: createNamespacedStorage('edutech-fees', undefined, { debounce: true }),
      version: 8,
      migrate: (persistedState: any, version: number) => {
        if (version < 2) {
          persistedState.waivers = persistedState.waivers || []
        }
        if (version < 3) {
          persistedState.structures = (persistedState.structures || []).map((s: any) => ({
            ...s,
            type: s.type || 'monthly',
          }))
        }
        if (version < 4) {
          persistedState.payments = (persistedState.payments || []).map((p: any) => ({
            ...p,
            discount: p.discount || 0,
          }))
        }
        if (version < 5) {
          const oldWaivers: any[] = persistedState.waivers || []
          const categories: WaiverCategory[] = []
          const entries: WaiverEntry[] = []
          const groupMap = new Map<string, { category: WaiverCategory; entryMap: Map<string, WaiverEntry> }>()

          for (const w of oldWaivers) {
            const groupKey = w.reason || 'Default'
            if (!groupMap.has(groupKey)) {
              const cat: WaiverCategory = {
                id: `WCAT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: groupKey,
                nameBn: w.reasonBn || groupKey,
                description: `Migrated from old waivers`,
                descriptionBn: `পুরাতন ছাড় থেকে মাইগ্রেট`,
                isActive: true,
                createdAt: w.createdAt,
              }
              categories.push(cat)
              groupMap.set(groupKey, { category: cat, entryMap: new Map() })
            }
            const group = groupMap.get(groupKey)!
            const entryKey = `${w.studentId}-${w.feeStructureId}`

            if (group.entryMap.has(entryKey)) {
              const existing = group.entryMap.get(entryKey)!
              if (w.forMonth) {
                const monthIdx = parseInt(w.forMonth.split('-')[1]) - 1
                if (!existing.months.includes(monthIdx)) {
                  existing.months.push(monthIdx)
                }
              }
            } else {
              const entry: WaiverEntry = {
                id: `WENT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                categoryId: group.category.id,
                studentId: w.studentId,
                feeStructureId: w.feeStructureId,
                mode: 'amount',
                value: w.amount,
                months: w.forMonth ? [parseInt(w.forMonth.split('-')[1]) - 1] : [],
                reason: w.reason,
                reasonBn: w.reasonBn || '',
                approvedBy: w.approvedBy,
                createdAt: w.createdAt,
              }
              entries.push(entry)
              group.entryMap.set(entryKey, entry)
            }
          }

          persistedState.waiverCategories = categories
          persistedState.waiverEntries = entries
          delete persistedState.waivers
        }
        if (version < 6) {
          persistedState.feeCategories = persistedState.feeCategories || []
        }
        if (version < 7) {
          persistedState.studentWaivers = persistedState.studentWaivers || []
        }
        if (version < 8) {
          persistedState.feeCategories = (persistedState.feeCategories || []).map((c: any) => ({
            ...c,
            type: c.type || 'monthly',
          }))
        }
        if (version < 9) {
          persistedState.onlinePaymentRequests = persistedState.onlinePaymentRequests || []
        }
        return persistedState
      },
        }
  )
)

registerStoreReset(() => {
  useFeeStore.setState({
    structures: [],
    payments: [],
    feeCategories: [],
    waiverCategories: [],
    waiverEntries: [],
    studentWaivers: [],
    onlinePaymentRequests: [],
    serverSynced: false,
    syncing: false,
    syncError: null,
  })
})

registerStoreLoad(() => {
  const slug = getSlug()
  try {
    const key = slug ? `edutech-fees_${slug}` : 'edutech-fees'
    const raw = localStorage.getItem(key) || (slug ? localStorage.getItem('edutech-fees') : null)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed?.state) useFeeStore.setState(parsed.state)
    }
  } catch {
    /* ignore */
  }
})
