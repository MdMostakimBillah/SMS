import React, { useMemo, useState, useCallback, useEffect } from 'react'
import { Check, Search, Users, Layers, CheckCircle2, AlertTriangle, FileSpreadsheet, Printer } from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { toBnNum } from '@/lib/i18n'
import { usePermission } from '@/hooks/usePermission'
import { useClassTeacherScope } from '@/hooks/useClassTeacherScope'
import { useAdmissionStore } from '@/store/admissionStore'
import { useClassStore, getClassOptions, buildSectionsMap } from '@/store/classStore'
import { useFeeStore } from '@/store/feeStore'
import { isMatchingSession } from '@/lib/classStudentCount'
import { computeCategoryFeeStatuses, type FeePaidStatus } from '@/lib/feeStatus'
import { XLSX } from '@/lib/excelExport'
import { printRawHTML } from '@/lib/pdf'
import { getPDFBranding, pdfLogoHTML } from '@/lib/pdfBranding'
import { escapeHtml } from '@/lib/sanitize'
import { PaginationControls } from '@/components/shared/PaginationControls'

const MONTH_LABELS = [
  { en: 'January', bn: 'জানুয়ারি' },
  { en: 'February', bn: 'ফেব্রুয়ারি' },
  { en: 'March', bn: 'মার্চ' },
  { en: 'April', bn: 'এপ্রিল' },
  { en: 'May', bn: 'মে' },
  { en: 'June', bn: 'জুন' },
  { en: 'July', bn: 'জুলাই' },
  { en: 'August', bn: 'আগস্ট' },
  { en: 'September', bn: 'সেপ্টেম্বর' },
  { en: 'October', bn: 'অক্টোবর' },
  { en: 'November', bn: 'নভেম্বর' },
  { en: 'December', bn: 'ডিসেম্বর' },
]

const selectCls =
  'h-[2.125rem] text-[0.75rem] px-[0.625rem] rounded-[0.5rem] border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] font-medium outline-none focus:border-[var(--brand)] cursor-pointer transition-colors'

/**
 * Displays per-student Paid (✓) / Due status across every fee category.
 * Intentionally omits all monetary amounts so Class Teachers only see payment status.
 */
