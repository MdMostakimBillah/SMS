import React, { useCallback } from 'react'
import { GenericPDFOptionsModal } from './GenericPDFOptionsModal'
import type { GenericPDFOptionsResult } from './GenericPDFOptionsModal'
import {
  buildAttendancePDFHTML,
  type AttendancePDFOptions,
  type AttendanceRecord,
} from '@/pages/attendance/pdfTemplates/attendanceBatchTemplate'

export type { AttendancePDFOptions, AttendanceRecord }

interface Props {
  count: number
  isBn: boolean
  type: 'student' | 'employee'
  records: AttendanceRecord[]
  dateFrom: string
  dateTo: string
  rangeDays: string[]
  onClose: () => void
  onDownload: (opts: AttendancePDFOptions) => void
}

export const AttendancePDFOptionsModal = React.memo(function AttendancePDFOptionsModal({
  count,
  isBn,
  type,
  records,
  dateFrom,
  dateTo,
  rangeDays,
  onClose,
  onDownload,
}: Props) {
  const generateAttendanceHTML = useCallback(
    (opts: GenericPDFOptionsResult): string =>
      buildAttendancePDFHTML({ type, records, dateFrom, dateTo, rangeDays, opts }),
    [type, records, dateFrom, dateTo, rangeDays]
  )

  const previewRenderer = useCallback(
    (opts: GenericPDFOptionsResult) => generateAttendanceHTML(opts),
    [generateAttendanceHTML]
  )

  return (
    <GenericPDFOptionsModal
      columns={[]}
      defaultTitle={type === 'student' ? 'Student Monthly Attendance' : 'Employee Monthly Attendance'}
      defaultTitleBn={type === 'student' ? 'শিক্ষার্থীদের মাসিক উপস্থিতি' : 'কর্মচারীদের মাসিক উপস্থিতি'}
      recordLabel={type === 'student' ? 'students' : 'employees'}
      recordLabelBn={type === 'student' ? 'জন শিক্ষার্থী' : 'জন কর্মচারী'}
      count={count}
      isBn={isBn}
      showColumns={false}
      previewRenderer={previewRenderer}
      onClose={onClose}
      onDownload={(opts) =>
        onDownload({
          title: opts.title,
          selectedCols: [],
          emptyRows: 0,
          orientation: opts.orientation,
          isBn: opts.isBn,
          includeImage: opts.includeImage,
        })
      }
    />
  )
})
