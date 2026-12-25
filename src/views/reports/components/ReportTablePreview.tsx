import React, { useMemo } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { PaginationControls } from '@/components/shared/PaginationControls'
import { toBnNum } from '@/lib/i18n'
import type { BuiltReportData } from '../types'

interface ReportTablePreviewProps {
  isBn: boolean
  report: BuiltReportData
  page: number
  perPage: number
  setPage: (p: number | ((prev: number) => number)) => void
  setPerPage: (n: number) => void
}

export const ReportTablePreview = React.memo(function ReportTablePreview({
  isBn,
  report,
  page,
  perPage,
  setPage,
  setPerPage,
}: ReportTablePreviewProps) {
  const total = report.rows.length
  const totalPages = Math.max(1, Math.ceil(total / perPage))
  const safePage = Math.min(page, totalPages)

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * perPage
    return report.rows.slice(start, start + perPage)
  }, [report.rows, safePage, perPage])

  const fmt = (n: number) => (isBn ? toBnNum(n) : String(n))

  return (
    <div className="card--premium rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {isBn ? report.titleBn : report.titleEn}
        </h3>
        <span className="text-xs text-[var(--text-muted)] tabular-nums">
          {fmt(total)} {isBn ? report.recordLabelBn : report.recordLabelEn}
        </span>
      </div>

      {total === 0 ? (
        <div className="py-12 px-4 text-center text-xs text-[var(--text-muted)]">
          <FileSpreadsheet size={30} className="mx-auto mb-2 opacity-35" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {isBn ? 'কোনো রেকর্ড পাওয়া যায়নি' : 'No Matching Records Found'}
          </p>
          <p className="mt-1 text-[var(--text-secondary)]">
            {isBn ? 'ফিল্টার বা তারিখের সীমা পরিবর্তন করে দেখুন।' : 'Try adjusting your search or filter criteria.'}
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--bg-secondary)] border-b border-[var(--border)] text-[var(--text-secondary)]">
                  <th className="py-2.5 px-4 font-semibold w-10 text-center">#</th>
                  {report.columns.map((col) => (
                    <th
                      key={col.key}
                      className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                      }`}
                    >
                      {isBn ? col.labelBn : col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {pagedRows.map((row, idx) => (
                  <tr
                    key={`${safePage}-${idx}`}
                    className="hover:bg-[var(--bg-secondary)]/50 transition-colors"
                  >
                    <td className="py-2.5 px-4 text-center text-[var(--text-muted)] tabular-nums">
                      {(safePage - 1) * perPage + idx + 1}
                    </td>
                    {report.columns.map((col) => (
                      <td
                        key={col.key}
                        className={`py-2.5 px-3 tabular-nums text-[var(--text-primary)] ${
                          col.align === 'right'
                            ? 'text-right font-medium'
                            : col.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                        }`}
                      >
                        {String(row[col.key] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 border-t border-[var(--border)] bg-[var(--bg-secondary)]/40">
            <PaginationControls
              page={safePage}
              setPage={setPage}
              perPage={perPage}
              setPerPage={(n) => {
                setPerPage(n)
                setPage(1)
              }}
              total={total}
              totalPages={totalPages}
              isBn={isBn}
            />
          </div>
        </>
      )}
    </div>
  )
})
