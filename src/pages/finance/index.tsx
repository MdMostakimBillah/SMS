import { useEffect, useRef, useState, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Layers,
  AlertTriangle,
  History,
  BadgePercent,
  BarChart3,
  Ban,
  ArrowLeft,
  Banknote,
  Plus,
  CheckCircle2,
} from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { useAuth } from '@/contexts/AuthContext'
import { getAuditUser } from '@/lib/auditUser'
import { useWindowSize } from '@/hooks/useWindowSize'
import { useFeeStore, getNextReceiptNo } from '@/store/feeStore'
import { useStoreStore } from '@/store/storeStore'
import { useAppStore } from '@/store/appStore'
import { useClassTeacherScope } from '@/hooks/useClassTeacherScope'
import { useClassStore } from '@/store/classStore'
import { usePermission } from '@/hooks/usePermission'
import { computeCategoryFeeStatuses } from '@/lib/feeStatus'
import { QuickAccessGrid } from '@/components/shared/QuickAccessGrid'
import type { LucideIcon } from 'lucide-react'
import gsap from 'gsap'
import { toBnNum } from '@/lib/i18n'
import { StructuresTab } from './tabs/StructuresTab'
import { DuesTab } from './tabs/DuesTab'
import { PaymentsTab } from './tabs/PaymentsTab'
import { FeeStatusTab } from './tabs/FeeStatusTab'
import { WaiversTab } from './tabs/WaiversTab'
import { ReportsTab } from './tabs/ReportsTab'
import { InactiveDuesTab } from './tabs/InactiveDuesTab'
import { CollectTab } from './tabs/CollectTab'
import { FeeStructureModal } from './modals/FeeStructureModal'
import { CollectPaymentModal } from './modals/CollectPaymentModal'
import { BulkAssignModal } from './modals/BulkAssignModal'
import { FeeBatchCreateModal } from './modals/FeeBatchCreateModal'
import { WaiverModal } from './modals/WaiverModal'
import { StudentWaiverModal } from './modals/StudentWaiverModal'
import { PaymentReceiptModal } from './modals/PaymentReceiptModal'
import type { FeeStructure, FeeDue, FeePayment } from '@/store/feeStore'

type ActiveView = null | 'structures' | 'dues' | 'collect' | 'payments' | 'status' | 'waivers' | 'reports' | 'inactive'

function FeeSkeleton() {
  return (
    <div>
      <div className="skeleton skeleton-title w-[11.25rem] mb-4" />
      <div className="skeleton skeleton-text w-[8.75rem] mb-5" />

      <div className="grid grid-cols-4 gap-[0.625rem] mb-5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="skeleton-card">
            <div className="flex items-center gap-[0.625rem]">
              <div className="skeleton skeleton-circle w-8 h-8" />
              <div>
                <div className="skeleton w-[3.125rem] h-[1.125rem] mb-1" />
                <div className="skeleton skeleton-text w-[2.5rem] h-[0.625rem]" />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="skeleton w-[6.25rem] h-[0.75rem] mb-3" />

      <div className="grid grid-cols-3 gap-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="skeleton-card">
            <div className="skeleton skeleton-circle w-10 h-10 mb-[0.625rem]" />
            <div className="skeleton w-[5rem] h-[0.875rem] mb-1.5" />
            <div className="skeleton skeleton-text w-full" />
            <div className="skeleton skeleton-text w-[3.75rem] h-[0.625rem]" />
          </div>
        ))}
      </div>
    </div>
  )
}

