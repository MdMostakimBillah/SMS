import { getPDFBranding, pdfLogoHTML, pdfPersonPhotoTh, pdfPersonPhotoTd } from '@/lib/pdfBranding'
import { escapeHtml } from '@/lib/sanitize'
import type { GenericPDFOptionsResult } from '@/components/shared/GenericPDFOptionsModal'

export interface AttendancePDFOptions {
  title: string
  selectedCols: string[]
  emptyRows: number
  orientation: 'portrait' | 'landscape'
  isBn: boolean
  includeImage?: boolean
}

export interface AttendanceRecord {
  id: string
  nameEn: string
  nameBn?: string
  photo?: string
  class?: string
  section?: string
  dept?: string
  designation?: string
  days: Array<{
    date: string
    status: 'present' | 'absent' | 'on-leave'
    isWeeklyHoliday?: boolean
  }>
}

export function buildAttendancePDFHTML({
  type,
  records,
  dateFrom,
  dateTo,
  rangeDays,
  opts,
}: {
  type: 'student' | 'employee'
  records: AttendanceRecord[]
  dateFrom: string
  dateTo: string
  rangeDays: string[]
  opts: Pick<GenericPDFOptionsResult, 'title' | 'orientation' | 'isBn'> & { includeImage?: boolean }
}): string {
  const { title, orientation, isBn: optsIsBn } = opts
  const showPhoto = opts.includeImage !== false
  const brand = getPDFBranding()

  const generateRow = (record: AttendanceRecord, idx: number) => {
    const p = record.days.filter((d) => d.status === 'present').length
    const a = record.days.filter((d) => d.status === 'absent').length
    const l = record.days.filter((d) => d.status === 'on-leave' && !d.isWeeklyHoliday).length
    const w = record.days.filter((d) => d.isWeeklyHoliday).length

    const dayGrid = rangeDays
      .map((ds) => {
        const dayData = record.days.find((d) => d.date === ds)
        if (dayData?.isWeeklyHoliday)
          return '<td style="width:16px;height:14px;text-align:center;font-size:7px;background:#f3e8ff;color:#8b5cf6;border:0.5px solid #e5e7eb">W</td>'
        if (dayData?.status === 'present')
          return '<td style="width:16px;height:14px;text-align:center;font-size:7px;background:#d1fae5;color:#059669;border:0.5px solid #e5e7eb">P</td>'
        if (dayData?.status === 'absent')
          return '<td style="width:16px;height:14px;text-align:center;font-size:7px;background:#fee2e2;color:#dc2626;border:0.5px solid #e5e7eb">A</td>'
        return '<td style="width:16px;height:14px;text-align:center;font-size:7px;background:#fef3c7;color:#d97706;border:0.5px solid #e5e7eb">L</td>'
      })
      .join('')

    const photoTd = showPhoto
      ? pdfPersonPhotoTd(record.photo, record.nameEn || record.nameBn || '', 20, 'padding:2px;text-align:center;vertical-align:middle')
      : ''

    const nameCol = type === 'student'
      ? `<td style="padding:4px;font-size:9px;font-weight:500">${escapeHtml(optsIsBn ? record.nameBn || record.nameEn : record.nameEn)}</td>
         <td style="padding:4px;font-size:8px">${escapeHtml(record.class || '')}</td>
         <td style="padding:4px;font-size:8px">${escapeHtml(record.section || '—')}</td>`
      : `<td style="padding:4px;font-size:9px;font-weight:500">${escapeHtml(optsIsBn ? record.nameBn || record.nameEn : record.nameEn)}</td>
         <td style="padding:4px;font-size:8px">${escapeHtml(record.dept || '')}</td>
         <td style="padding:4px;font-size:8px">${escapeHtml(record.designation || '—')}</td>`

    return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
      <td style="padding:4px;font-size:9px">${idx + 1}</td>
      ${photoTd}
      <td style="padding:4px;font-size:8px;font-family:monospace;color:${brand.brandColor}">${escapeHtml(record.id)}</td>
      ${nameCol}
      <td style="padding:4px;text-align:center;font-size:8px;font-weight:600;color:#059669">${p}</td>
      <td style="padding:4px;text-align:center;font-size:8px;font-weight:600;color:#dc2626">${a}</td>
      <td style="padding:4px;text-align:center;font-size:8px;font-weight:600;color:#d97706">${l}</td>
      <td style="padding:4px;text-align:center;font-size:8px;font-weight:600;color:#8b5cf6">${w}</td>
      ${dayGrid}
    </tr>`
  }

  const rowsHtml = records.map((r, i) => generateRow(r, i)).join('')

  const dayHeaders = rangeDays
    .map((ds) => {
      const dayNum = ds.slice(8, 10)
      const dayName = new Date(ds).toLocaleDateString('en', { weekday: 'narrow' })
      return `<th style="width:16px;padding:2px;font-size:6px;text-align:center">${dayNum}<br/>${dayName}</th>`
    })
    .join('')

  const headerLabel = type === 'student' ? 'Student Monthly Attendance' : 'Employee Monthly Attendance'
  const headerLabelBn = type === 'student' ? 'শিক্ষার্থীদের মাসিক উপস্থিতি' : 'কর্মচারীদের মাসিক উপস্থিতি'
  const countLabel = type === 'student' ? 'students' : 'employees'
  const countLabelBn = type === 'student' ? 'জন শিক্ষার্থী' : 'জন কর্মচারী'

  const thCols = type === 'student'
    ? `<th style="width:100px">${optsIsBn ? 'নাম' : 'Name'}</th>
       <th style="width:35px">${optsIsBn ? 'শ্রেণি' : 'C'}</th>
       <th style="width:25px">${optsIsBn ? 'সে' : 'S'}</th>`
    : `<th style="width:100px">${optsIsBn ? 'নাম' : 'Name'}</th>
       <th style="width:60px">${optsIsBn ? 'বিভাগ' : 'Dept'}</th>
       <th style="width:60px">${optsIsBn ? 'পদবি' : 'Desig'}</th>`

  const photoTh = showPhoto ? pdfPersonPhotoTh(optsIsBn, 'width:28px;text-align:center') : ''

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escapeHtml(title)}</title>
<style>@page{size:A4 ${orientation};margin:6mm}*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:9px;color:#1a1a1a}.hdr{display:flex;align-items:center;gap:10px;padding-bottom:5px;border-bottom:2px solid ${brand.brandColor};margin-bottom:8px}.ttl{text-align:center;font-size:11px;font-weight:700;margin-bottom:3px}.sub{text-align:center;font-size:8px;color:#666;margin-bottom:8px}table{width:100%;border-collapse:collapse}th{background:${brand.brandColor};color:#fff;padding:3px;text-align:left;font-size:7px;font-weight:700;text-transform:uppercase;border:0.5px solid ${brand.brandColor}}td{padding:3px;border:0.5px solid #e5e7eb}tr.alt td{background:#f9fafb}.ftr{margin-top:8px;padding-top:5px;border-top:1px solid #ddd;display:flex;justify-content:space-between;font-size:7px;color:#888}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body>
<div class="hdr">${pdfLogoHTML(brand, 28)}<div><div style="font-size:11px;font-weight:700;color:${brand.brandColor}">${escapeHtml(brand.schoolName)}</div><div style="font-size:7px;color:#888">${optsIsBn ? headerLabelBn : headerLabel}</div></div></div>
<div class="ttl">${escapeHtml(title)}</div>
<div class="sub">${optsIsBn ? 'মোট' : 'Total'}: ${records.length} ${optsIsBn ? countLabelBn : countLabel} · ${dateFrom} → ${dateTo} · ${rangeDays.length} ${optsIsBn ? 'দিন' : 'days'}</div>
<table><thead><tr>
  <th style="width:20px">#</th>
  ${photoTh}
  <th style="width:65px">ID</th>
  ${thCols}
  <th style="width:20px">P</th>
  <th style="width:20px">A</th>
  <th style="width:20px">L</th>
  <th style="width:20px">W</th>
  ${dayHeaders}
</tr></thead><tbody>${rowsHtml}</tbody></table>
<div class="ftr"><span>${escapeHtml(brand.schoolName)}</span><div>${optsIsBn ? 'মুদ্রণ:' : 'Printed:'} ${new Date().toLocaleDateString()}</div></div></body></html>`
}
