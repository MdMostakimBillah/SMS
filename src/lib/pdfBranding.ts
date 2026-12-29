import { useClassStore } from '@/store/classStore'
import { resolveMediaUrl } from '@/lib/api'
import { escapeHtml } from '@/lib/sanitize'
import { brandLogoStaticSVG } from '@/lib/brandLogo'

export interface PDFBranding {
  logo: string
  schoolName: string
  schoolNameBn: string
  address: string
  phone: string
  email: string
  brandColor: string
}

export function getPDFBranding(): PDFBranding {
  const { institution } = useClassStore.getState()
  return {
    logo: institution.logo || '',
    schoolName: institution.name || 'SOMONNOY',
    schoolNameBn: institution.nameBn || '',
    address: institution.address || '',
    phone: institution.phone || '',
    email: institution.email || '',
    brandColor: institution.lightColors?.brand || '#6366f1',
  }
}

export function pdfLogoHTML(b: PDFBranding, size = 32, showLogo = true): string {
  if (!showLogo) return ''
  const resolved = resolveMediaUrl(b.logo)
  if (resolved) {
    return `<img src="${escapeHtml(resolved)}" style="width:${size}px;height:${size}px;border-radius:7px;object-fit:contain" />`
  }
  return brandLogoStaticSVG(size)
}

export function pdfHeaderHTML(
  b: PDFBranding,
  opts?: { showAddress?: boolean; extraMeta?: string; showLogo?: boolean }
): string {
  const showAddress = opts?.showAddress !== false
  const showLogo = opts?.showLogo !== false
  return `<div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:7px;border-bottom:2px solid ${b.brandColor};margin-bottom:7px">
  <div style="display:flex;align-items:center;gap:10px">
    ${pdfLogoHTML(b, 32, showLogo)}
    <div>
      <div style="font-size:13px;font-weight:700;color:${b.brandColor}">${escapeHtml(b.schoolName)}</div>
      ${showAddress && b.address ? `<div style="font-size:8px;color:#888">${escapeHtml(b.address)}</div>` : ''}
    </div>
  </div>
  <div style="text-align:right;font-size:8px;color:#666;line-height:1.7">
    <div>Printed: ${new Date().toLocaleDateString()}</div>
    ${escapeHtml(opts?.extraMeta || '')}
  </div>
</div>`
}

export function pdfFooterHTML(isBn: boolean): string {
  return `<div style="margin-top:10px;padding-top:7px;border-top:1px solid #ddd;display:flex;justify-content:space-between;font-size:8px;color:#888">
  <span style="font-size:7px;color:#999">Powered by SOMONNOY</span>
  <div style="display:flex;gap:50px">
    <div style="text-align:center"><div style="width:110px;height:1px;background:#333;margin-bottom:3px"></div>${isBn ? 'প্রধান শিক্ষক' : 'Principal'}</div>
    <div style="text-align:center"><div style="width:110px;height:1px;background:#333;margin-bottom:3px"></div>${isBn ? 'অফিস সিল' : 'Office Seal'}</div>
  </div>
</div>`
}

export function pdfBrandCSS(b: PDFBranding): string {
  const darken = (hex: string, amount: number): string => {
    const num = parseInt(hex.replace('#', ''), 16)
    const r = Math.max(0, (num >> 16) - amount)
    const g = Math.max(0, ((num >> 8) & 0x00ff) - amount)
    const bv = Math.max(0, (num & 0x0000ff) - amount)
    return `#${(r << 16 | g << 8 | bv).toString(16).padStart(6, '0')}`
  }
  const darker = darken(b.brandColor, 30)

  return `
    .pdf-hdr { display:flex; align-items:center; justify-content:space-between; padding-bottom:7px; border-bottom:2px solid ${b.brandColor}; margin-bottom:7px; }
    .pdf-logo { width:32px; height:32px; background:${b.brandColor}; border-radius:7px; display:flex; align-items:center; justify-content:center; color:#fff; font-size:14px; font-weight:700; }
    .pdf-meta { text-align:right; font-size:8px; color:#666; line-height:1.7; }
    .pdf-ttl { text-align:center; font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:1px; margin-bottom:6px; }
    th { background:${b.brandColor}; color:#fff; border-color:${darker}; }
    .ftr { margin-top:10px; padding-top:7px; border-top:1px solid #ddd; display:flex; justify-content:space-between; font-size:8px; color:#888; }
  `
}