const STATIC_OPTIONS: {
  id: string
  view: ActiveView
  icon: LucideIcon
  iconColor: string
  iconBg: string
  titleBn: string
  titleEn: string
  descBn: string
  descEn: string
  statColor: string
}[] = [
  {
    id: 'structures',
    view: 'structures',
    icon: Layers,
    iconColor: 'var(--teal)',
    iconBg: 'var(--teal-light)',
    titleBn: 'ফি কাঠামো',
    titleEn: 'Fee Structures',
    descBn: 'ফি কাঠামো তৈরি ও পরিচালনা করুন।',
    descEn: 'Create and manage fee structures.',
    statColor: 'var(--teal)',
  },
  {
    id: 'collect',
    view: 'collect',
    icon: Banknote,
    iconColor: 'var(--green)',
    iconBg: 'var(--green-light)',
    titleBn: 'ফি আদায়',
    titleEn: 'Fee Collect',
    descBn: 'শিক্ষার্থীদের ফি পরিশোধ সংগ্রহ করুন।',
    descEn: 'Collect fee payments from students.',
    statColor: 'var(--green)',
  },
  {
    id: 'dues',
    view: 'dues',
    icon: AlertTriangle,
    iconColor: 'var(--amber)',
    iconBg: 'var(--amber-light)',
    titleBn: 'বকেয়',
    titleEn: 'Due Fees',
    descBn: 'ছাত্রদের বকেয় দেখুন।',
    descEn: 'View student dues.',
    statColor: 'var(--amber)',
  },
  {
    id: 'payments',
    view: 'payments',
    icon: History,
    iconColor: 'var(--brand)',
    iconBg: 'var(--brand-light)',
    titleBn: 'পেমেন্ট ইতিহাস',
    titleEn: 'Payment History',
    descBn: 'সকল পেমেন্টের ইতিহাস দেখুন।',
    descEn: 'View all payment records.',
    statColor: 'var(--brand)',
  },
  {
    id: 'status',
    view: 'status',
    icon: CheckCircle2,
    iconColor: 'var(--green)',
    iconBg: 'var(--green-light)',
    titleBn: 'ফি স্ট্যাটাস (✓ / বকেয়া)',
    titleEn: 'Fee Status (Paid / Due)',
    descBn: 'টাকার পরিমাণ ছাড়া পরিশোধ ও বকেয়া তালিকা।',
    descEn: 'View Paid (✓) or Due status per category.',
    statColor: 'var(--green)',
  },
  {
    id: 'waivers',
    view: 'waivers',
    icon: BadgePercent,
    iconColor: 'var(--green)',
    iconBg: 'var(--green-light)',
    titleBn: 'ছাড়',
    titleEn: 'Waivers',
    descBn: 'ফি ছাড় প্রদান ও পরিচালনা করুন।',
    descEn: 'Grant and manage fee waivers.',
    statColor: 'var(--green)',
  },
  {
    id: 'reports',
    view: 'reports',
    icon: BarChart3,
    iconColor: 'var(--purple)',
    iconBg: 'var(--purple-light)',
    titleBn: 'রিপোর্ট',
    titleEn: 'Reports',
    descBn: 'সংগ্রহ ও বকেয় রিপোর্ট দেখুন।',
    descEn: 'View collection and due reports.',
    statColor: 'var(--purple)',
  },
  {
    id: 'inactive',
    view: 'inactive',
    icon: Ban,
    iconColor: 'var(--red)',
    iconBg: 'var(--red-light)',
    titleBn: 'নিষ্ক্রিয় বকেয়',
    titleEn: 'Inactive Dues',
    descBn: 'নিষ্ক্রিয় ছাত্রদের বকেয় দেখুন।',
    descEn: 'View dues of inactive students.',
    statColor: 'var(--red)',
  },
]

