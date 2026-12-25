import type { PDFColumnDef } from '@/components/shared/GenericPDFOptionsModal'

export type ReportCategory = 'students' | 'teachers' | 'attendance' | 'finance' | 'exams'

export interface ReportFilterState {
  search: string
  classFilter: string
  statusFilter: string
  fromDate: string
  toDate: string
  personType: 'students' | 'teachers'
  financeType: 'all' | 'fee' | 'expense' | 'other' | 'store'
  examId: string
}

export interface ReportSummaryCard {
  label: string
  value: string
  color: string
}

export interface ReportColumn {
  key: string
  label: string
  labelBn: string
  align?: 'left' | 'center' | 'right'
  default?: boolean
}

export type ReportRow = Record<string, string | number>

export interface BuiltReportData {
  titleEn: string
  titleBn: string
  recordLabelEn: string
  recordLabelBn: string
  columns: ReportColumn[]
  pdfColumns: PDFColumnDef[]
  rows: ReportRow[]
  summary: ReportSummaryCard[]
}
