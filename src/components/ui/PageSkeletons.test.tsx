import type { ReactElement } from 'react'
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import {
  AccountingReportSkeleton,
  AdmissionPageSkeleton,
  AnalyticsPageSkeleton,
  AssignmentsPageSkeleton,
  AttendancePageSkeleton,
  ClassesPageSkeleton,
  DetailPageSkeleton,
  ExamDashboardSkeleton,
  ExamStepSkeleton,
  FinancePageSkeleton,
  FormPageSkeleton,
  HostelPageSkeleton,
  HRPageSkeleton,
  IdCardsPageSkeleton,
  LedgerPageSkeleton,
  LibraryPageSkeleton,
  MessagesPageSkeleton,
  NoticeBoardPageSkeleton,
  NotificationsPageSkeleton,
  OnlinePageSkeleton,
  PayrollPageSkeleton,
  PortalPageSkeleton,
  ReportsPageSkeleton,
  SettingsPageSkeleton,
  StorePageSkeleton,
  StudentsHubSkeleton,
  SuperAdminPageSkeleton,
  SyllabusPageSkeleton,
  TablePageSkeleton,
  TeachersHubSkeleton,
  TransportPageSkeleton,
} from './PageSkeletons'

describe('PageSkeletons', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('renders distinct layout-specific skeletons with accessible status labels', () => {
    const cases: Array<[ReactElement, string]> = [
      [<StudentsHubSkeleton key="1" />, 'Loading student management'],
      [<TeachersHubSkeleton key="2" />, 'Loading teacher management'],
      [<TablePageSkeleton key="3" label="Loading students" />, 'Loading students'],
      [<AdmissionPageSkeleton key="4" />, 'Loading student admission'],
      [<FormPageSkeleton key="5" label="Loading add teacher" />, 'Loading add teacher'],
      [<DetailPageSkeleton key="6" />, 'Loading profile details'],
      [<IdCardsPageSkeleton key="7" />, 'Loading ID cards'],
      [<AttendancePageSkeleton key="8" />, 'Loading attendance'],
      [<HRPageSkeleton key="9" />, 'Loading HR and staff'],
      [<PayrollPageSkeleton key="10" />, 'Loading payroll'],
      [<ExamDashboardSkeleton key="11" />, 'Loading exams dashboard'],
      [<ExamStepSkeleton key="12" step="marksheet" />, 'Loading exam marksheet'],
      [<SyllabusPageSkeleton key="13" />, 'Loading syllabus'],
      [<AssignmentsPageSkeleton key="14" />, 'Loading assignments'],
      [<OnlinePageSkeleton key="15" />, 'Loading online classes'],
      [<StorePageSkeleton key="16" />, 'Loading school store'],
      [<LibraryPageSkeleton key="17" />, 'Loading library'],
      [<TransportPageSkeleton key="18" />, 'Loading transport'],
      [<HostelPageSkeleton key="19" />, 'Loading hostel'],
      [<LedgerPageSkeleton key="20" label="Loading expenses" />, 'Loading expenses'],
      [<AccountingReportSkeleton key="21" />, 'Loading accounting report'],
      [<AnalyticsPageSkeleton key="22" />, 'Loading analytics'],
      [<ReportsPageSkeleton key="23" />, 'Loading reports'],
      [<MessagesPageSkeleton key="24" />, 'Loading messages'],
      [<NoticeBoardPageSkeleton key="25" />, 'Loading notice board'],
      [<NotificationsPageSkeleton key="26" />, 'Loading notifications'],
      [<PortalPageSkeleton key="27" label="Loading parent portal" />, 'Loading parent portal'],
      [<SettingsPageSkeleton key="28" />, 'Loading settings'],
    ]

    for (const [ui, expectedLabel] of cases) {
      const { unmount } = render(ui)
      expect(screen.getByLabelText(expectedLabel)).toHaveAttribute('role', 'status')
      unmount()
    }
  })

  it('adapts ClassesPageSkeleton to ?tab= query parameter', () => {
    const first = render(<ClassesPageSkeleton />)
    expect(screen.getByTestId('skeleton-institution')).toBeInTheDocument()
    first.unmount()

    window.history.replaceState(null, '', '/i/edutech/admin/classes?tab=classes')
    const second = render(<ClassesPageSkeleton />)
    expect(screen.getByTestId('skeleton-cards')).toBeInTheDocument()
    second.unmount()

    window.history.replaceState(null, '', '/i/edutech/admin/classes?tab=routine')
    const third = render(<ClassesPageSkeleton />)
    expect(screen.getByTestId('skeleton-table')).toBeInTheDocument()
    third.unmount()
  })

  it('adapts FinancePageSkeleton to ?view= query parameter', () => {
    const hub = render(<FinancePageSkeleton />)
    expect(screen.getByLabelText('Loading fee management')).toHaveAttribute('role', 'status')
    hub.unmount()

    window.history.replaceState(null, '', '/i/edutech/admin/finance?view=collect')
    const collect = render(<FinancePageSkeleton />)
    expect(screen.getByLabelText('Loading fee collection')).toHaveAttribute('role', 'status')
    expect(screen.getByTestId('skeleton-form')).toBeInTheDocument()
    collect.unmount()

    window.history.replaceState(null, '', '/i/edutech/admin/finance?view=dues')
    const dues = render(<FinancePageSkeleton />)
    expect(screen.getByLabelText('Loading finance dues')).toHaveAttribute('role', 'status')
    expect(screen.getByTestId('skeleton-table')).toBeInTheDocument()
    dues.unmount()
  })

  it('adapts SuperAdminPageSkeleton to the active subpage path', () => {
    window.history.replaceState(null, '', '/super-admin')
    const home = render(<SuperAdminPageSkeleton />)
    expect(screen.getByLabelText('Loading super admin dashboard')).toHaveAttribute('role', 'status')
    home.unmount()

    window.history.replaceState(null, '', '/super-admin/schools')
    const schools = render(<SuperAdminPageSkeleton />)
    expect(screen.getByLabelText('Loading institutions')).toHaveAttribute('role', 'status')
    expect(screen.getByTestId('skeleton-cards')).toBeInTheDocument()
    schools.unmount()

    window.history.replaceState(null, '', '/super-admin/payments')
    const payments = render(<SuperAdminPageSkeleton />)
    expect(screen.getByLabelText('Loading super admin records')).toHaveAttribute('role', 'status')
    expect(screen.getByTestId('skeleton-table')).toBeInTheDocument()
    payments.unmount()
  })
})