export default function FeeManagementPage() {
  const bn = useBn()
  const { user } = useAuth()
  const { isMobile, isTablet } = useWindowSize()
  const { feeCategories: categories, structures, payments, addStructure, updateStructure, addPayment, bulkAddStructures, generateWaivers } = useFeeStore()
  const { scopedStudents: students } = useClassTeacherScope()
  const { classes, institution } = useClassStore()
  const { feeCardsOrder, setFeeCardsOrder, trackVisit } = useAppStore()
  const { canRead, canCreate, isAdmin } = usePermission()
  const [searchParams, setSearchParams] = useSearchParams()
  const containerRef = useRef<HTMLDivElement>(null)
  const [isLoading, setIsLoading] = useState(true)
  const viewParam = searchParams.get('view') as ActiveView | null
  const [activeView, setActiveView] = useState<ActiveView>(viewParam)

  const today = new Date().toISOString().split('T')[0]

  const [showAddModal, setShowAddModal] = useState(false)
  const [editStruct, setEditStruct] = useState<FeeStructure | null>(null)
  const [collectPayment, setCollectPayment] = useState<FeeDue | null>(null)
  const [showBulkAssign, setShowBulkAssign] = useState(false)
  const [showWaiverModal, setShowWaiverModal] = useState(false)
  const [waiverModalMode, setWaiverModalMode] = useState<'category' | 'full'>('full')
  const [showStudentWaiverModal, setShowStudentWaiverModal] = useState(false)
  const [showBatchCreate, setShowBatchCreate] = useState(false)
  const [receiptData, setReceiptData] = useState<(FeePayment & { studentName: string; studentNameBn: string; feeName: string; feeNameBn: string }) | null>(null)
  const [collectFromDue, setCollectFromDue] = useState<{ studentId: string; feeStructureId: string } | null>(null)

  useEffect(() => {
    trackVisit('/finance', bn ? 'ফি ব্যবস্থাপনা' : 'Fee Management', 'Wallet')
    useFeeStore.getState().syncFromServer().catch(() => {})
    useStoreStore.getState().syncFromServer().catch(() => {})
  }, [bn, trackVisit])

  useEffect(() => {
    const param = searchParams.get('view') as ActiveView | null
    const subParam = searchParams.get('sub')
    if (subParam === 'online' && activeView !== 'payments') {
      setActiveView('payments')
    } else if (param !== activeView) {
      setActiveView(param)
    }
  }, [searchParams, activeView])

  const navigateToView = useCallback((view: ActiveView) => {
    if (view) {
      setSearchParams({ view })
    } else {
      setSearchParams({})
    }
  }, [setSearchParams])

  const hasMonetaryAccess =
    isAdmin ||
    canRead('finance.fees.structures') ||
    canRead('finance.fees.dues') ||
    canRead('finance.fees.collect') ||
    canRead('finance.fees.payments') ||
    canRead('finance.fees.waivers') ||
    canRead('finance.fees.reports') ||
    canRead('finance.fees.inactive')

  const { totalCollected, totalPending, totalOverdue, totalWaived } = useFeeStore.getState().getCollectionSummary(students)

  const statusOnlySummary = (() => {
    if (hasMonetaryAccess) return { totalStudents: 0, categoryCount: 0, paidCount: 0, dueCount: 0 }
    const activeSt = students.filter((s) => (!s.status || s.status === 'approved') && s.active !== false)
    const waivers = generateWaivers(activeSt)
    const { feeCategories, rows } = computeCategoryFeeStatuses({
      students: activeSt,
      categories,
      structures,
      payments,
      waivers,
      classes,
      session: institution?.currentSession || '',
      selectedMonth: new Date().getMonth(),
    })
    return {
      totalStudents: rows.length,
      categoryCount: feeCategories.length,
      paidCount: rows.filter((r) => r.overall === 'paid').length,
      dueCount: rows.filter((r) => r.overall === 'due').length,
    }
  })()

  const defaultCardIds = STATIC_OPTIONS.map((o) => o.id)

  const orderedCardIds = feeCardsOrder.length > 0
    ? [...feeCardsOrder.filter((id) => defaultCardIds.includes(id)), ...defaultCardIds.filter((id) => !feeCardsOrder.includes(id))]
    : defaultCardIds

  const getStatForOpt = (opt: typeof STATIC_OPTIONS[number]) => {
    if (opt.id === 'structures') return { valueBn: toBnNum(structures.length), valueEn: String(structures.length), statBn: `${toBnNum(structures.length)}টি সক্রিয়`, statEn: `${structures.length} active` }
    if (opt.id === 'dues') return { valueBn: toBnNum(totalPending), valueEn: totalPending.toLocaleString(), statBn: `${toBnNum(totalPending)}`, statEn: `${totalPending.toLocaleString()}` }
    if (opt.id === 'collect') return { valueBn: toBnNum(totalPending), valueEn: totalPending.toLocaleString(), statBn: `${toBnNum(totalPending)} সংগ্রহযোগ্য`, statEn: `${totalPending.toLocaleString()} collectible` }
    if (opt.id === 'payments') return { valueBn: toBnNum(payments.length), valueEn: String(payments.length), statBn: `${toBnNum(payments.length)}টি`, statEn: `${payments.length} total` }
    if (opt.id === 'status') return { valueBn: toBnNum(statusOnlySummary.totalStudents || students.length), valueEn: String(statusOnlySummary.totalStudents || students.length), statBn: `${toBnNum(statusOnlySummary.totalStudents || students.length)} জন`, statEn: `${statusOnlySummary.totalStudents || students.length} students` }
    if (opt.id === 'waivers') return { valueBn: toBnNum(totalWaived), valueEn: totalWaived.toLocaleString(), statBn: `${toBnNum(totalWaived)}`, statEn: `${totalWaived.toLocaleString()}` }
    if (opt.id === 'reports') return { valueBn: toBnNum(totalCollected), valueEn: totalCollected.toLocaleString(), statBn: `${toBnNum(totalCollected)} সংগৃহীত`, statEn: `${totalCollected.toLocaleString()} collected` }
    if (opt.id === 'inactive') return { valueBn: toBnNum(totalOverdue), valueEn: totalOverdue.toLocaleString(), statBn: `${toBnNum(totalOverdue)} বকেয়`, statEn: `${totalOverdue.toLocaleString()} overdue` }
    return { valueBn: '0', valueEn: '0', statBn: '', statEn: '' }
  }

  const orderedOptions = orderedCardIds.map((id) => {
    const opt = STATIC_OPTIONS.find((o) => o.id === id)!
    return { ...opt, ...getStatForOpt(opt) }
  }).filter(Boolean).filter((opt) => canRead(`finance.fees.${opt.id}`))

  const statsData = hasMonetaryAccess
    ? [
        {
          labelBn: 'সংগৃহীত',
          labelEn: 'Collected',
          valueBn: `${toBnNum(totalCollected)}`,
          valueEn: `${totalCollected.toLocaleString()}`,
          icon: Layers,
          color: 'var(--green)',
          bg: 'var(--green-light)',
        },
        {
          labelBn: 'বকেয়',
          labelEn: 'Pending',
          valueBn: `${toBnNum(totalPending)}`,
          valueEn: `${totalPending.toLocaleString()}`,
          icon: AlertTriangle,
          color: 'var(--amber)',
          bg: 'var(--amber-light)',
        },
        {
          labelBn: 'বিলম্বিত',
          labelEn: 'Overdue',
          valueBn: `${toBnNum(totalOverdue)}`,
          valueEn: `${totalOverdue.toLocaleString()}`,
          icon: Ban,
          color: 'var(--red)',
          bg: 'var(--red-light)',
        },
        {
          labelBn: 'ছাড়',
          labelEn: 'Waived',
          valueBn: `${toBnNum(totalWaived)}`,
          valueEn: `${totalWaived.toLocaleString()}`,
          icon: BadgePercent,
          color: 'var(--purple)',
          bg: 'var(--purple-light)',
        },
      ]
    : [
        {
          labelBn: 'মোট শিক্ষার্থী',
          labelEn: 'Students',
          valueBn: `${toBnNum(statusOnlySummary.totalStudents)}`,
          valueEn: `${statusOnlySummary.totalStudents}`,
          icon: Layers,
          color: 'var(--brand)',
          bg: 'var(--brand-light)',
        },
        {
          labelBn: 'ফি ক্যাটাগরি',
          labelEn: 'Categories',
          valueBn: `${toBnNum(statusOnlySummary.categoryCount)}`,
          valueEn: `${statusOnlySummary.categoryCount}`,
          icon: History,
          color: 'var(--teal)',
          bg: 'var(--teal-light)',
        },
        {
          labelBn: 'সম্পূর্ণ পরিশোধ',
          labelEn: 'All Paid',
          valueBn: `${toBnNum(statusOnlySummary.paidCount)}`,
          valueEn: `${statusOnlySummary.paidCount}`,
          icon: CheckCircle2,
          color: 'var(--green)',
          bg: 'var(--green-light)',
        },
        {
          labelBn: 'বকেয়া আছে',
          labelEn: 'Due',
          valueBn: `${toBnNum(statusOnlySummary.dueCount)}`,
          valueEn: `${statusOnlySummary.dueCount}`,
          icon: AlertTriangle,
          color: 'var(--red)',
          bg: 'var(--red-light)',
        },
      ]

  const handleReorder = useCallback((from: number, to: number) => {
    const newOrder = [...orderedCardIds]
    const [removed] = newOrder.splice(from, 1)
    newOrder.splice(to, 0, removed)
    setFeeCardsOrder(newOrder)
  }, [orderedCardIds, setFeeCardsOrder])

  useEffect(() => {
    let active = true
    setIsLoading(true)
    const timer = setTimeout(() => {
      if (active) setIsLoading(false)
    }, 1500)
    Promise.allSettled([
      useFeeStore.getState().syncFromServer(),
      useStoreStore.getState().syncFromServer(),
    ]).finally(() => {
      if (active) {
        clearTimeout(timer)
        setIsLoading(false)
      }
    })
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    if (isLoading || !containerRef.current) return

    const cards = containerRef.current.querySelectorAll('.gsap-fade-up')
    gsap.fromTo(
      cards,
      { opacity: 0, y: 12 },
      {
        opacity: 1,
        y: 0,
        duration: 0.5,
        stagger: 0.06,
        ease: 'power2.out',
      }
    )
  }, [isLoading, activeView])

  if (isLoading) {
    return <FeeSkeleton />
  }

  const effectiveView: ActiveView =
    activeView && canRead(`finance.fees.${activeView}`)
      ? activeView
      : !hasMonetaryAccess && canRead('finance.fees.status')
        ? 'status'
        : null

  if (effectiveView) {
    const viewOption = STATIC_OPTIONS.find((o) => o.view === effectiveView)
    const ViewIcon = viewOption?.icon ?? Layers
    const showBackButton = orderedOptions.length > 1 || hasMonetaryAccess

    return (
      <div ref={containerRef}>
        {showBackButton && (
          <div className="gsap-fade-up flex items-center gap-2 mb-4">
            <button
              onClick={() => navigateToView(null)}
              className="flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ArrowLeft size={14} />
              {bn ? 'ফি ব্যবস্থাপনা' : 'Fee Management'}
            </button>
          </div>
        )}

        <div className="gsap-fade-up flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ background: viewOption?.iconBg }}
            >
              <ViewIcon size={15} style={{ color: viewOption?.iconColor }} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[var(--text-primary)]">
                {bn ? viewOption?.titleBn : viewOption?.titleEn}
              </h1>
            </div>
          </div>
          {effectiveView === 'structures' && canCreate('finance.fees.structures') && (
            <button onClick={() => setShowBatchCreate(true)} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--brand)] text-white hover:opacity-90 transition-opacity">
              <Plus size={13} />
              {bn ? 'ফি যোগ করুন' : 'Add Fee'}
            </button>
          )}
        </div>

        <div className="gsap-fade-up">
          {effectiveView === 'structures' && <StructuresTab onEdit={(s) => setEditStruct(s)} onBulkAssign={() => setShowBulkAssign(true)} />}
          {effectiveView === 'dues' && <DuesTab onCollect={(d) => {
            setCollectFromDue({ studentId: d.studentId, feeStructureId: d.feeStructureId })
            setActiveView('collect')
            setSearchParams({ view: 'collect' })
          }} />}
          {effectiveView === 'collect' && <CollectTab initialStudentId={collectFromDue?.studentId || null} initialFeeStructureId={collectFromDue?.feeStructureId || null} onClearCollectFromDue={() => setCollectFromDue(null)} onCollect={(d) => setCollectPayment(d)} />}
          {effectiveView === 'payments' && <PaymentsTab onCollect={(d) => {
            setCollectFromDue({ studentId: d.studentId, feeStructureId: d.feeStructureId })
            setActiveView('collect')
            setSearchParams({ view: 'collect' })
          }} />}
          {effectiveView === 'status' && <FeeStatusTab />}
          {effectiveView === 'waivers' && <WaiversTab onAddWaiver={(mode) => { setWaiverModalMode(mode); setShowWaiverModal(true) }} onAddStudentWaiver={() => setShowStudentWaiverModal(true)} />}
          {effectiveView === 'reports' && <ReportsTab />}
          {effectiveView === 'inactive' && <InactiveDuesTab />}
        </div>

        {(showAddModal || editStruct) && (
          <FeeStructureModal
            existing={editStruct}
            onSaved={(data) => {
              if (editStruct) {
                updateStructure(editStruct.id, data)
              } else {
                addStructure({
                  ...data,
                  id: `FEE-${Date.now()}`,
                  academicYear: '2025-26',
                  isActive: true,
                  createdAt: today,
                } as FeeStructure)
              }
              setShowAddModal(false)
              setEditStruct(null)
            }}
            onClose={() => { setShowAddModal(false); setEditStruct(null) }}
          />
        )}

        {collectPayment && (
          <CollectPaymentModal
            due={collectPayment}
            onCollected={(amount, method, note) => {
              const nextRcp = getNextReceiptNo(payments)
              const payment: FeePayment = {
                id: `PAY-${Date.now()}`,
                studentId: collectPayment.studentId,
                feeStructureId: collectPayment.feeStructureId,
                amount,
                discount: 0,
                paidAt: today,
                method,
                reference: '',
                note,
                collectedBy: getAuditUser(user),
                createdAt: today,
                receiptNo: nextRcp,
                forMonth: collectPayment.forMonth,
              }
              addPayment(payment)
              setReceiptData({
                ...payment,
                studentName: collectPayment.studentName,
                studentNameBn: collectPayment.studentNameBn,
                feeName: collectPayment.feeName,
                feeNameBn: collectPayment.feeNameBn,
              })
              setCollectPayment(null)
            }}
            onClose={() => setCollectPayment(null)}
          />
        )}

        {showBulkAssign && (
          <BulkAssignModal
            onSaved={(updatedStructures) => {
              for (const s of updatedStructures) {
                updateStructure(s.id, s)
              }
              setShowBulkAssign(false)
            }}
            onClose={() => setShowBulkAssign(false)}
          />
        )}

        {showBatchCreate && (
          <FeeBatchCreateModal
            onSaved={(newStructures) => {
              bulkAddStructures(newStructures)
              setShowBatchCreate(false)
            }}
            onClose={() => setShowBatchCreate(false)}
          />
        )}

        {showWaiverModal && (
          <WaiverModal
            mode={waiverModalMode}
            onSaved={() => setShowWaiverModal(false)}
            onClose={() => setShowWaiverModal(false)}
          />
        )}

        {showStudentWaiverModal && (
          <StudentWaiverModal
            onSaved={() => setShowStudentWaiverModal(false)}
            onClose={() => setShowStudentWaiverModal(false)}
          />
        )}

        {receiptData && (
          <PaymentReceiptModal
            data={receiptData}
            onClose={() => setReceiptData(null)}
          />
        )}
      </div>
    )
  }

  return (
    <div ref={containerRef}>
      <div className={`gsap-fade-up ${isMobile ? 'mb-4' : 'mb-5'}`}>
        <h1 className={`text-[var(--text-primary)] font-semibold tracking-[-0.3px] ${isMobile ? 'text-lg' : 'text-xl'}`}>
          {bn ? 'ফি ব্যবস্থাপনা' : 'Fee Management'}
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          {bn ? 'নিচের অপশন বেছে নিন' : 'Select an option below'}
        </p>
      </div>

      <div
        className={`gsap-fade-up grid ${isMobile ? 'grid-cols-2' : 'grid-cols-4'} ${isMobile ? 'gap-2' : 'gap-[0.625rem]'} ${isMobile ? 'mb-4' : 'mb-5'}`}
      >
        {statsData.map((s) => {
          const IconComp = s.icon
          return (
            <div
              key={s.labelEn}
              className={`glass rounded-[0.75rem] flex items-center ${isMobile ? 'gap-2' : 'gap-[0.625rem]'} cursor-default transition-all duration-200 ${isMobile ? 'p-3' : 'p-[0.875rem]'}`}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-2px)'
                e.currentTarget.style.boxShadow = '0 8px 32px rgba(0,0,0,0.12)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)'
                e.currentTarget.style.boxShadow = 'none'
              }}
            >
              <div
                className={`rounded-lg flex items-center justify-center flex-shrink-0 ${isMobile ? 'w-7 h-7' : 'w-8 h-8'}`}
                style={{ background: s.bg }}
              >
                <IconComp size={isMobile ? 13 : 15} style={{ color: s.color }} />
              </div>
              <div className="min-w-0">
                <div className={`text-[var(--text-primary)] leading-none font-bold ${isMobile ? 'text-base' : 'text-lg'}`}>
                  {bn ? s.valueBn : s.valueEn}
                </div>
                <div className="text-[0.625rem] text-[var(--text-muted)] mt-[0.125rem]">{bn ? s.labelBn : s.labelEn}</div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="gsap-fade-up text-xs font-semibold text-[var(--text-muted)] uppercase tracking-[0.0313rem] mb-[0.625rem]">
        {bn ? 'কী করতে চান?' : 'Quick Actions'}
      </div>

      <QuickAccessGrid
        items={orderedOptions}
        isBn={bn}
        isMobile={isMobile}
        isTablet={isTablet}
        actionId="collect"
        onSelect={(id) => {
          const opt = orderedOptions.find((o) => o.id === id)
          if (opt) navigateToView(opt.view)
        }}
        onReorder={handleReorder}
      />
    </div>
  )
}
