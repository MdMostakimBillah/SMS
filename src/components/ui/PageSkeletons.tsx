import type { ReactNode } from 'react'
import {
  Skeleton,
  SkeletonCard,
  SkeletonDetail,
  SkeletonDoc,
  SkeletonForm,
  SkeletonInstitution,
  SkeletonLine,
  SkeletonTable,
  SkeletonCards,
} from '@/components/ui/Skeleton'

function SkeletonShell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-4 py-1" role="status" aria-label={label}>
      {children}
    </div>
  )
}

function HeaderSkeleton({
  titleWidth = '13rem',
  subtitleWidth = '18rem',
  actions = 0,
  hasBack = false,
}: {
  titleWidth?: string
  subtitleWidth?: string
  actions?: number
  hasBack?: boolean
}) {
  return (
    <div className="space-y-2">
      {hasBack && <Skeleton width="5.5rem" height="1.25rem" style={{ marginBottom: 0 }} />}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="space-y-1.5 min-w-0">
          <Skeleton variant="title" width={titleWidth} height="1.375rem" style={{ marginBottom: 0 }} />
          {subtitleWidth && <Skeleton width={subtitleWidth} height="0.75rem" style={{ marginBottom: 0 }} />}
        </div>
        {actions > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            {Array.from({ length: actions }).map((_, i) => (
              <Skeleton
                key={i}
                variant="rect"
                width={i === actions - 1 ? '7rem' : '5.5rem'}
                height="2.125rem"
                style={{ marginBottom: 0, borderRadius: '0.5rem' }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function StatGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} className="flex items-center gap-2.5">
          <Skeleton variant="circle" width="2rem" height="2rem" style={{ marginBottom: 0, flexShrink: 0 }} />
          <div className="flex-1 min-w-0 space-y-1.5">
            <Skeleton width="3.25rem" height="1.125rem" style={{ marginBottom: 0 }} />
            <Skeleton width="4.5rem" height="0.625rem" style={{ marginBottom: 0 }} />
          </div>
        </SkeletonCard>
      ))}
    </div>
  )
}

function TabsSkeleton({ count = 4, pill = false }: { count?: number; pill?: boolean }) {
  return (
    <div className="flex items-center gap-2 overflow-hidden flex-wrap">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton
          key={i}
          width={i === 0 ? '6.5rem' : '5.75rem'}
          height="2.125rem"
          style={{ marginBottom: 0, borderRadius: pill ? '9999px' : '0.5rem' }}
        />
      ))}
    </div>
  )
}

function FilterBarSkeleton({ inputs = 3 }: { inputs?: number }) {
  return (
    <div className="flex items-center gap-2.5 flex-wrap p-3 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <Skeleton variant="rect" width="14rem" height="2.125rem" style={{ marginBottom: 0, borderRadius: '0.5rem' }} />
      {Array.from({ length: Math.max(0, inputs - 1) }).map((_, i) => (
        <Skeleton
          key={i}
          variant="rect"
          width="8.5rem"
          height="2.125rem"
          style={{ marginBottom: 0, borderRadius: '0.5rem' }}
        />
      ))}
    </div>
  )
}