export function pdfPersonPhotoTh(isBn: boolean, style = 'width:34px;text-align:center'): string {
  return `<th style="${style}">${isBn ? 'ছবি' : 'Photo'}</th>`
}

export function pdfPersonPhotoHTML(
  photo: string | null | undefined,
  fallbackName = '',
  size = 24
): string {
  const resolved = resolveMediaUrl(photo)
  if (resolved) {
    return `<img src="${escapeHtml(resolved)}" alt="" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;display:block;margin:0 auto;border:1px solid #cbd5e1" />`
  }
  const initial = escapeHtml(fallbackName.trim().charAt(0).toUpperCase())
  const fontSize = Math.max(9, Math.round(size * 0.42))
  return `<div style="width:${size}px;height:${size}px;border-radius:50%;background:#f1f5f9;border:1px solid #cbd5e1;color:#64748b;display:flex;align-items:center;justify-content:center;margin:0 auto;font-size:${fontSize}px;font-weight:700">${initial || '&#128100;'}</div>`
}

export function pdfPersonPhotoTd(
  photo: string | null | undefined,
  fallbackName = '',
  size = 24,
  tdStyle = 'text-align:center;vertical-align:middle;width:34px'
): string {
  return `<td style="${tdStyle}">${pdfPersonPhotoHTML(photo, fallbackName, size)}</td>`
}

export function pdfPersonBoxPhotoHTML(
  photo: string | null | undefined,
  brandColor: string,
  width = 56,
  height = 68,
  label = 'Photo'
): string {
  const resolved = resolveMediaUrl(photo)
  if (resolved) {
    return `<img src="${escapeHtml(resolved)}" alt="" style="width:${width}px;height:${height}px;border-radius:4px;object-fit:cover;border:1px solid #94a3b8;flex-shrink:0;" />`
  }
  return `<div style="width:${width}px;height:${height}px;border-radius:4px;border:1.5px dashed ${brandColor}30;display:flex;align-items:center;justify-content:center;background:${brandColor}06;flex-shrink:0;"><span style="font-size:0.5rem;color:#9ca3af;">${escapeHtml(label)}</span></div>`
}

export interface TablePDFColumnDef {
  key: string
  label: string
  labelBn: string
}

export interface TablePDFRow {
  cells: Record<string, string | number>
  photo?: string | null
  photoFallbackName?: string
  isSummary?: boolean
}

export interface BuildGenericTablePDFParams {
  title: string
  orientation: 'portrait' | 'landscape'
  isBn: boolean
  headers: string[]
  rows: TablePDFRow[]
  includeImage: boolean
  imageMode?: 'person' | 'logo'
  emptyRows?: number
  emptyColumns?: string[]
  preview?: boolean
  totalCount?: number
  previewLimit?: number
}

export function resolvePDFHeaders(
  selectedCols: string[],
  columns: TablePDFColumnDef[],
  isBn: boolean
): string[] {
  return selectedCols.map((key) => {
    const col = columns.find((c) => c.key === key)
    return col ? (isBn ? col.labelBn : col.label) : key
  })
}

