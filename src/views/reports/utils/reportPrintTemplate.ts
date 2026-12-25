import { getPDFBranding, pdfHeaderHTML, pdfFooterHTML, pdfBrandCSS } from '@/lib/pdfBranding'
import { escapeHtml } from '@/lib/sanitize'
import type { GenericPDFOptionsResult } from '@/components/shared/GenericPDFOptionsModal'
import type { ReportColumn, ReportRow } from '../types'

export function buildReportPrintHTML(
  columns: ReportColumn[],
  rows: ReportRow[],
  opts: GenericPDFOptionsResult
): string {
  const branding = getPDFBranding()
  const activeCols = columns.filter((c) => opts.selectedCols.includes(c.key))
  const emptyCols = opts.emptyColumns || []
  const isBn = opts.isBn

  const thCells = activeCols
    .map(
      (c) =>
        `<th style="text-align:${c.align || 'left'}">${escapeHtml(isBn ? c.labelBn : c.label)}</th>`
    )
    .join('')
  const extraThs = emptyCols
    .map((h) => `<th style="text-align:center">${escapeHtml(h)}</th>`)
    .join('')

  const dataRowsHtml = rows
    .map((row, idx) => {
      const cells = activeCols
        .map((c) => {
          const val = row[c.key] ?? ''
          return `<td style="text-align:${c.align || 'left'}">${escapeHtml(String(val))}</td>`
        })
        .join('')
      const blanks = emptyCols.map(() => `<td></td>`).join('')
      return `<tr><td style="text-align:center;color:#64748b">${idx + 1}</td>${cells}${blanks}</tr>`
    })
    .join('')

  const emptyRowsHtml = Array.from({ length: opts.emptyRows || 0 }, () => {
    const cells = activeCols.map(() => `<td>&nbsp;</td>`).join('')
    const blanks = emptyCols.map(() => `<td></td>`).join('')
    return `<tr><td></td>${cells}${blanks}</tr>`
  }).join('')

  return `
    ${pdfHeaderHTML(branding, { extraMeta: `${isBn ? 'মোট রেকর্ড:' : 'Records:'} ${rows.length}`, showLogo: opts.includeImage !== false })}
    <div class="pdf-ttl">${escapeHtml(opts.title)}</div>
    <table>
      <thead>
        <tr>
          <th style="width:28px;text-align:center">#</th>
          ${thCells}
          ${extraThs}
        </tr>
      </thead>
      <tbody>
        ${dataRowsHtml}
        ${emptyRowsHtml}
      </tbody>
    </table>
    ${pdfFooterHTML(isBn)}
  `
}

export function getReportPrintCSS(orientation: 'portrait' | 'landscape'): string {
  const branding = getPDFBranding()
  return `
    @page { size: A4 ${orientation}; margin: 0; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Inter', 'Noto Sans Bengali', 'Hind Siliguri', sans-serif; color: #1e293b; background: #fff; font-size: 10.5px; padding: 10mm; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; font-size: 9.5px; }
    tr:nth-child(even) td { background: #f8fafc; }
    ${pdfBrandCSS(branding)}
  `
}