function HubSkeleton({
  label,
  cardCount = 6,
  showSectionTitle = true,
}: {
  label: string
  cardCount?: number
  showSectionTitle?: boolean
}) {
  return (
    <SkeletonShell label={label}>
      <HeaderSkeleton titleWidth="12rem" subtitleWidth="9.5rem" />
      <StatGridSkeleton count={4} />
      {showSectionTitle && <Skeleton width="6.5rem" height="0.75rem" style={{ marginBottom: 0 }} />}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {Array.from({ length: cardCount }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-2.5">
            <Skeleton variant="circle" width="2.5rem" height="2.5rem" style={{ marginBottom: 0 }} />
            <Skeleton width="55%" height="0.875rem" style={{ marginBottom: 0 }} />
            <SkeletonLine width="92%" mb="0" />
            <SkeletonLine width="40%" height="0.625rem" mb="0" />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function StudentsHubSkeleton() {
  return <HubSkeleton label="Loading student management" cardCount={6} />
}

export function TeachersHubSkeleton() {
  return <HubSkeleton label="Loading teacher management" cardCount={6} />
}

export function TablePageSkeleton({
  label = 'Loading table',
  columns = 6,
  rows = 8,
  actions = 2,
  filters = 3,
  hasBanner = false,
}: {
  label?: string
  columns?: number
  rows?: number
  actions?: number
  filters?: number
  hasBanner?: boolean
}) {
  return (
    <SkeletonShell label={label}>
      <HeaderSkeleton titleWidth="12.5rem" subtitleWidth="17rem" actions={actions} />
      {hasBanner && (
        <Skeleton variant="rect" height="3.75rem" style={{ marginBottom: 0, borderRadius: '0.75rem' }} />
      )}
      {filters > 0 && <FilterBarSkeleton inputs={filters} />}
      <SkeletonTable rows={rows} columns={columns} />
    </SkeletonShell>
  )
}

export function AdmissionPageSkeleton() {
  return (
    <SkeletonShell label="Loading student admission">
      <HeaderSkeleton titleWidth="13rem" subtitleWidth="16rem" />
      <TabsSkeleton count={2} />
      <div className="p-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] space-y-4">
        <div className="flex items-center gap-4">
          <Skeleton variant="rect" width="5.5rem" height="6.5rem" style={{ marginBottom: 0, borderRadius: '0.625rem' }} />
          <div className="space-y-2 flex-1">
            <Skeleton width="10rem" height="1rem" style={{ marginBottom: 0 }} />
            <Skeleton width="15rem" height="0.75rem" style={{ marginBottom: 0 }} />
          </div>
        </div>
        <SkeletonForm fields={6} className="!border-0 !p-0" />
      </div>
    </SkeletonShell>
  )
}

export function FormPageSkeleton({
  label = 'Loading form',
  hasSearch = false,
  fields = 6,
}: {
  label?: string
  hasSearch?: boolean
  fields?: number
}) {
  return (
    <SkeletonShell label={label}>
      <HeaderSkeleton titleWidth="12rem" subtitleWidth="15rem" hasBack />
      {hasSearch && <FilterBarSkeleton inputs={2} />}
      <SkeletonForm fields={fields} />
    </SkeletonShell>
  )
}

export function DetailPageSkeleton() {
  return (
    <SkeletonShell label="Loading profile details">
      <HeaderSkeleton titleWidth="11rem" subtitleWidth="14rem" hasBack actions={1} />
      <SkeletonDetail />
    </SkeletonShell>
  )
}

export function IdCardsPageSkeleton() {
  return (
    <SkeletonShell label="Loading ID cards">
      <HeaderSkeleton titleWidth="11rem" subtitleWidth="16rem" actions={2} hasBack />
      <FilterBarSkeleton inputs={4} />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-3">
            <Skeleton variant="rect" height="2.75rem" style={{ marginBottom: 0, borderRadius: '0.5rem' }} />
            <div className="flex flex-col items-center gap-2 py-2">
              <Skeleton variant="circle" width="4rem" height="4rem" style={{ marginBottom: 0 }} />
              <Skeleton width="60%" height="0.875rem" style={{ marginBottom: 0 }} />
              <Skeleton width="40%" height="0.6875rem" style={{ marginBottom: 0 }} />
            </div>
            <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
              <SkeletonLine width="85%" height="0.625rem" mb="0" />
              <SkeletonLine width="70%" height="0.625rem" mb="0" />
            </div>
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function ClassesPageSkeleton() {
  const tab = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null
  return (
    <SkeletonShell label="Loading classes and sections">
      <HeaderSkeleton titleWidth="13rem" subtitleWidth="17rem" />
      <TabsSkeleton count={4} />
      {tab === 'classes' ? (
        <SkeletonCards count={6} />
      ) : tab === 'routine' || tab === 'archive' ? (
        <SkeletonTable rows={6} columns={6} />
      ) : (
        <SkeletonInstitution />
      )}
    </SkeletonShell>
  )
}

export function AttendancePageSkeleton() {
  return (
    <SkeletonShell label="Loading attendance">
      <HeaderSkeleton titleWidth="14rem" subtitleWidth="10rem" actions={1} />
      <TabsSkeleton count={4} pill />
      <StatGridSkeleton count={4} />
      <div className="space-y-2.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <SkeletonCard key={i}>
            <div className="flex items-center gap-3">
              <Skeleton variant="circle" width="2.5rem" height="2.5rem" style={{ marginBottom: 0 }} />
              <div className="flex-1 space-y-1.5">
                <SkeletonLine width="40%" mb="0" />
                <SkeletonLine width="25%" mb="0" />
              </div>
              <Skeleton width="4.5rem" height="1.625rem" style={{ marginBottom: 0, borderRadius: '9999px' }} />
            </div>
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function HRPageSkeleton() {
  return (
    <SkeletonShell label="Loading HR and staff">
      <HeaderSkeleton titleWidth="14rem" subtitleWidth="11rem" actions={1} />
      <StatGridSkeleton count={4} />
      <TabsSkeleton count={5} pill />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-2.5">
            <SkeletonLine width="45%" mb="0" />
            <SkeletonLine width="100%" mb="0" />
            <SkeletonLine width="70%" mb="0" />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function PayrollPageSkeleton() {
  return (
    <SkeletonShell label="Loading payroll">
      <HeaderSkeleton titleWidth="12rem" subtitleWidth="16rem" actions={2} />
      <FilterBarSkeleton inputs={3} />
      <StatGridSkeleton count={4} />
      <SkeletonTable rows={7} columns={7} />
    </SkeletonShell>
  )
}

export function ExamDashboardSkeleton() {
  return (
    <SkeletonShell label="Loading exams dashboard">
      <HeaderSkeleton titleWidth="13.75rem" subtitleWidth="10rem" actions={1} />
      <Skeleton variant="rect" height="3.75rem" style={{ marginBottom: 0, borderRadius: '0.75rem' }} />
      <StatGridSkeleton count={4} />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-2">
            <Skeleton width="3rem" height="1.25rem" style={{ marginBottom: 0, borderRadius: '9999px' }} />
            <Skeleton width="75%" height="0.875rem" style={{ marginBottom: 0 }} />
            <SkeletonLine width="90%" height="0.625rem" mb="0" />
          </SkeletonCard>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <SkeletonCard className="space-y-2.5">
          <Skeleton width="40%" height="0.875rem" style={{ marginBottom: 0 }} />
          <Skeleton variant="rect" height="8rem" style={{ marginBottom: 0 }} />
        </SkeletonCard>
        <SkeletonCard className="space-y-2.5">
          <Skeleton width="40%" height="0.875rem" style={{ marginBottom: 0 }} />
          <Skeleton variant="rect" height="8rem" style={{ marginBottom: 0 }} />
        </SkeletonCard>
      </div>
    </SkeletonShell>
  )
}

export function ExamStepSkeleton({
  step = 'planning',
}: {
  step?: 'planning' | 'scheduling' | 'evaluation' | 'results' | 'marksheet' | 'omr'
}) {
  if (step === 'marksheet' || step === 'omr') {
    return (
      <SkeletonShell label={`Loading exam ${step}`}>
        <HeaderSkeleton titleWidth="13rem" subtitleWidth="16rem" hasBack actions={1} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} variant="rect" height="2.75rem" style={{ marginBottom: 0, borderRadius: '0.75rem' }} />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5">
            <SkeletonForm fields={4} />
          </div>
          <div className="lg:col-span-7">
            <SkeletonDoc />
          </div>
        </div>
      </SkeletonShell>
    )
  }

  return (
    <SkeletonShell label={`Loading exam ${step}`}>
      <HeaderSkeleton titleWidth="13rem" subtitleWidth="16rem" hasBack actions={1} />
      <TabsSkeleton count={step === 'scheduling' ? 6 : step === 'planning' ? 4 : 3} />
      <FilterBarSkeleton inputs={step === 'evaluation' ? 4 : 3} />
      {step === 'planning' ? (
        <SkeletonCards count={4} />
      ) : (
        <SkeletonTable rows={6} columns={step === 'results' ? 7 : 6} />
      )}
    </SkeletonShell>
  )
}

export function FinancePageSkeleton() {
  const view = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('view') : null

  if (view === 'collect') {
    return (
      <SkeletonShell label="Loading fee collection">
        <HeaderSkeleton titleWidth="12rem" subtitleWidth="15rem" hasBack />
        <FilterBarSkeleton inputs={2} />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7">
            <SkeletonTable rows={5} columns={4} />
          </div>
          <div className="lg:col-span-5">
            <SkeletonForm fields={4} />
          </div>
        </div>
      </SkeletonShell>
    )
  }

  if (view) {
    return (
      <SkeletonShell label={`Loading finance ${view}`}>
        <HeaderSkeleton titleWidth="12rem" subtitleWidth="15rem" hasBack actions={2} />
        <StatGridSkeleton count={4} />
        <FilterBarSkeleton inputs={4} />
        <SkeletonTable rows={7} columns={6} />
      </SkeletonShell>
    )
  }

  return <HubSkeleton label="Loading fee management" cardCount={7} />
}

export function SyllabusPageSkeleton() {
  return (
    <SkeletonShell label="Loading syllabus">
      <HeaderSkeleton titleWidth="13rem" subtitleWidth="15rem" actions={2} />
      <FilterBarSkeleton inputs={3} />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <SkeletonLine width="55%" mb="0" />
              <Skeleton width="3.5rem" height="1.25rem" style={{ marginBottom: 0, borderRadius: '9999px' }} />
            </div>
            <SkeletonLine width="100%" mb="0" />
            <SkeletonLine width="75%" mb="0" />
            <Skeleton width="100%" height="0.375rem" style={{ marginBottom: 0, borderRadius: '9999px' }} />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function AssignmentsPageSkeleton() {
  return (
    <SkeletonShell label="Loading assignments">
      <HeaderSkeleton titleWidth="13rem" subtitleWidth="16rem" actions={1} />
      <TabsSkeleton count={4} pill />
      <FilterBarSkeleton inputs={3} />
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Skeleton width="42%" height="1rem" style={{ marginBottom: 0 }} />
              <Skeleton width="5rem" height="1.375rem" style={{ marginBottom: 0, borderRadius: '9999px' }} />
            </div>
            <SkeletonLine width="85%" mb="0" />
            <div className="flex items-center gap-3 pt-1">
              <Skeleton width="6rem" height="0.75rem" style={{ marginBottom: 0 }} />
              <Skeleton width="6rem" height="0.75rem" style={{ marginBottom: 0 }} />
            </div>
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function OnlinePageSkeleton() {
  return (
    <SkeletonShell label="Loading online classes">
      <HeaderSkeleton titleWidth="12rem" subtitleWidth="15rem" actions={1} />
      <TabsSkeleton count={3} pill />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-3 !p-0 overflow-hidden">
            <Skeleton variant="rect" height="8.5rem" style={{ marginBottom: 0, borderRadius: 0 }} />
            <div className="p-4 space-y-2">
              <Skeleton width="70%" height="0.9375rem" style={{ marginBottom: 0 }} />
              <SkeletonLine width="45%" mb="0" />
              <div className="flex justify-between pt-2">
                <Skeleton width="5rem" height="1.375rem" style={{ marginBottom: 0, borderRadius: '9999px' }} />
                <Skeleton width="4.5rem" height="1.75rem" style={{ marginBottom: 0, borderRadius: '0.5rem' }} />
              </div>
            </div>
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function StorePageSkeleton() {
  return (
    <SkeletonShell label="Loading school store">
      <HeaderSkeleton titleWidth="11rem" subtitleWidth="15rem" actions={2} />
      <StatGridSkeleton count={4} />
      <TabsSkeleton count={3} />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-2.5 !p-3">
            <Skeleton variant="rect" height="6.5rem" style={{ marginBottom: 0, borderRadius: '0.5rem' }} />
            <Skeleton width="75%" height="0.875rem" style={{ marginBottom: 0 }} />
            <div className="flex items-center justify-between">
              <Skeleton width="3.5rem" height="0.875rem" style={{ marginBottom: 0 }} />
              <Skeleton width="3rem" height="1.125rem" style={{ marginBottom: 0, borderRadius: '9999px' }} />
            </div>
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function LibraryPageSkeleton() {
  return (
    <SkeletonShell label="Loading library">
      <HeaderSkeleton titleWidth="12rem" subtitleWidth="16rem" actions={2} />
      <StatGridSkeleton count={4} />
      <TabsSkeleton count={4} />
      <FilterBarSkeleton inputs={3} />
      <SkeletonTable rows={6} columns={6} />
    </SkeletonShell>
  )
}

export function TransportPageSkeleton() {
  return (
    <SkeletonShell label="Loading transport">
      <HeaderSkeleton titleWidth="13rem" subtitleWidth="16rem" actions={1} />
      <StatGridSkeleton count={4} />
      <TabsSkeleton count={4} />
      <SkeletonTable rows={6} columns={5} />
    </SkeletonShell>
  )
}

export function HostelPageSkeleton() {
  return (
    <SkeletonShell label="Loading hostel">
      <HeaderSkeleton titleWidth="12rem" subtitleWidth="15rem" actions={1} />
      <StatGridSkeleton count={4} />
      <TabsSkeleton count={4} />
      <SkeletonCards count={6} />
    </SkeletonShell>
  )
}

export function LedgerPageSkeleton({ label = 'Loading financial ledger' }: { label?: string }) {
  return (
    <SkeletonShell label={label}>
      <HeaderSkeleton titleWidth="13rem" subtitleWidth="16rem" actions={2} />
      <StatGridSkeleton count={4} />
      <TabsSkeleton count={3} />
      <FilterBarSkeleton inputs={3} />
      <SkeletonTable rows={6} columns={6} />
    </SkeletonShell>
  )
}

export function AccountingReportSkeleton() {
  return (
    <SkeletonShell label="Loading accounting report">
      <HeaderSkeleton titleWidth="13rem" subtitleWidth="15rem" actions={2} />
      <StatGridSkeleton count={4} />
      <FilterBarSkeleton inputs={3} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SkeletonCard className="space-y-3">
          <Skeleton width="8.5rem" height="1rem" style={{ marginBottom: 0 }} />
          <Skeleton variant="rect" height="11rem" style={{ marginBottom: 0 }} />
        </SkeletonCard>
        <SkeletonCard className="space-y-3">
          <Skeleton width="8.5rem" height="1rem" style={{ marginBottom: 0 }} />
          <Skeleton variant="rect" height="11rem" style={{ marginBottom: 0 }} />
        </SkeletonCard>
      </div>
    </SkeletonShell>
  )
}

export function AnalyticsPageSkeleton() {
  return (
    <SkeletonShell label="Loading analytics">
      <HeaderSkeleton titleWidth="11rem" subtitleWidth="16rem" actions={1} />
      <TabsSkeleton count={4} />
      <FilterBarSkeleton inputs={3} />
      <StatGridSkeleton count={4} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-3">
            <Skeleton width="9.5rem" height="0.9375rem" style={{ marginBottom: 0 }} />
            <Skeleton variant="rect" height="11rem" style={{ marginBottom: 0 }} />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function ReportsPageSkeleton() {
  return (
    <SkeletonShell label="Loading reports">
      <HeaderSkeleton titleWidth="10rem" subtitleWidth="16rem" actions={3} />
      <TabsSkeleton count={5} />
      <FilterBarSkeleton inputs={4} />
      <SkeletonTable rows={8} columns={6} />
    </SkeletonShell>
  )
}

export function MessagesPageSkeleton() {
  return (
    <SkeletonShell label="Loading messages">
      <HeaderSkeleton titleWidth="10rem" subtitleWidth="14rem" actions={1} />
      <TabsSkeleton count={4} />
      <FilterBarSkeleton inputs={1} />
      <div className="space-y-2.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <SkeletonCard key={i}>
            <div className="flex items-center gap-3">
              <Skeleton variant="circle" width="2.25rem" height="2.25rem" style={{ marginBottom: 0 }} />
              <div className="flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton width="35%" height="0.875rem" style={{ marginBottom: 0 }} />
                  <Skeleton width="4.5rem" height="0.6875rem" style={{ marginBottom: 0 }} />
                </div>
                <SkeletonLine width="70%" mb="0" />
              </div>
            </div>
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function NoticeBoardPageSkeleton() {
  return (
    <SkeletonShell label="Loading notice board">
      <HeaderSkeleton titleWidth="11rem" subtitleWidth="15rem" actions={2} />
      <TabsSkeleton count={4} pill />
      <FilterBarSkeleton inputs={2} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Skeleton width="4.5rem" height="1.25rem" style={{ marginBottom: 0, borderRadius: '9999px' }} />
              <Skeleton width="5rem" height="0.75rem" style={{ marginBottom: 0 }} />
            </div>
            <Skeleton width="65%" height="1rem" style={{ marginBottom: 0 }} />
            <SkeletonLine width="95%" mb="0" />
            <SkeletonLine width="75%" mb="0" />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function NotificationsPageSkeleton() {
  return (
    <SkeletonShell label="Loading notifications">
      <HeaderSkeleton titleWidth="14rem" subtitleWidth="12rem" actions={1} />
      <TabsSkeleton count={5} pill />
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <SkeletonCard key={i} className="flex items-center gap-3">
            <Skeleton variant="rect" width="2.25rem" height="2.25rem" style={{ marginBottom: 0, borderRadius: '0.5rem' }} />
            <div className="flex-1 space-y-1.5">
              <Skeleton width="45%" height="0.875rem" style={{ marginBottom: 0 }} />
              <SkeletonLine width="80%" height="0.6875rem" mb="0" />
            </div>
            <Skeleton width="4rem" height="0.6875rem" style={{ marginBottom: 0 }} />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function PortalPageSkeleton({ label = 'Loading portal' }: { label?: string }) {
  return (
    <SkeletonShell label={label}>
      <SkeletonCard className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3.5">
          <Skeleton variant="circle" width="3.5rem" height="3.5rem" style={{ marginBottom: 0 }} />
          <div className="space-y-1.5">
            <Skeleton width="12rem" height="1.125rem" style={{ marginBottom: 0 }} />
            <Skeleton width="8.5rem" height="0.75rem" style={{ marginBottom: 0 }} />
          </div>
        </div>
        <Skeleton variant="rect" width="9rem" height="2.125rem" style={{ marginBottom: 0, borderRadius: '0.5rem' }} />
      </SkeletonCard>
      <TabsSkeleton count={7} pill />
      <StatGridSkeleton count={4} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SkeletonCard className="space-y-2.5">
          <Skeleton width="9rem" height="0.9375rem" style={{ marginBottom: 0 }} />
          <SkeletonLine width="90%" mb="0" />
          <SkeletonLine width="75%" mb="0" />
          <SkeletonLine width="60%" mb="0" />
        </SkeletonCard>
        <SkeletonCard className="space-y-2.5">
          <Skeleton width="9rem" height="0.9375rem" style={{ marginBottom: 0 }} />
          <SkeletonLine width="85%" mb="0" />
          <SkeletonLine width="70%" mb="0" />
          <SkeletonLine width="55%" mb="0" />
        </SkeletonCard>
      </div>
    </SkeletonShell>
  )
}

export function SettingsPageSkeleton() {
  return (
    <SkeletonShell label="Loading settings">
      <div className="max-w-3xl space-y-5">
        <HeaderSkeleton titleWidth="8rem" subtitleWidth="" />
        <Skeleton variant="rect" height="2.5rem" style={{ marginBottom: 0, borderRadius: '0.625rem' }} />
        {[4, 1, 2, 5].map((rows, groupIdx) => (
          <div key={groupIdx} className="space-y-2">
            <Skeleton width="7.5rem" height="0.6875rem" style={{ marginBottom: 0 }} />
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)]">
              {Array.from({ length: rows }).map((_, rowIdx) => (
                <div key={rowIdx} className="flex items-center gap-3 p-3.5">
                  <Skeleton variant="rect" width="2.25rem" height="2.25rem" style={{ marginBottom: 0, borderRadius: '0.5rem' }} />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton width="10rem" height="0.875rem" style={{ marginBottom: 0 }} />
                    <Skeleton width="16rem" height="0.6875rem" style={{ marginBottom: 0 }} />
                  </div>
                  <Skeleton width="1rem" height="1rem" style={{ marginBottom: 0 }} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </SkeletonShell>
  )
}

export function SuperAdminPageSkeleton() {
  const path = typeof window !== 'undefined' ? window.location.pathname : '/super-admin'
  if (path.endsWith('/schools')) {
    return (
      <SkeletonShell label="Loading institutions">
        <HeaderSkeleton titleWidth="12rem" subtitleWidth="16rem" hasBack actions={1} />
        <FilterBarSkeleton inputs={3} />
        <SkeletonCards count={6} />
      </SkeletonShell>
    )
  }
  if (path.endsWith('/payments') || path.endsWith('/accounts') || path.endsWith('/sms')) {
    return <TablePageSkeleton label="Loading super admin records" columns={6} rows={7} actions={1} filters={2} />
  }
  if (path.endsWith('/requests') || path.endsWith('/subscriptions')) {
    return (
      <SkeletonShell label="Loading super admin panel">
        <HeaderSkeleton titleWidth="12rem" subtitleWidth="15rem" hasBack />
        <StatGridSkeleton count={3} />
        <SkeletonCards count={4} />
      </SkeletonShell>
    )
  }
  if (path.endsWith('/add-school')) {
    return <FormPageSkeleton label="Loading create school" fields={6} />
  }
  if (path.endsWith('/database') || path.endsWith('/status') || path.endsWith('/account')) {
    return (
      <SkeletonShell label="Loading system panel">
        <HeaderSkeleton titleWidth="12rem" subtitleWidth="15rem" hasBack actions={1} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard className="space-y-3">
            <Skeleton width="8rem" height="1rem" style={{ marginBottom: 0 }} />
            <SkeletonLine width="90%" mb="0" />
            <SkeletonLine width="70%" mb="0" />
          </SkeletonCard>
          <SkeletonCard className="space-y-3">
            <Skeleton width="8rem" height="1rem" style={{ marginBottom: 0 }} />
            <SkeletonLine width="85%" mb="0" />
            <SkeletonLine width="65%" mb="0" />
          </SkeletonCard>
        </div>
      </SkeletonShell>
    )
  }
  return (
    <SkeletonShell label="Loading super admin dashboard">
      <Skeleton variant="rect" height="6.25rem" style={{ marginBottom: 0, borderRadius: '1.5rem' }} />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {Array.from({ length: 10 }).map((_, i) => (
          <SkeletonCard key={i} className="space-y-2.5">
            <Skeleton variant="rect" width="2.25rem" height="2.25rem" style={{ marginBottom: 0, borderRadius: '0.375rem' }} />
            <Skeleton width="65%" height="0.875rem" style={{ marginBottom: 0 }} />
            <SkeletonLine width="90%" height="0.625rem" mb="0" />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonShell>
  )
}