export function buildGenericTablePDF(params: BuildGenericTablePDFParams): {
  bodyHTML: string
  css: string
} {
  const {
    title,
    orientation,
    isBn,
    headers,
    rows,
    includeImage,
    imageMode = 'person',
    emptyRows = 0,
    emptyColumns = [],
    preview = false,
    totalCount,
    previewLimit = 20,
  } = params

  const b = getPDFBranding()
  const isPersonMode = imageMode === 'person'
  const showPersonPhotoCol = isPersonMode && includeImage
  const showHeaderLogo = isPersonMode ? true : includeImage
  const logoHtml = pdfLogoHTML(b, preview ? 28 : 32, showHeaderLogo)

  const css = `@page{size:${orientation};margin:5mm}*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Segoe UI',Tahoma,sans-serif;font-size:11px;color:#1a1a1a;background:#fff;padding:5mm}.hdr{display:flex;align-items:center;gap:16px;border-bottom:3px solid ${b.brandColor};padding-bottom:10px;margin-bottom:12px}.sname{font-size:16px;font-weight:700;color:${b.brandColor}}.saddr{font-size:10px;color:#666}.ttl{font-size:14px;font-weight:700;color:${b.brandColor};margin:10px 0}table{width:100%;border-collapse:collapse;font-size:10px}th{background:${b.brandColor};color:#fff;padding:5px 7px;text-align:center;font-weight:600}td{padding:4px 7px;border-bottom:1px solid #e0e0e0;text-align:center}tr:nth-child(even){background:#f8f9fa}.ftr{margin-top:12px;font-size:9px;color:#999;text-align:right}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact;color-adjust:exact}}`

  const thStyle = preview
    ? ` style="background:${b.brandColor};color:#fff;padding:4px 6px;text-align:center;font-weight:600"`
    : ''
  const headerCells =
    (showPersonPhotoCol ? `<th${thStyle || ' style="width:34px;text-align:center"'}>${isBn ? 'ছবি' : 'Photo'}</th>` : '') +
    headers.map((h) => `<th${thStyle}>${escapeHtml(h)}</th>`).join('') +
    emptyColumns.map((ec) => `<th${thStyle}>${escapeHtml(ec || (isBn ? '(ফাঁকা)' : '(Empty)'))}</th>`).join('')

  const tdStyleAttr = preview ? ' style="padding:3px 6px;border-bottom:1px solid #e0e0e0;text-align:center"' : ''
  const colgroup =
    emptyColumns.length > 0
      ? `<colgroup>${emptyColumns.map(() => '<col style="width:24px">').join('')}</colgroup>`
      : ''

  const bodyRows = rows
    .map((r) => {
      const rowAttr = r.isSummary ? ' style="font-weight:700;border-top:2px solid #333;background:#f0f0f0"' : ''
      const photoCell = showPersonPhotoCol
        ? r.isSummary
          ? `<td${tdStyleAttr}></td>`
          : pdfPersonPhotoTd(
              r.photo,
              r.photoFallbackName || '',
              preview ? 22 : 24,
              preview ? 'padding:3px 6px;border-bottom:1px solid #e0e0e0;text-align:center' : 'text-align:center;vertical-align:middle;width:34px'
            )
        : ''
      const dataCells = headers
        .map((h) => `<td${tdStyleAttr}>${escapeHtml(String(r.cells[h] ?? ''))}</td>`)
        .join('')
      const extraCells = emptyColumns.map(() => `<td${tdStyleAttr}></td>`).join('')
      return `<tr${rowAttr}>${photoCell}${dataCells}${extraCells}</tr>`
    })
    .join('')

  const fillerRows =
    !preview && emptyRows > 0
      ? Array.from({ length: emptyRows })
          .map(() => {
            const pCell = showPersonPhotoCol ? '<td>&nbsp;</td>' : ''
            const cCells = headers.map(() => '<td>&nbsp;</td>').join('')
            const eCells = emptyColumns.map(() => '<td>&nbsp;</td>').join('')
            return `<tr>${pCell}${cCells}${eCells}</tr>`
          })
          .join('')
      : ''

  if (preview) {
    const overflowNote =
      totalCount !== undefined && totalCount > previewLimit
        ? `<div style="font-size:9px;color:#999;margin-top:6px;text-align:center">... ${
            isBn ? `আরও ${totalCount - previewLimit} টি রেকর্ড` : `and ${totalCount - previewLimit} more records`
          }</div>`
        : ''
    const bodyHTML = `<div style="font-family:'Segoe UI',Tahoma,sans-serif;font-size:11px;color:#1a1a1a"><div style="display:flex;align-items:center;gap:12px;border-bottom:3px solid ${b.brandColor};padding-bottom:8px;margin-bottom:10px">${logoHtml}<div><div style="font-size:14px;font-weight:700;color:${b.brandColor}">${escapeHtml(b.schoolName)}</div><div style="font-size:9px;color:#666">${escapeHtml(b.address)}</div></div></div><div style="font-size:13px;font-weight:700;color:${b.brandColor};margin:8px 0">${escapeHtml(title)}</div><table style="width:100%;border-collapse:collapse;font-size:10px">${colgroup}<thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>${overflowNote}</div>`
    return { bodyHTML, css }
  }

  const genDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  const bodyHTML = `<div class="hdr">${logoHtml}<div><div class="sname">${escapeHtml(b.schoolName)}</div><div class="saddr">${escapeHtml(b.address)}</div></div></div><div class="ttl">${escapeHtml(title)}</div><table>${colgroup}<thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}${fillerRows}</tbody></table><div class="ftr">Generated: ${genDate}</div>`
  return { bodyHTML, css }
}
