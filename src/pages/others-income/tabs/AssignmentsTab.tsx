import { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import { Edit, Trash2, Plus, MoreVertical, ChevronDown, FileSpreadsheet, FileText, Eye } from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { usePermission } from '@/hooks/usePermission'
import { useOthersIncomeStore, type OthersIncomeAssignment } from '@/store/othersIncomeStore'
import { useSessionStudents } from '@/store/admissionStore'
import { DeleteConfirmDialog } from '@/components/shared/DeleteConfirmDialog'
import { PaginationControls } from '@/components/shared/PaginationControls'
import { AssignmentModal } from '../modals/AssignmentModal'
import { toBnNum } from '@/lib/i18n'
import { MONTH_NAMES, MONTH_NAMES_BN } from '@/store/transportStore'
import { XLSX } from '@/lib/excelExport'
import { openPrintWindow } from '@/lib/pdf'
import { buildGenericTablePDF, resolvePDFHeaders, type TablePDFRow } from '@/lib/pdfBranding'
import { GenericPDFOptionsModal } from '@/components/shared/GenericPDFOptionsModal'
import type { PDFColumnDef, GenericPDFOptionsResult } from '@/components/shared/GenericPDFOptionsModal'
import ModernCheckbox from '@/components/ui/ModernCheckbox'

interface Props {
  searchQuery: string
}

export const AssignmentsTab = ({ searchQuery }: Props) => {
  const bn = useBn()
  const { canCreate, canEdit, canDelete, canExport } = usePermission()
  const { categories, assignments, deleteAssignment, toggleAssignmentActive } = useOthersIncomeStore()
  const students = useSessionStudents()

  const [showModal, setShowModal] = useState(false)
  const [editItem, setEditItem] = useState<OthersIncomeAssignment | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)
  const [showActionMenu, setShowActionMenu] = useState(false)
  const [showPdfModal, setShowPdfModal] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const actionMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!showActionMenu) return
    const h = (e: MouseEvent) => {
      if (actionMenuRef.current && !actionMenuRef.current.contains(e.target as Node)) setShowActionMenu(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [showActionMenu])

  const enriched = useMemo(() => {
    return assignments.map((a) => {
      const student = students.find((s) => s.id === a.studentId)
      const cat = categories.find((c) => c.id === a.categoryId)
      return {
        ...a,
        studentName: student ? (bn ? student.nameBn || student.nameEn : student.nameEn) : a.studentId,
        studentNameBn: student?.nameBn || student?.nameEn || a.studentId,
        studentNameEn: student?.nameEn || a.studentId,
        className: student?.class || '',
        section: student?.section || '',
        roll: student?.roll || '',
        categoryName: cat ? (bn ? cat.nameBn || cat.name : cat.name) : '—',
        categoryNameBn: cat?.nameBn || cat?.name || '—',
        amount: cat?.amount || 0,
        type: cat?.type || 'monthly',
        monthLabels: a.months.map((m) => bn ? MONTH_NAMES_BN[m] : MONTH_NAMES[m]),
      }
    })
  }, [assignments, students, categories, bn])

  const filtered = useMemo(() => {
    let list = enriched
    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      list = list.filter(
        (a) =>
          (a.studentName && a.studentName.toLowerCase().includes(q)) ||
          (a.studentNameBn && a.studentNameBn.includes(q)) ||
          (a.studentNameEn && a.studentNameEn.toLowerCase().includes(q)) ||
          (a.categoryName && a.categoryName.toLowerCase().includes(q)) ||
          (a.categoryNameBn && a.categoryNameBn.includes(q)) ||
          (a.roll && a.roll.includes(q)) ||
          (a.className && a.className.toLowerCase().includes(q))
      )
    }
    return list
  }, [enriched, searchQuery])

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage))
  const paginated = filtered.slice((page - 1) * perPage, page * perPage)

  useEffect(() => { setPage(1) }, [searchQuery, perPage])

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages)
    }
  }, [page, totalPages])

  useEffect(() => { setSelected(new Set()) }, [searchQuery, perPage])

  useEffect(() => {
    if (selected.size === 0) return
    const validIds = new Set(paginated.map((a) => a.id))
    setSelected((prev) => {
      const next = new Set<string>()
      for (const id of prev) { if (validIds.has(id)) next.add(id) }
      return next.size === prev.size ? prev : next
    })
  }, [paginated])

  const toggleAll = useCallback(() => {
    if (selected.size === paginated.length) {
      setSelected(new Set())
    } else {
      setSelected(new Set(paginated.map((a) => a.id)))
    }
  }, [selected.size, paginated])

  const fmt = (n: number) => (bn ? `৳${toBnNum(n)}` : `৳${n.toLocaleString()}`)

  const handleExportExcel = () => {
    const data = selected.size > 0 ? filtered.filter((a) => selected.has(a.id)) : filtered
    const rows = data.map((a) => ({
      [bn ? 'ছাত্র' : 'Student']: bn ? (a.studentNameBn || a.studentNameEn) : a.studentNameEn,
      [bn ? 'ক্যাটাগরি' : 'Category']: a.categoryName,
      [bn ? 'পরিমাণ' : 'Amount']: a.amount,
      [bn ? 'ধরন' : 'Type']: a.type === 'monthly' ? (bn ? 'মাসিক' : 'Monthly') : (bn ? 'এককালীন' : 'One-time'),
      [bn ? 'মাস' : 'Months']: a.monthLabels.join(', '),
      [bn ? 'স্ট্যাটাস' : 'Status']: a.isActive ? (bn ? 'সক্রিয়' : 'Active') : (bn ? 'নিষ্ক্রিয়' : 'Inactive'),
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, bn ? 'অন্যান্য আয় বরাদ্দ' : 'Others Income Assignments')
    XLSX.writeFile(wb, `others-income-assignments-${new Date().toISOString().split('T')[0]}.xlsx`)
    setShowActionMenu(false)
  }

  const pdfColumns: PDFColumnDef[] = useMemo(() => [
    { key: 'sn', label: 'S/N', labelBn: 'ক্রমিক', default: true },
    { key: 'student', label: 'Student', labelBn: 'ছাত্র', default: true },
    { key: 'category', label: 'Category', labelBn: 'ক্যাটাগরি', default: true },
    { key: 'amount', label: 'Amount', labelBn: 'পরিমাণ', default: true },
    { key: 'type', label: 'Type', labelBn: 'ধরন', default: true },
    { key: 'months', label: 'Months', labelBn: 'মাস', default: true },
  ], [])

  const buildPdfRow = useCallback((a: (typeof filtered)[number], cols: string[], idx: number): Record<string, string | number> => {
    const row: Record<string, string | number> = {}
    if (cols.includes('sn')) row[bn ? 'ক্রমিক' : 'S/N'] = idx + 1
    if (cols.includes('student')) row[bn ? 'ছাত্র' : 'Student'] = bn ? (a.studentNameBn || a.studentNameEn) : a.studentNameEn
    if (cols.includes('category')) row[bn ? 'ক্যাটাগরি' : 'Category'] = a.categoryName
    if (cols.includes('amount')) row[bn ? 'পরিমাণ' : 'Amount'] = a.amount
    if (cols.includes('type')) row[bn ? 'ধরন' : 'Type'] = a.type === 'monthly' ? (bn ? 'মাসিক' : 'Monthly') : (bn ? 'এককালীন' : 'One-time')
    if (cols.includes('months')) row[bn ? 'মাস' : 'Months'] = a.type === 'monthly' ? a.monthLabels.join(', ') : '—'
    return row
  }, [bn])

  const buildAssignmentsTablePDF = useCallback((opts: GenericPDFOptionsResult, preview: boolean) => {
    const photoById = new Map(students.map((s) => [s.id, s.photo]))
    const data = selected.size > 0 ? filtered.filter((a) => selected.has(a.id)) : filtered
    const rows: TablePDFRow[] = (preview ? data.slice(0, 20) : data).map((a, i) => ({
      cells: buildPdfRow(a, opts.selectedCols, i),
      photo: photoById.get(a.studentId),
      photoFallbackName: a.studentNameEn || a.studentNameBn || '',
    }))
    return buildGenericTablePDF({
      title: opts.title,
      orientation: opts.orientation,
      isBn: opts.isBn,
      headers: resolvePDFHeaders(opts.selectedCols, pdfColumns, opts.isBn),
      rows,
      includeImage: opts.includeImage,
      imageMode: 'person',
      emptyRows: opts.emptyRows,
      emptyColumns: opts.emptyColumns,
      preview,
      totalCount: data.length,
    })
  }, [filtered, selected, students, pdfColumns, buildPdfRow])

  const pdfPreviewRenderer = useCallback((opts: GenericPDFOptionsResult): string => {
    return buildAssignmentsTablePDF(opts, true).bodyHTML
  }, [buildAssignmentsTablePDF])

  const handlePdfDownload = useCallback((opts: GenericPDFOptionsResult) => {
    const { bodyHTML, css } = buildAssignmentsTablePDF(opts, false)
    openPrintWindow(opts.title, bodyHTML, { css })
  }, [buildAssignmentsTablePDF])

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {selected.size > 0 && (
            <span className="text-[11px] text-[var(--brand)] font-medium">{bn ? `${toBnNum(selected.size)} টি নির্বাচিত` : `${selected.size} selected`}</span>
          )}
          <span className="text-[12px] text-[var(--text-secondary)]">
            {bn ? `মোট: ${toBnNum(filtered.length)}টি বরাদ্দ` : `Total: ${filtered.length} assignments`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <button onClick={() => setShowActionMenu(!showActionMenu)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[0.75rem] font-medium bg-transparent border border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--brand)]/40 hover:text-[var(--brand)] transition-colors cursor-pointer">
              <MoreVertical size={13} />
              {bn ? 'অ্যাকশন' : 'Action'}
              <ChevronDown size={12} />
            </button>
            {showActionMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowActionMenu(false)} />
                <div ref={actionMenuRef} className="absolute top-full right-0 mt-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] shadow-[0_8px_24px_rgba(0,0,0,0.12)] min-w-[12.5rem] z-50 overflow-hidden">
                  {canExport('finance.others_income') && (
                    <button onClick={handleExportExcel} className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-[var(--text-primary)] cursor-pointer border-0 bg-transparent text-left hover:bg-[var(--green-light)] transition-colors">
                      <FileSpreadsheet size={14} className="text-[var(--green)]" />
                      {bn ? 'এক্সেল ডাউনলোড' : 'Download Excel'}
                    </button>
                  )}
                  {canExport('finance.others_income') && <div className="h-px bg-[var(--border)] mx-2" />}
                  {canExport('finance.others_income') && (
                    <button onClick={() => { setShowPdfModal(true); setShowActionMenu(false) }} className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-[var(--text-primary)] cursor-pointer border-0 bg-transparent text-left hover:bg-[var(--red-light)] transition-colors">
                      <FileText size={14} className="text-[var(--red)]" />
                      {bn ? 'পিডিএফ ডাউনলোড' : 'Download PDF'}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          {canCreate('finance.others_income') && (
            <button onClick={() => { setEditItem(null); setShowModal(true) }}
              className="h-8 px-3 flex items-center gap-1.5 rounded-lg bg-[var(--brand)] text-white text-[11px] font-medium border-none cursor-pointer hover:opacity-90 transition-opacity">
              <Plus size={13} /> {bn ? 'বরাদ্দ করুন' : 'Assign'}
            </button>
          )}
        </div>
      </div>

      <div className="rounded-[0.625rem] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-xs)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                <th className="py-2.5 pl-4 pr-2">
                  <ModernCheckbox checked={selected.size === paginated.length && paginated.length > 0} onChange={toggleAll} />
                </th>
                <th className="text-left py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'ছাত্র' : 'Student'}</th>
                <th className="text-left py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'ক্যাটাগরি' : 'Category'}</th>
                <th className="text-center py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'পরিমাণ' : 'Amount'}</th>
                <th className="text-center py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'ধরন' : 'Type'}</th>
                <th className="text-center py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'মাস' : 'Months'}</th>
                <th className="text-center py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'স্ট্যাটাস' : 'Status'}</th>
                <th className="text-center py-2.5 px-4 text-[0.6875rem] font-semibold text-[var(--text-secondary)] uppercase">{bn ? 'কার্যক্রম' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr><td colSpan={8} className="text-center py-12 text-[13px] text-[var(--text-muted)]">{bn ? 'কোনো বরাদ্দ পাওয়া যায়নি' : 'No assignments found'}</td></tr>
              ) : paginated.map((a) => (
                <tr key={a.id} className={`border-b border-[var(--border)] last:border-b-0 transition-colors hover:bg-[var(--surface)] ${selected.has(a.id) ? 'bg-[var(--brand)]/5' : ''}`}>
                  <td className="py-2.5 pl-3 pr-2">
                    <ModernCheckbox checked={selected.has(a.id)} onChange={() => {
                      setSelected((prev) => {
                        const next = new Set(prev)
                        if (next.has(a.id)) next.delete(a.id)
                        else next.add(a.id)
                        return next
                      })
                    }} />
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-[10px] font-bold text-white" style={{ background: 'var(--brand)' }}>
                        {a.studentNameEn?.charAt(0) || '?'}
                      </div>
                      <div>
                        <div className="text-[12px] font-semibold text-[var(--text-primary)]">{bn ? (a.studentNameBn || a.studentNameEn) : a.studentNameEn}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {a.className}{a.section ? ` - ${a.section}` : ''}{a.roll ? ` | ${bn ? 'রোল' : 'Roll'}: ${bn ? toBnNum(a.roll) : a.roll}` : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-[12px] text-[var(--text-primary)]">{a.categoryName}</td>
                  <td className="py-2.5 px-3 text-center text-[12px] font-bold text-[var(--brand)]">{fmt(a.amount)}</td>
                  <td className="py-2.5 px-3 text-center">
                    <span className={`inline-block text-[9px] font-bold uppercase px-2 py-0.5 rounded ${a.type === 'monthly' ? 'bg-[var(--teal-light)] text-[var(--teal)]' : 'bg-[var(--amber-light)] text-[var(--amber)]'}`}>
                      {a.type === 'monthly' ? (bn ? 'মাসিক' : 'Monthly') : (bn ? 'এককালীন' : 'One-time')}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {a.type === 'monthly' ? (
                      <div className="flex flex-wrap gap-0.5 justify-center">
                        {a.monthLabels.slice(0, 3).map((m, i) => (
                          <span key={i} className="text-[8px] px-1 py-px rounded bg-[var(--bg-secondary)] text-[var(--text-muted)]">{m}</span>
                        ))}
                        {a.monthLabels.length > 3 && <span className="text-[8px] px-1 py-px rounded bg-[var(--bg-secondary)] text-[var(--text-muted)]">+{a.monthLabels.length - 3}</span>}
                      </div>
                    ) : <span className="text-[10px] text-[var(--text-muted)]">—</span>}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className={`inline-block text-[9px] font-bold uppercase px-2 py-0.5 rounded ${a.isActive ? 'bg-[var(--green-light)] text-[var(--green)]' : 'bg-[var(--red-light)] text-[var(--red)]'}`}>
                      {a.isActive ? (bn ? 'সক্রিয়' : 'Active') : (bn ? 'নিষ্ক্রিয়' : 'Inactive')}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <div className="flex items-center gap-1 justify-center">
                      {canEdit('finance.others_income') && (
                        <button onClick={() => { setEditItem(assignments.find((x) => x.id === a.id) || null); setShowModal(true) }} className="p-1 rounded hover:bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--brand)] transition-colors">
                          <Edit size={13} />
                        </button>
                      )}
                      {canEdit('finance.others_income') && (
                        <button onClick={() => toggleAssignmentActive(a.id)} className="p-1 rounded hover:bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--amber)] transition-colors" title={a.isActive ? (bn ? 'নিষ্ক্রিয়' : 'Deactivate') : (bn ? 'সক্রিয়' : 'Activate')}>
                          <Eye size={13} />
                        </button>
                      )}
                      {canDelete('finance.others_income') && (
                        <button onClick={() => setDeleteId(a.id)} className="p-1 rounded hover:bg-[var(--surface)] text-[var(--text-secondary)] hover:text-red-500 transition-colors">
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <PaginationControls page={page} setPage={setPage} perPage={perPage} setPerPage={setPerPage} total={filtered.length} totalPages={totalPages} />

      {showModal && <AssignmentModal existing={editItem} onSaved={() => { setShowModal(false); setEditItem(null) }} onClose={() => { setShowModal(false); setEditItem(null) }} />}
      {deleteId && <DeleteConfirmDialog title={bn ? 'বরাদ্দ মুছে ফেলুন?' : 'Delete assignment?'} message={bn ? 'এই বরাদ্দটি স্থায়ীভাবে মুছে ফেলা হবে।' : 'This assignment will be permanently deleted.'} onConfirm={() => { deleteAssignment(deleteId); setDeleteId(null) }} onCancel={() => setDeleteId(null)} isBn={bn} />}
      {showPdfModal && <GenericPDFOptionsModal columns={pdfColumns} defaultTitle={bn ? 'অন্যান্য আয় বরাদ্দ' : 'Others Income Assignments'} defaultTitleBn="অন্যান্য আয় বরাদ্দ" recordLabel={bn ? 'বরাদ্দ' : 'assignment'} recordLabelBn="বরাদ্দ" count={selected.size > 0 ? selected.size : filtered.length} isBn={bn} previewRenderer={pdfPreviewRenderer} onDownload={(opts: GenericPDFOptionsResult) => { setShowPdfModal(false); handlePdfDownload(opts) }} onClose={() => setShowPdfModal(false)} />}
    </div>
  )
}