export const FeeStatusTab = React.memo(function FeeStatusTab() {
  const bn = useBn()
  const { canExport, canPrint } = usePermission()
  const { isOwnClassScope, assignedSections, filterStudents } = useClassTeacherScope()
  const allAdmissionStudents = useAdmissionStore((s) => s.students)
  const { classes, institution } = useClassStore()
  const { feeCategories: categories, structures, payments, generateWaivers } = useFeeStore()

  const waivers = useMemo(
    () => generateWaivers(allAdmissionStudents),
    [generateWaivers, structures, payments, allAdmissionStudents]
  )

  const allAvailableSessions = useMemo(() => {
    const set = new Set<string>()
    if (institution?.currentSession) set.add(institution.currentSession)
    for (const s of institution?.sessions || []) if (s) set.add(s)
    for (const st of structures) if (st.academicYear) set.add(st.academicYear)
    for (const std of allAdmissionStudents) if (std.academicYear) set.add(std.academicYear)
    return Array.from(set).sort().reverse()
  }, [institution, structures, allAdmissionStudents])

  const [fSession, setFSession] = useState(() => institution?.currentSession || '')
  const [fClass, setFClass] = useState('')
  const [fSection, setFSection] = useState('')
  const [fType, setFType] = useState<'monthly' | 'onetime' | 'yearly' | ''>('')
  const [fCategory, setFCategory] = useState('')
  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth())
  const [fStatus, setFStatus] = useState<'all' | 'paid' | 'due'>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(30)

  const scopedClasses = useMemo(() => {
    if (!isOwnClassScope) return classes
    const map = new Map<string, (typeof classes)[number]>()
    for (const { cls, section } of assignedSections) {
      const existing = map.get(cls.id)
      if (existing) {
        if (!existing.sections.some((s) => s.id === section.id)) {
          existing.sections.push(section)
        }
      } else {
        map.set(cls.id, { ...cls, sections: [section] })
      }
    }
    return Array.from(map.values())
  }, [isOwnClassScope, classes, assignedSections])

  const classOptions = useMemo(() => getClassOptions(scopedClasses), [scopedClasses])
  const sectionsMap = useMemo(() => buildSectionsMap(scopedClasses), [scopedClasses])
  const sectionOptions = useMemo(() => (fClass ? sectionsMap[fClass] || [] : []), [fClass, sectionsMap])

  const activeStudents = useMemo(() => {
    const base = allAdmissionStudents.filter(
      (s) =>
        (!s.status || s.status === 'approved') &&
        s.active !== false &&
        (!fSession || !s.academicYear || isMatchingSession(s.academicYear, fSession))
    )
    const byScope = filterStudents(base)
    return byScope.filter((s) => {
      if (fClass && s.class !== fClass) return false
      if (fSection && s.section !== fSection) return false
      return true
    })
  }, [allAdmissionStudents, fSession, filterStudents, fClass, fSection])

  const { feeCategories, rows: computedRows } = useMemo(
    () =>
      computeCategoryFeeStatuses({
        students: activeStudents,
        categories,
        structures,
        payments,
        waivers,
        classes,
        session: fSession,
        selectedMonth,
        feeTypeFilter: fType,
        categoryFilter: fCategory,
      }),
    [activeStudents, categories, structures, payments, waivers, classes, fSession, selectedMonth, fType, fCategory]
  )

  // All category choices for dropdown (before fCategory narrows it down)
  const allCategoryChoices = useMemo(() => {
    const { feeCategories: allCats } = computeCategoryFeeStatuses({
      students: activeStudents,
      categories,
      structures,
      payments,
      waivers,
      classes,
      session: fSession,
      selectedMonth,
      feeTypeFilter: fType,
    })
    return allCats
  }, [activeStudents, categories, structures, payments, waivers, classes, fSession, selectedMonth, fType])

  const filteredRows = useMemo(() => {
    let list = computedRows
    if (fStatus === 'paid') list = list.filter((r) => r.overall === 'paid')
    else if (fStatus === 'due') list = list.filter((r) => r.overall === 'due')
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      list = list.filter(
        ({ student: s }) =>
          s.nameEn.toLowerCase().includes(q) ||
          s.nameBn.includes(search.trim()) ||
          s.id.toLowerCase().includes(q) ||
          s.roll.toLowerCase().includes(q) ||
          s.phone.includes(search.trim())
      )
    }
    return list
  }, [computedRows, fStatus, search])

  useEffect(() => {
    setPage(1)
  }, [fSession, fClass, fSection, fType, fCategory, selectedMonth, fStatus, search])

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / perPage))
  const activePage = Math.min(page, totalPages)
  const paginatedRows = useMemo(
    () => filteredRows.slice((activePage - 1) * perPage, activePage * perPage),
    [filteredRows, activePage, perPage]
  )

  const summary = useMemo(() => {
    let paidStudents = 0
    let dueStudents = 0
    for (const r of computedRows) {
      if (r.overall === 'paid') paidStudents++
      else if (r.overall === 'due') dueStudents++
    }
    return {
      totalStudents: computedRows.length,
      categoryCount: feeCategories.length,
      paidStudents,
      dueStudents,
    }
  }, [computedRows, feeCategories.length])

  const num = (v: number | string) => (bn ? toBnNum(v) : String(v))

  const statusLabelText = useCallback(
    (st: FeePaidStatus) => {
      if (st === 'paid') return bn ? '✓ পরিশোধ' : '✓ Paid'
      if (st === 'due') return bn ? 'বকেয়া' : 'Due'
      return '—'
    },
    [bn]
  )

  const handleExportExcel = useCallback(() => {
    const data = filteredRows.map(({ student: s, statuses, overall }, idx) => {
      const row: Record<string, string | number> = {
        '#': idx + 1,
        'Student ID': s.id,
        Roll: s.roll || '',
        Name: bn ? s.nameBn || s.nameEn : s.nameEn,
        Class: s.class,
        Section: s.section || '',
        Phone: s.phone || '',
      }
      for (const cat of feeCategories) {
        row[bn ? cat.nameBn || cat.name : cat.name] = statusLabelText(statuses[cat.key] || 'na')
      }
      row[bn ? 'সর্বমোট স্ট্যাটাস' : 'Overall Status'] = statusLabelText(overall)
      return row
    })

    const ws = XLSX.utils.json_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Fee Status')
    XLSX.writeFile(wb, `class_fee_status_${new Date().toISOString().split('T')[0]}.xlsx`)
  }, [filteredRows, feeCategories, bn, statusLabelText])

  const handlePrint = useCallback(() => {
    const brand = getPDFBranding()
    const headers = [
      '#',
      bn ? 'রোল' : 'Roll',
      bn ? 'শিক্ষার্থী' : 'Student',
      bn ? 'শ্রেণি' : 'Class',
      bn ? 'মোবাইল' : 'Phone',
      ...feeCategories.map((c) => escapeHtml(bn ? c.nameBn || c.name : c.name)),
      bn ? 'মোট' : 'Overall',
    ]
    const bodyRows = filteredRows
      .map(({ student: s, statuses, overall }, idx) => {
        const catCells = feeCategories
          .map((c) => {
            const st = statuses[c.key] || 'na'
            if (st === 'paid') return '<td style="text-align:center;color:#16a34a;font-weight:700">&#10003;</td>'
            if (st === 'due') return `<td style="text-align:center;color:#dc2626;font-weight:600">${bn ? 'বকেয়া' : 'Due'}</td>`
            return '<td style="text-align:center;color:#94a3b8">—</td>'
          })
          .join('')
        const ovCell =
          overall === 'paid'
            ? `<td style="text-align:center;color:#16a34a;font-weight:700">&#10003; ${bn ? 'পরিশোধ' : 'Paid'}</td>`
            : overall === 'due'
              ? `<td style="text-align:center;color:#dc2626;font-weight:600">${bn ? 'বকেয়া' : 'Due'}</td>`
              : '<td style="text-align:center;color:#94a3b8">—</td>'
        return `<tr>
          <td style="text-align:center">${idx + 1}</td>
          <td style="text-align:center">${escapeHtml(s.roll || '—')}</td>
          <td>${escapeHtml(bn ? s.nameBn || s.nameEn : s.nameEn)}</td>
          <td>${escapeHtml(`${s.class}${s.section ? ` - ${s.section}` : ''}`)}</td>
          <td>${escapeHtml(s.phone || '—')}</td>
          ${catCells}
          ${ovCell}
        </tr>`
      })
      .join('')

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(bn ? 'শ্রেণি ফি স্ট্যাটাস' : 'Class Fee Status')}</title>
      <style>
        body{font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#0f172a}
        table{width:100%;border-collapse:collapse;font-size:12px;margin-top:14px}
        th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}
        th{background:#f8fafc;font-weight:600;text-align:center}
        .hdr{display:flex;align-items:center;gap:12px;border-bottom:2px solid #e2e8f0;padding-bottom:10px}
      </style></head><body>
      <div class="hdr">${pdfLogoHTML(brand, 44)}<div>
        <div style="font-size:16px;font-weight:700">${escapeHtml(brand.schoolName)}</div>
        <div style="font-size:12px;color:#475569">${escapeHtml(bn ? 'ফি স্ট্যাটাস তালিকা (পরিশোধ / বকেয়া)' : 'Fee Payment Status List (Paid / Due)')} — ${escapeHtml(bn ? MONTH_LABELS[selectedMonth].bn : MONTH_LABELS[selectedMonth].en)}</div>
      </div></div>
      <table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${bodyRows}</tbody></table>
      </body></html>`
    printRawHTML(html)
  }, [filteredRows, feeCategories, bn, selectedMonth])

  const renderStatusCell = (st: FeePaidStatus) => {
    if (st === 'paid') {
      return (
        <span
          title={bn ? 'পরিশোধিত' : 'Paid'}
          aria-label={bn ? 'পরিশোধিত' : 'Paid'}
          className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[var(--green-light)] text-[var(--green)]"
        >
          <Check size={13} strokeWidth={2.75} />
        </span>
      )
    }
    if (st === 'due') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[0.6875rem] font-semibold bg-[var(--red-light)] text-[var(--red)]">
          {bn ? 'বকেয়া' : 'Due'}
        </span>
      )
    }
    return <span className="text-xs text-[var(--text-muted)]">—</span>
  }

  return (
    <div className="space-y-4">
      {isOwnClassScope && (
        <div className="px-3.5 py-2 rounded-xl bg-[var(--brand-light)] border border-[var(--brand)]/25 text-xs text-[var(--brand)] font-medium flex flex-wrap items-center justify-between gap-2">
          <span>
            {assignedSections.length > 0
              ? `${bn ? 'শ্রেণি শিক্ষক স্কোপ:' : 'Class Teacher Scope:'} ${assignedSections.map((a) => `${bn ? a.cls.nameBn || a.cls.name : a.cls.name} (${a.section.name})`).join(', ')}`
              : bn
                ? 'আপনার জন্য এখনো কোনো শ্রেণি নির্ধারিত হয়নি।'
                : 'No class/section is assigned to you yet.'}
          </span>
          <span className="text-[0.6875rem] opacity-85">
            {bn ? 'শুধুমাত্র পরিশোধ (✓) ও বকেয়া অবস্থা দেখানো হচ্ছে' : 'Status only (Paid ✓ / Due — amounts hidden)'}
          </span>
        </div>
      )}

      {/* Non-monetary Count Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {[
          { label: bn ? 'মোট শিক্ষার্থী' : 'Students', value: num(summary.totalStudents), icon: Users, color: 'var(--brand)', bg: 'var(--brand-light)' },
          { label: bn ? 'ফি ক্যাটাগরি' : 'Fee Categories', value: num(summary.categoryCount), icon: Layers, color: 'var(--teal)', bg: 'var(--teal-light)' },
          { label: bn ? 'সম্পূর্ণ পরিশোধ' : 'All Paid', value: num(summary.paidStudents), icon: CheckCircle2, color: 'var(--green)', bg: 'var(--green-light)' },
          { label: bn ? 'বকেয়া আছে' : 'Due', value: num(summary.dueStudents), icon: AlertTriangle, color: 'var(--red)', bg: 'var(--red-light)' },
        ].map((card) => {
          const Icon = card.icon
          return (
            <div key={card.label} className="glass rounded-xl p-3 flex items-center gap-2.5 border border-[var(--border)]">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: card.bg }}>
                <Icon size={15} style={{ color: card.color }} />
              </div>
              <div className="min-w-0">
                <div className="text-base font-bold text-[var(--text-primary)] leading-none tabular-nums">{card.value}</div>
                <div className="text-[0.625rem] text-[var(--text-muted)] mt-1">{card.label}</div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Filters */}
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl p-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 flex-1 min-w-[11rem] h-[2.125rem] px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
          <Search size={13} className="text-[var(--text-muted)] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={bn ? 'নাম, রোল, আইডি, মোবাইল...' : 'Name, roll, ID, phone...'}
            className="w-full border-0 bg-transparent outline-none text-xs text-[var(--text-primary)]"
          />
        </div>

        <select value={fSession} onChange={(e) => setFSession(e.target.value)} className={selectCls} aria-label={bn ? 'শিক্ষাবর্ষ' : 'Session'}>
          <option value="">{bn ? 'সব শিক্ষাবর্ষ' : 'All Sessions'}</option>
          {allAvailableSessions.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        <select
          value={fClass}
          onChange={(e) => {
            setFClass(e.target.value)
            setFSection('')
          }}
          className={selectCls}
          aria-label={bn ? 'শ্রেণি' : 'Class'}
        >
          <option value="">{bn ? 'সব শ্রেণি' : 'All Classes'}</option>
          {classOptions.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        {fClass && (
          <select value={fSection} onChange={(e) => setFSection(e.target.value)} className={selectCls} aria-label={bn ? 'সেকশন' : 'Section'}>
            <option value="">{bn ? 'সব সেকশন' : 'All Sections'}</option>
            {sectionOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        )}

        <select
          value={fType}
          onChange={(e) => {
            setFType(e.target.value as 'monthly' | 'onetime' | 'yearly' | '')
            setFCategory('')
          }}
          className={selectCls}
          aria-label={bn ? 'ফি ধরন' : 'Fee Type'}
        >
          <option value="">{bn ? 'সব ধরন' : 'All Fee Types'}</option>
          <option value="monthly">{bn ? 'মাসিক' : 'Monthly'}</option>
          <option value="yearly">{bn ? 'বাৎসরিক' : 'Yearly'}</option>
          <option value="onetime">{bn ? 'এককালীন' : 'One-time'}</option>
        </select>

        <select value={fCategory} onChange={(e) => setFCategory(e.target.value)} className={selectCls} aria-label={bn ? 'ফি ক্যাটাগরি' : 'Fee Category'}>
          <option value="">{bn ? 'সব ক্যাটাগরি' : 'All Fee Categories'}</option>
          {allCategoryChoices.map((c) => (
            <option key={c.key} value={c.key}>{bn ? c.nameBn || c.name : c.name}</option>
          ))}
        </select>

        <select
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(Number(e.target.value))}
          className={selectCls}
          aria-label={bn ? 'মাস' : 'Month'}
        >
          {MONTH_LABELS.map((m, idx) => (
            <option key={m.en} value={idx}>{bn ? m.bn : m.en}</option>
          ))}
        </select>

        <select
          value={fStatus}
          onChange={(e) => setFStatus(e.target.value as 'all' | 'paid' | 'due')}
          className={selectCls}
          aria-label={bn ? 'অবস্থা' : 'Status'}
        >
          <option value="all">{bn ? 'সব অবস্থা' : 'All Status'}</option>
          <option value="paid">{bn ? '✓ পরিশোধ' : '✓ Paid'}</option>
          <option value="due">{bn ? 'বকেয়া' : 'Due'}</option>
        </select>

        <div className="flex items-center gap-1.5 ml-auto">
          {canExport('finance.fees.status') && (
            <button
              type="button"
              onClick={handleExportExcel}
              className="h-[2.125rem] px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--brand)] cursor-pointer flex items-center gap-1"
            >
              <FileSpreadsheet size={13} />
              Excel
            </button>
          )}
          {canPrint('finance.fees.status') && (
            <button
              type="button"
              onClick={handlePrint}
              className="h-[2.125rem] px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--brand)] cursor-pointer flex items-center gap-1"
            >
              <Printer size={13} />
              {bn ? 'প্রিন্ট' : 'Print'}
            </button>
          )}
        </div>
      </div>

      {/* Paid / Due Status Table (No amounts) */}
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl overflow-hidden">
        <div className="overflow-x-auto max-h-[65vh]">
          <table className="w-full border-collapse text-xs min-w-[38rem]">
            <thead className="sticky top-0 z-10 bg-[var(--bg-secondary)] border-b border-[var(--border)]">
              <tr>
                <th className="py-2.5 px-3 text-center text-[0.625rem] font-semibold text-[var(--text-muted)] uppercase">#</th>
                <th className="py-2.5 px-3 text-center text-[0.625rem] font-semibold text-[var(--text-muted)] uppercase">{bn ? 'রোল' : 'Roll'}</th>
                <th className="py-2.5 px-3 text-left text-[0.625rem] font-semibold text-[var(--text-muted)] uppercase">{bn ? 'শিক্ষার্থী' : 'Student'}</th>
                <th className="py-2.5 px-3 text-left text-[0.625rem] font-semibold text-[var(--text-muted)] uppercase">{bn ? 'শ্রেণি / সেকশন' : 'Class / Section'}</th>
                <th className="py-2.5 px-3 text-left text-[0.625rem] font-semibold text-[var(--text-muted)] uppercase">{bn ? 'মোবাইল' : 'Phone'}</th>
                {feeCategories.map((cat) => (
                  <th
                    key={cat.key}
                    className="py-2.5 px-3 text-center text-[0.625rem] font-semibold text-[var(--text-muted)] uppercase whitespace-nowrap"
                  >
                    {bn ? cat.nameBn || cat.name : cat.name}
                  </th>
                ))}
                <th className="py-2.5 px-3 text-center text-[0.625rem] font-semibold text-[var(--text-muted)] uppercase">
                  {bn ? 'সার্বিক' : 'Overall'}
                </th>
              </tr>
            </thead>
            <tbody>
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={6 + feeCategories.length} className="p-10 text-center text-[var(--text-muted)]">
                    <Users size={26} className="block mx-auto mb-2 opacity-30" />
                    {bn ? 'কোনো শিক্ষার্থী বা ফি ক্যাটাগরি পাওয়া যায়নি' : 'No students or fee categories found'}
                  </td>
                </tr>
              ) : (
                paginatedRows.map(({ student: s, statuses, overall }, idx) => (
                  <tr key={s.id} className="border-b border-[var(--border)] hover:bg-[var(--bg-secondary)]/60">
                    <td className="py-2.5 px-3 text-center text-[var(--text-muted)] font-semibold">
                      {(activePage - 1) * perPage + idx + 1}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-[var(--text-secondary)]">{s.roll || '—'}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[var(--text-primary)]">{bn ? s.nameBn || s.nameEn : s.nameEn}</div>
                      <div className="text-[0.625rem] font-mono text-[var(--text-muted)]">{s.id}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[var(--text-secondary)] whitespace-nowrap">
                      {s.class}{s.section ? ` - ${s.section}` : ''}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[var(--text-secondary)] whitespace-nowrap">{s.phone || '—'}</td>
                    {feeCategories.map((cat) => (
                      <td key={cat.key} className="py-2.5 px-3 text-center">
                        {renderStatusCell(statuses[cat.key] || 'na')}
                      </td>
                    ))}
                    <td className="py-2.5 px-3 text-center">
                      {overall === 'paid' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.6875rem] font-semibold bg-[var(--green-light)] text-[var(--green)]">
                          <Check size={11} strokeWidth={2.75} />
                          {bn ? 'পরিশোধ' : 'Paid'}
                        </span>
                      ) : overall === 'due' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[0.6875rem] font-semibold bg-[var(--red-light)] text-[var(--red)]">
                          {bn ? 'বকেয়া' : 'Due'}
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-3 pb-2">
          <PaginationControls
            page={activePage}
            setPage={setPage}
            perPage={perPage}
            setPerPage={setPerPage}
            total={filteredRows.length}
            totalPages={totalPages}
            isBn={bn}
            perPageOptions={[20, 30, 50, 100]}
          />
        </div>
      </div>
    </div>
  )
})
