import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  User,
  UserPlus,
  X,
  Search,
  Eye,
  Edit2,
  FileText,
  AlertTriangle,
  FileSpreadsheet,
  Users,
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  ChevronDown,
  MoreVertical,
  Trash2,
  FileJson,
} from 'lucide-react'
import { XLSX } from '@/lib/excelExport'
import { useBn } from '@/hooks/useBn'
import { useShallow } from 'zustand/shallow'
import { useTeacherStore } from '@/store/teacherStore'
import { useClassStore } from '@/store/classStore'
import { useAuth } from '@/contexts/AuthContext'
import { teachersApi } from '@/lib/api'
import { matchesGender, formatGender } from '@/lib/gender'
import { isLocalComputerMode } from '@/lib/storageMode'
import { apiErrorMessage } from '@/lib/teacherMappers'
import { flushPendingWrites } from '@/lib/storage'
import { flushVaultWrites } from '@/lib/vault/vault'
import { useWindowSize } from '@/hooks/useWindowSize'
import { useScrollLock } from '@/hooks/useScrollLock'
import { useNavPath } from '@/hooks/useNavPath'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { openPrintWindow } from '@/lib/pdf'
import { escapeHtml } from '@/lib/sanitize'
import { TeacherPDFOptionsModal } from '@/components/shared/TeacherPDFOptionsModal'
import { SkeletonTable } from '@/components/ui/Skeleton'
import { generateTeacherListPDF } from '@/pages/teachers/listPdfTemplate'
import type { TeacherListPDFOptions } from '@/pages/teachers/listPdfTemplate'
import type { Teacher, TeacherStatus } from '@/pages/teachers/types'
import { getPDFBranding, pdfLogoHTML } from '@/lib/pdfBranding'
import { BLOOD_GROUPS } from '@/lib/constants'
import ModernCheckbox from '@/components/ui/ModernCheckbox'
import { usePermission } from '@/hooks/usePermission'

const PER_PAGE_OPTS = [10, 20, 30, 50, 100, 200, 500, 1000]

export default function AllTeachersPage() {
  const navigate = useNavigate()
  const nav = useNavPath()
  const isBn = useBn()
  const { teachers, departments, subjects, legacyTeachers, legacyDepartments, serverSynced, syncing, syncError, syncFromServer, removeServerTeacher } = useTeacherStore(
    useShallow((s) => ({
      teachers: s.teachers,
      departments: s.departments,
      subjects: s.subjects,
      legacyTeachers: s.legacyTeachers,
      legacyDepartments: s.legacyDepartments,
      serverSynced: s.serverSynced,
      syncing: s.syncing,
      syncError: s.syncError,
      syncFromServer: s.syncFromServer,
      removeServerTeacher: s.removeServerTeacher,
    }))
  )
  const { institution } = useClassStore()
  const { user } = useAuth()
  /** Phase 7 RBAC policy: writes are school_admin/hr_admin only — super_admin is read-only. */
  const canWriteTeachers = user?.role !== 'super_admin'

  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 200)
  const [fDept, setFDept] = useState('')
  const [fGender, setFGender] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [fBlood, setFBlood] = useState('')
  const [fReligion, setFReligion] = useState('')
  const [perPage, setPerPage] = useState(20)
  const [page, setPage] = useState(1)
  const { isMobile } = useWindowSize()
  const { canView, canCreate, canEdit, canDelete } = usePermission()
  const [viewT, setViewT] = useState<Teacher | null>(null)
  const [delConfirm, setDelConfirm] = useState<string | null>(null)
  const [delError, setDelError] = useState('')
  const [showPDF, setShowPDF] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [showActionMenu, setShowActionMenu] = useState(false)
  const actionMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!serverSynced && !syncing && !syncError) {
      void syncFromServer()
    }
  }, [serverSynced, syncing, syncError, syncFromServer])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (actionMenuRef.current && !actionMenuRef.current.contains(event.target as Node)) {
        setShowActionMenu(false)
      }
    }
    if (showActionMenu) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showActionMenu])

  useScrollLock(viewT !== null || delConfirm !== null || showPDF)

  const filtered = useMemo(
    () =>
      teachers.filter((t) => {
        if (debouncedSearch) {
          const q = debouncedSearch.toLowerCase()
          if (
            !t.nameEn.toLowerCase().includes(q) &&
            !t.nameBn.includes(debouncedSearch) &&
            !t.id.includes(q) &&
            !t.phone.includes(q) &&
            !t.email.toLowerCase().includes(q) &&
            !t.nid.includes(q) &&
            !t.fatherNameEn.toLowerCase().includes(q) &&
            !t.motherNameEn.toLowerCase().includes(q) &&
            !t.fatherPhone.includes(q) &&
            !t.motherPhone.includes(q)
          )
            return false
        }
        if (fDept && t.departmentId !== fDept) return false
        if (fGender && !matchesGender(t.gender, fGender)) return false
        if (fStatus && t.status !== fStatus) return false
        if (fBlood && t.bloodGroup !== fBlood) return false
        if (fReligion && !t.religion.includes(fReligion)) return false
        return true
      }),
    [teachers, debouncedSearch, fDept, fGender, fStatus, fBlood, fReligion]
  )

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage))
  const sp = Math.min(page, totalPages)
  const paginated = useMemo(() => filtered.slice((sp - 1) * perPage, sp * perPage), [filtered, sp, perPage])

  const pageIds = paginated.map((t) => t.id)
  const allSel = pageIds.length > 0 && pageIds.every((id) => selected.includes(id))

  const toggleAll = useCallback(
    () => setSelected((p) => (allSel ? p.filter((id) => !pageIds.includes(id)) : [...new Set([...p, ...pageIds])])),
    [allSel, pageIds]
  )
  const toggleOne = useCallback((id: string) => setSelected((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])), [])

  const stats = useMemo(
    () => ({
      total: filtered.length,
      active: filtered.filter((t) => t.status === 'active').length,
      inactive: filtered.filter((t) => t.status === 'inactive').length,
      onLeave: filtered.filter((t) => t.status === 'on-leave').length,
    }),
    [filtered]
  )

  const clearFilters = useCallback(() => {
    setSearch('')
    setFDept('')
    setFGender('')
    setFStatus('')
    setFBlood('')
    setFReligion('')
    setPage(1)
  }, [])
  const hasFilter = search || fDept || fGender || fStatus || fBlood || fReligion

  const departmentMap = useMemo(() => {
    const map = new Map<string, typeof departments[0]>()
    // Server departments first; legacy backups keep old references resolvable
    // for the labeled legacy section only (main rows are server data).
    for (const d of [...legacyDepartments, ...departments]) map.set(d.id, d)
    return map
  }, [departments, legacyDepartments])

  const getDeptName = (id: string) => {
    const d = departmentMap.get(id)
    return d ? (isBn ? d.nameBn : d.name) : '—'
  }
  const getSubjectNames = (ids: string[]) => {
    return (
      ids
        .map((id) => {
          const s = subjects.find((x) => x.id === id)
          return s ? (isBn ? s.nameBn : s.name) : ''
        })
        .filter(Boolean)
        .join(', ') || '—'
    )
  }

  const handleDelete = useCallback(async (id: string) => {
    setDelError('')
    try {
      if (isLocalComputerMode()) {
        removeServerTeacher(id)
        flushPendingWrites()
        await flushVaultWrites()
        setDelConfirm(null)
        setViewT(null)
        return
      }
      try {
        await teachersApi.delete(id)
      } catch (delErr: any) {
        if (delErr?.status !== 404 && delErr?.statusCode !== 404) {
          throw delErr
        }
      }
      removeServerTeacher(id)
      flushPendingWrites()
      await flushVaultWrites()
      setDelConfirm(null)
      setViewT(null)
    } catch (err) {
      // Keep the dialog open and surface the refusal (401/403/404) — never
      // pretend the row was deleted when the server rejected it.
      setDelError(apiErrorMessage(err, isBn))
    }
  }, [removeServerTeacher, isBn])

  const statusBadge = (st: TeacherStatus) => {
    const m: Record<TeacherStatus, { b: string; c: string; l: string; lb: string }> = {
      active: { b: 'var(--brand-light)', c: 'var(--brand)', l: 'Active', lb: 'সক্রিয়' },
      inactive: { b: 'var(--bg-secondary)', c: 'var(--text-muted)', l: 'Inactive', lb: 'নিষ্ক্রিয়' },
      'on-leave': { b: 'var(--bg-secondary)', c: 'var(--text-secondary)', l: 'On Leave', lb: 'ছুটিতে' },
    }
    const x = m[st]
    return (
      <span
        className="text-[0.625rem] font-semibold px-[0.4375rem] py-[0.125rem] rounded-[0.625rem] whitespace-nowrap"
        style={{ background: x.b, color: x.c }}
      >
        {isBn ? x.lb : x.l}
      </span>
    )
  }

  const exportJson = useCallback(() => {
    const list = selected.length > 0 ? filtered.filter((t) => selected.includes(t.id)) : filtered
    const payload = {
      teachers: list,
      departments,
      subjects,
      designations: useTeacherStore.getState().designations,
      exportedAt: new Date().toISOString(),
      institution: getPDFBranding().schoolName,
    }
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(payload, null, 2))
    const downloadAnchor = document.createElement('a')
    downloadAnchor.setAttribute('href', dataStr)
    downloadAnchor.setAttribute('download', `teachers-backup-${new Date().toISOString().split('T')[0]}.json`)
    document.body.appendChild(downloadAnchor)
    downloadAnchor.click()
    downloadAnchor.remove()
    flushPendingWrites()
    void flushVaultWrites()
  }, [selected, filtered, departments, subjects])

  const exportExcel = useCallback(() => {
    const brand = getPDFBranding()
    const instName = brand.schoolName
    const instAddress = brand.address

    const list = selected.length > 0 ? filtered.filter((t) => selected.includes(t.id)) : filtered
    const teachersData = list.map((t, i) => ({
      '#': i + 1,
      'Teacher ID': t.id,
      'Name EN': t.nameEn,
      'Name BN': t.nameBn,
      Gender: formatGender(t.gender, false, false),
      Phone: t.phone,
      Email: t.email,
      Department: getDeptName(t.departmentId),
      Designation: t.designation,
      Qualification: t.qualification,
      Experience: t.experience,
      'Blood Group': t.bloodGroup,
      Religion: t.religion,
      'In Time': t.inTime,
      'Out Time': t.outTime,
      Salary: t.salary,
      'Joining Date': t.joiningDate,
      Status: t.status,
      Father: t.fatherNameEn,
      'Father Phone': t.fatherPhone,
      Mother: t.motherNameEn,
      'Mother Phone': t.motherPhone,
    }))

    const ws = XLSX.utils.json_to_sheet(teachersData)
    XLSX.utils.sheet_add_aoa(ws, [
      [instName],
      [instAddress],
      [],
    ], { origin: 'A1' })

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Teachers')
    XLSX.writeFile(wb, `teachers_${new Date().toISOString().split('T')[0]}.xlsx`)
  }, [selected, filtered, departments, isBn])

  const handlePDF = useCallback(
    (opts: TeacherListPDFOptions) => {
      const list = selected.length > 0 ? filtered.filter((t) => selected.includes(t.id)) : filtered
      const brand = getPDFBranding()
      const html = generateTeacherListPDF(list, { ...opts, institutionName: institution.name }, departments)
      openPrintWindow(opts.title || 'Teacher List', html, {
        css: `@page{size:A4 ${opts.orientation || 'landscape'};margin:8mm}*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:10px;color:#1a1a1a;background:#fff;padding:0}table{width:100%;border-collapse:collapse}th{background:${brand.brandColor};color:#fff;padding:5px;text-align:left;font-size:8px;font-weight:700;border:0.5px solid ${brand.brandColor}}td{padding:4px 5px;border:0.5px solid #e5e7eb;vertical-align:middle}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`,
      })
      setShowPDF(false)
    },
    [selected, filtered, departments]
  )

  const downloadSinglePDF = useCallback(
    (t: Teacher) => {
      const brand = getPDFBranding()
      const photoHtml = t.photo
        ? `<div style="text-align:center;margin-bottom:10px"><img src="${escapeHtml(t.photo)}" alt="${escapeHtml(t.nameEn)}" style="width:100px;height:120px;border-radius:8px;border:2px solid ${brand.brandColor};object-fit:cover" /></div>`
        : ''
      const html = `<div class="hdr">${pdfLogoHTML(brand, 36)}<div><div style="font-size:14px;font-weight:700;color:${brand.brandColor}">${escapeHtml(brand.schoolName)}</div><div style="font-size:9px;color:#888">Employee Profile</div></div></div>
${photoHtml}
<div class="ttl">${escapeHtml(t.nameEn)}</div>
<div class="sub">${escapeHtml(t.nameBn)} · ${escapeHtml(t.id)}</div>
<div class="info">
  <div><span class="lbl">${isBn ? 'পদবি' : 'Designation'}</span><span class="val">${escapeHtml(t.designation) || '—'}</span></div>
  <div><span class="lbl">${isBn ? 'বিভাগ' : 'Department'}</span><span class="val">${escapeHtml(getDeptName(t.departmentId))}</span></div>
  <div><span class="lbl">${isBn ? 'বিষয়' : 'Subjects'}</span><span class="val">${escapeHtml(getSubjectNames(t.subjectIds))}</span></div>
  <div><span class="lbl">${isBn ? 'লিঙ্গ' : 'Gender'}</span><span class="val">${formatGender(t.gender, isBn, false)}</span></div>
  <div><span class="lbl">${isBn ? 'মোবাইল' : 'Phone'}</span><span class="val">${escapeHtml(t.phone)}</span></div>
  <div><span class="lbl">Email</span><span class="val">${escapeHtml(t.email)}</span></div>
  <div><span class="lbl">${isBn ? 'ঠিকানা' : 'Address'}</span><span class="val">${escapeHtml(t.address)}</span></div>
  <div><span class="lbl">${isBn ? 'জন্ম তারিখ' : 'DOB'}</span><span class="val">${escapeHtml(t.dob)}</span></div>
  <div><span class="lbl">${isBn ? 'রক্তের গ্রুপ' : 'Blood'}</span><span class="val">${escapeHtml(t.bloodGroup)}</span></div>
  <div><span class="lbl">${isBn ? 'ধর্ম' : 'Religion'}</span><span class="val">${escapeHtml(t.religion)}</span></div>
  <div><span class="lbl">${isBn ? 'যোগ্যতা' : 'Qualification'}</span><span class="val">${escapeHtml(t.qualification)}</span></div>
  <div><span class="lbl">${isBn ? 'অভিজ্ঞতা' : 'Experience'}</span><span class="val">${escapeHtml(t.experience)}</span></div>
  <div><span class="lbl">${isBn ? 'যোগদানের তারিখ' : 'Joining Date'}</span><span class="val">${escapeHtml(t.joiningDate)}</span></div>
  <div><span class="lbl">${isBn ? 'বেতন' : 'Salary'}</span><span class="val">৳${t.salary.toLocaleString()}</span></div>
  <div><span class="lbl">${isBn ? 'ইন টাইম' : 'In Time'}</span><span class="val">${escapeHtml(t.inTime)}</span></div>
  <div><span class="lbl">${isBn ? 'আউট টাইম' : 'Out Time'}</span><span class="val">${escapeHtml(t.outTime)}</span></div>
  <div><span class="lbl">${isBn ? 'জাতীয় পরিচয়' : 'NID'}</span><span class="val">${escapeHtml(t.nid)}</span></div>
  <div><span class="lbl">${isBn ? 'অবস্থা' : 'Status'}</span><span class="val"><b style="color:${t.status === 'active' ? '#10b981' : t.status === 'inactive' ? '#ef4444' : '#f59e0b'}">${t.status === 'active' ? (isBn ? 'সক্রিয়' : 'Active') : t.status === 'inactive' ? (isBn ? 'নিষ্ক্রিয়' : 'Inactive') : isBn ? 'ছুটিতে' : 'On Leave'}</b></span></div>
</div>
<div style="margin-top:10px;padding-top:8px;border-top:1px solid #e5e7eb">
  <div style="font-size:11px;font-weight:600;margin-bottom:6px">${isBn ? 'অভিভাবক তথ্য' : 'Parent/Guardian Info'}</div>
  <div class="info">
    <div><span class="lbl">${isBn ? 'পিতার নাম' : 'Father'}</span><span class="val">${escapeHtml(t.fatherNameEn)}</span></div>
    <div><span class="lbl">${isBn ? 'পিতার মোবাইল' : 'Father Phone'}</span><span class="val">${escapeHtml(t.fatherPhone)}</span></div>
    <div><span class="lbl">${isBn ? 'মাতার নাম' : 'Mother'}</span><span class="val">${escapeHtml(t.motherNameEn)}</span></div>
    <div><span class="lbl">${isBn ? 'মাতার মোবাইল' : 'Mother Phone'}</span><span class="val">${escapeHtml(t.motherPhone)}</span></div>
  </div>
</div>
<div class="ftr"><span>${escapeHtml(brand.schoolName)}</span><div>${isBn ? 'মুদ্রণ:' : 'Printed:'} ${new Date().toLocaleDateString()}</div></div>`
      openPrintWindow(t.nameEn, html, {
        css: `@page{size:A4 portrait;margin:12mm}*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:11px;color:#1a1a1a}.hdr{display:flex;align-items:center;gap:12px;padding-bottom:7px;border-bottom:2px solid ${brand.brandColor};margin-bottom:12px}.ttl{text-align:center;font-size:14px;font-weight:700;margin:10px 0 4px}.sub{text-align:center;font-size:10px;color:#666;margin-bottom:12px}.info{display:grid;grid-template-columns:1fr 1fr;gap:6px 16px;margin-bottom:12px}.info div{display:flex;gap:8px;padding:4px 0;border-bottom:1px solid #f0f0f0}.info .lbl{font-size:10px;color:#888;width:100px;flex-shrink:0}.info .val{font-size:11px;font-weight:500;color:#1a1a1a}.ftr{margin-top:14px;padding-top:7px;border-top:1px solid #ddd;display:flex;justify-content:space-between;font-size:8px;color:#888}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`,
      })
    },
    [departments, isBn]
  )

  const sel =
    'px-[0.5625rem] py-[0.4375rem] rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] text-xs outline-none cursor-pointer'
  const sc = (left: string) => (isMobile ? {} : { position: 'sticky' as const, left, zIndex: 4, background: 'var(--bg-primary)' })

  return (
    <div className="flex flex-col h-[calc(100vh-60px)]">
      {showPDF && (
        <TeacherPDFOptionsModal
          count={selected.length || filtered.length}
          isBn={isBn}
          teachers={selected.length > 0 ? filtered.filter((t) => selected.includes(t.id)) : filtered}
          departments={departments}
          onClose={() => setShowPDF(false)}
          onDownload={handlePDF}
        />
      )}

      {viewT && createPortal(
        <div className="modal-overlay">
          <div className="modal-content modal-box max-h-[90vh] overflow-hidden flex flex-col shadow-[var(--shadow-lg)]" style={{ maxWidth: '35rem' }}>
            <div
              className="flex items-center justify-between px-[1.125rem] py-[0.875rem] border-b border-[var(--border)]"
              style={{ background: 'var(--brand-light)' }}
            >
              <div>
                <div className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">
                  {isBn ? viewT.nameBn || viewT.nameEn : viewT.nameEn}
                </div>
                <div className="text-[0.6875rem] text-[var(--brand)] font-mono">{viewT.id}</div>
              </div>
              <div className="flex items-center gap-2">
                {statusBadge(viewT.status)}
                <button
                  onClick={() => setViewT(null)}
                  aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  className="w-7 h-7 rounded-[0.4375rem] bg-[var(--bg-secondary)] border border-[var(--border)] cursor-pointer flex items-center justify-center"
                >
                  <X size={14} className="text-[var(--text-secondary)]" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-[1.125rem]">
              <div className="flex gap-[0.875rem] mb-[0.875rem]">
                <div className="w-[5rem] h-[5.9375rem] rounded-lg border border-[var(--border)] overflow-hidden bg-[var(--bg-secondary)] flex items-center justify-center shrink-0">
                  {viewT.photo ? (
                     <img src={viewT.photo} alt={viewT.nameEn || 'Teacher'} className="w-full h-full object-cover" />
                  ) : (
                    <User size={28} className="text-[var(--text-muted)]" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">{viewT.nameEn}</h3>
                  <p className="text-[0.8125rem] text-[var(--text-secondary)]">{viewT.nameBn}</p>
                  <div className="flex gap-[0.3125rem] mt-1.5 flex-wrap">
                    {[
                      { t: getDeptName(viewT.departmentId), c: 'var(--brand)', b: 'var(--brand-light)' },
                      { t: viewT.designation, c: 'var(--text-secondary)', b: 'var(--bg-secondary)' },
                      {
                        t: formatGender(viewT.gender, isBn, false),
                        c: 'var(--text-secondary)',
                        b: 'var(--bg-secondary)',
                      },
                      { t: viewT.bloodGroup, c: 'var(--text-secondary)', b: 'var(--bg-secondary)' },
                    ]
                      .filter((x) => x.t)
                      .map((x, i) => (
                        <span
                          key={i}
                          className="text-[0.6875rem] font-medium px-2 py-[0.125rem] rounded-[0.3125rem]"
                          style={{ color: x.c, background: x.b }}
                        >
                          {x.t}
                        </span>
                      ))}
                  </div>
                </div>
              </div>
              {[
                [isBn ? 'মোবাইল' : 'Phone', viewT.phone],
                ['Email', viewT.email],
                [isBn ? 'ঠিকানা' : 'Address', viewT.address],
                [isBn ? 'জন্ম তারিখ' : 'DOB', viewT.dob],
                [isBn ? 'রক্তের গ্রুপ' : 'Blood', viewT.bloodGroup],
                [isBn ? 'ধর্ম' : 'Religion', viewT.religion],
                [isBn ? 'বিভাগ' : 'Department', getDeptName(viewT.departmentId)],
                [isBn ? 'বিষয়' : 'Subjects', getSubjectNames(viewT.subjectIds)],
                [isBn ? 'পদবি' : 'Designation', viewT.designation],
                [isBn ? 'যোগ্যতা' : 'Qualification', viewT.qualification],
                [isBn ? 'অভিজ্ঞতা' : 'Experience', viewT.experience],
                [isBn ? 'যোগদানের তারিখ' : 'Joining Date', viewT.joiningDate],
                [isBn ? 'বেতন' : 'Salary', `৳${viewT.salary.toLocaleString()}`],
                [isBn ? 'বেতন শুরুর তারিখ' : 'Salary Start Date', viewT.salaryStartDate || '—'],
                [isBn ? 'প্রবেশ সময়' : 'In Time', viewT.inTime],
                [isBn ? 'প্রস্থান সময়' : 'Out Time', viewT.outTime],
                [isBn ? 'জাতীয় পরিচয়' : 'NID', viewT.nid],
                [isBn ? 'পিতার NID' : 'Father NID', viewT.fatherNid],
                [isBn ? 'জরুরি মোবাইল' : 'Emergency Phone', viewT.emergencyPhone],
                [isBn ? 'পিতার নাম' : 'Father', viewT.fatherNameEn],
                [isBn ? 'পিতার মোবাইল' : 'Father Phone', viewT.fatherPhone],
                [isBn ? 'মাতার নাম' : 'Mother', viewT.motherNameEn],
                [isBn ? 'মাতার মোবাইল' : 'Mother Phone', viewT.motherPhone],
                [isBn ? 'অভিভাবক' : 'Guardian', viewT.guardianName],
                [isBn ? 'অভিভাবক মোবাইল' : 'Guardian Phone', viewT.guardianPhone],
                [isBn ? 'অভিভাবক সম্পর্ক' : 'Guardian Relation', viewT.guardianRelation],
                [isBn ? 'অভিভাবক ঠিকানা' : 'Parent Address', viewT.parentAddress],
                [isBn ? 'ওভারটাইম (ঘণ্টা)' : 'Overtime Rate', viewT.overtime ? `৳${viewT.overtime}/hr` : ''],
                [isBn ? 'সিগনেচার' : 'Signature', viewT.signature || ''],
              ].map(([l, v]) =>
                v ? (
                  <div
                    key={String(l)}
                    className="flex gap-2 py-[0.3125rem] border-b border-[var(--border)]"
                    style={{ borderBottomWidth: '0.0313rem' }}
                  >
                    <span className="text-[0.6875rem] text-[var(--text-muted)] w-[7.5rem] shrink-0">{l}</span>
                    {String(l) === (isBn ? 'সিগনেচার' : 'Signature') ? (
                       <img src={v as string} alt={isBn ? 'সিগনেচার' : 'Signature'} className="h-[2.5rem] max-w-[10rem] object-contain" />
                    ) : (
                      <span className="text-xs font-medium text-[var(--text-primary)]">{v as string}</span>
                    )}
                  </div>
                ) : null
              )}
            </div>
            <div className="flex gap-2 justify-end flex-wrap px-[1.125rem] py-3 border-t border-[var(--border)]">
              <button
                onClick={() => downloadSinglePDF(viewT)}
                className="flex items-center gap-[0.3125rem] px-3.5 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-primary)] text-[0.8125rem] font-medium cursor-pointer"
              >
                <FileText size={13} />
                PDF
              </button>
              <button
                onClick={() => setViewT(null)}
                className="px-3.5 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] text-[0.8125rem] cursor-pointer"
              >
                {isBn ? 'বন্ধ' : 'Close'}
              </button>
              {canEdit('teachers.all') && canWriteTeachers && (
                <button
                  onClick={() => {
                    navigate(nav(`/teachers/edit/${viewT.id}`))
                    setViewT(null)
                  }}
                  className="flex items-center gap-[0.3125rem] px-3.5 py-2 rounded-lg bg-[var(--brand)] border-0 text-white text-[0.8125rem] font-medium cursor-pointer"
                >
                  <Edit2 size={13} />
                  {isBn ? 'এডিট' : 'Edit'}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {delConfirm && createPortal(
        <div className="modal-overlay">
          <div className="modal-content modal-box" style={{ maxWidth: '23.75rem' }}>
            <div className="flex items-center gap-[0.625rem] mb-3">
              <div className="w-9 h-9 rounded-lg bg-[var(--red-light)] flex items-center justify-center">
                <AlertTriangle size={18} className="text-[var(--red)]" />
              </div>
              <h3 className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">{isBn ? 'মুছে ফেলুন?' : 'Delete?'}</h3>
            </div>
            <p className="text-[0.8125rem] text-[var(--text-secondary)] mb-4">
              {isBn ? 'এই শিক্ষককে স্থায়ীভাবে মুছে ফেলা হবে।' : 'This teacher will be permanently deleted.'}
            </p>
            {delError && (
              <div role="alert" className="flex items-center gap-2 bg-[var(--red-light)] border border-[var(--red)] rounded-[0.5rem] p-2.5 mb-3 text-[0.8125rem] text-[var(--red)]">
                <AlertTriangle size={14} className="shrink-0" />
                {delError}
              </div>
            )}
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => { setDelConfirm(null); setDelError('') }}
                className="px-3.5 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] text-[0.8125rem] cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              {canDelete('teachers.all') && canWriteTeachers && (
                <button
                  onClick={() => handleDelete(delConfirm)}
                  className="px-3.5 py-2 rounded-lg bg-[var(--red)] border-0 text-white text-[0.8125rem] font-semibold cursor-pointer"
                >
                  {isBn ? 'মুছে ফেলুন' : 'Delete'}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Top Section */}
      <div className="shrink-0">
        <div className="flex items-center gap-[0.625rem] mb-4 flex-wrap">
          <button
            onClick={() => navigate(nav('/teachers'))}
            className="flex items-center gap-[0.3125rem] px-3 py-[0.4375rem] rounded-[0.5625rem] bg-[var(--bg-primary)] border border-[var(--border)] cursor-pointer text-[0.8125rem] text-[var(--text-secondary)] shrink-0"
          >
            <ArrowLeft size={14} />
            {isBn ? 'ফিরে যান' : 'Back'}
          </button>
          <div className="flex-1 min-w-0">
            <h1 className={`${isMobile ? 'text-lg' : 'text-[1.375rem]'} font-semibold text-[var(--text-primary)]`}>
              {isBn ? 'সকল শিক্ষক' : 'All Teachers'}
            </h1>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {[
                { label: isBn ? 'মোট' : 'Total', value: stats.total, bg: 'var(--brand-light)', color: 'var(--brand)' },
                { label: isBn ? 'সক্রিয়' : 'Active', value: stats.active, bg: 'var(--bg-secondary)', color: 'var(--text-secondary)' },
                { label: isBn ? 'নিষ্ক্রিয়' : 'Inactive', value: stats.inactive, bg: 'var(--bg-secondary)', color: 'var(--text-secondary)' },
                { label: isBn ? 'ছুটিতে' : 'On Leave', value: stats.onLeave, bg: 'var(--bg-secondary)', color: 'var(--text-secondary)' },
              ].map((s) => (
                <span
                  key={s.label}
                  className="inline-flex items-center gap-1 text-[0.6875rem] font-medium px-2 py-0.5 rounded-md"
                  style={{ background: s.bg, color: s.color }}
                >
                  <span className="font-semibold">{s.value}</span>
                  <span style={{ opacity: 0.8 }}>{s.label}</span>
                </span>
              ))}
            </div>
          </div>
          {canCreate('teachers.add') && canWriteTeachers && (
            <button
              onClick={() => navigate(nav('/teachers/add'))}
              className="flex items-center gap-[0.3125rem] px-3.5 py-2 rounded-[0.5625rem] bg-[var(--brand-light)] border border-[var(--brand)] text-[var(--brand)] text-[0.8125rem] cursor-pointer font-medium"
            >
              <UserPlus size={14} />
              {isBn ? 'নতুন যোগ করুন' : 'Add Teacher'}
            </button>
          )}
        </div>

        <div className="sticky top-0 z-50 pt-0.5 pb-1 bg-transparent">
          <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl p-[0.875rem] mb-2.5">
            <div
              className="grid gap-2"
              style={{ gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(auto-fill, minmax(160px, 1fr))' }}
            >
              <div className="flex items-center gap-[0.4375rem] bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg px-[0.625rem] py-[0.4375rem] min-w-0">
                <Search size={14} className="text-[var(--text-muted)] shrink-0" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setPage(1)
                  }}
                  placeholder={isBn ? 'নাম, আইডি, মোবাইল, পিতা, মাতা...' : 'Name, ID, phone, father, mother...'}
                  className="flex-1 min-w-0 border-none bg-transparent outline-none text-[0.8125rem] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] placeholder:text-[0.75rem] truncate"
                />
                {search && (
                  <button onClick={() => setSearch('')} aria-label={isBn ? 'পরিষ্কার করুন' : 'Clear search'} className="border-none bg-transparent cursor-pointer text-[var(--text-muted)] flex">
                    <X size={12} />
                  </button>
                )}
              </div>
              <select
                value={fDept}
                onChange={(e) => {
                  setFDept(e.target.value)
                  setPage(1)
                }}
                className={sel}
              >
                <option value="">{isBn ? 'সব বিভাগ' : 'All Depts'}</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {isBn ? d.nameBn : d.name}
                  </option>
                ))}
              </select>
              <select
                value={fGender}
                onChange={(e) => {
                  setFGender(e.target.value)
                  setPage(1)
                }}
                className={sel}
              >
                <option value="">{isBn ? 'সব লিঙ্গ' : 'All Genders'}</option>
                <option value="Male">{isBn ? 'পুরুষ' : 'Male'}</option>
                <option value="Female">{isBn ? 'মহিলা' : 'Female'}</option>
              </select>
              <select
                value={fReligion}
                onChange={(e) => {
                  setFReligion(e.target.value)
                  setPage(1)
                }}
                className={sel}
              >
                <option value="">{isBn ? 'সব ধর্ম' : 'All Religions'}</option>
                <option value="Islam">{isBn ? 'ইসলাম' : 'Islam'}</option>
                <option value="Hinduism">{isBn ? 'হিন্দু' : 'Hinduism'}</option>
                <option value="Christianity">{isBn ? 'খ্রিস্টান' : 'Christianity'}</option>
                <option value="Buddhism">{isBn ? 'বৌদ্ধ' : 'Buddhism'}</option>
              </select>
              <select
                value={fBlood}
                onChange={(e) => {
                  setFBlood(e.target.value)
                  setPage(1)
                }}
                className={sel}
              >
                <option value="">{isBn ? 'রক্তের গ্রুপ' : 'Blood'}</option>
                {BLOOD_GROUPS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
              <select
                value={fStatus}
                onChange={(e) => {
                  setFStatus(e.target.value)
                  setPage(1)
                }}
                className={sel}
              >
                <option value="">{isBn ? 'সব অবস্থা' : 'All Status'}</option>
                <option value="active">{isBn ? 'সক্রিয়' : 'Active'}</option>
                <option value="inactive">{isBn ? 'নিষ্ক্রিয়' : 'Inactive'}</option>
                <option value="on-leave">{isBn ? 'ছুটিতে' : 'On Leave'}</option>
              </select>
            </div>
            {hasFilter && (
              <button
                onClick={clearFilters}
                className="flex items-center gap-[0.3125rem] px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] text-[0.6875rem] cursor-pointer mt-2"
              >
                <X size={11} />
                {isBn ? 'ফিল্টার সরান' : 'Clear Filters'}
              </button>
            )}
          </div>

          <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs text-[var(--text-secondary)]">{isBn ? 'প্রতি পাতায়:' : 'Per page:'}</span>
              <select
                value={perPage}
                onChange={(e) => {
                  setPerPage(Number(e.target.value))
                  setPage(1)
                }}
                className={`${sel} px-2 py-[0.3125rem]`}
              >
                {PER_PAGE_OPTS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              {selected.length > 0 && (
                <span className="text-xs text-[var(--brand)] bg-[var(--brand-light)] px-[0.625rem] py-[0.1875rem] rounded-md font-medium">
                  {selected.length} {isBn ? 'নির্বাচিত' : 'selected'}
                </span>
              )}
            </div>
            <div style={{ position: 'relative', display: 'flex', gap: '0.375rem' }}>
              {canView('teachers.all') && (
                <button
                  onClick={() => setShowActionMenu(!showActionMenu)}
                  className="flex items-center gap-[0.3125rem] px-3 py-[0.4375rem] rounded-lg bg-[var(--brand-light)] border border-[var(--brand)] text-[var(--brand)] text-xs cursor-pointer font-medium"
                >
                  <MoreVertical size={13} />
                  {isBn ? 'অ্যাকশন' : 'Action'}
                  <ChevronDown size={12} />
                </button>
              )}
              {showActionMenu && (
                <div
                  ref={actionMenuRef}
                  style={{
                    position: 'absolute',
                    top: '100%',
                    right: 0,
                    marginTop: '0.375rem',
                    background: 'var(--bg-primary)',
                    border: '1px solid var(--border)',
                    borderRadius: '0.5rem',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                    minWidth: '12.5rem',
                    zIndex: 100,
                    overflow: 'hidden',
                  }}
                >
                  <button
                    onClick={() => {
                      exportExcel()
                      setShowActionMenu(false)
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.625rem 0.875rem',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-primary)',
                      fontSize: '0.8125rem',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      textAlign: 'left',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--brand-light)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <FileSpreadsheet size={14} style={{ color: 'var(--brand)' }} />
                    {isBn ? 'এক্সেল ডাউনলোড' : 'Download Excel'}
                  </button>
                  <div style={{ height: '1px', background: 'var(--border)', margin: '0 0.5rem' }} />
                  <button
                    onClick={() => {
                      exportJson()
                      setShowActionMenu(false)
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.625rem 0.875rem',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-primary)',
                      fontSize: '0.8125rem',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      textAlign: 'left',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--brand-light)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <FileJson size={14} style={{ color: 'var(--brand)' }} />
                    {isBn ? 'JSON ব্যাকআপ (লোকাল পিসি)' : 'JSON Backup (Local PC)'}
                  </button>
                  <div style={{ height: '1px', background: 'var(--border)', margin: '0 0.5rem' }} />
                  <button
                    onClick={() => {
                      setShowPDF(true)
                      setShowActionMenu(false)
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.625rem 0.875rem',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-primary)',
                      fontSize: '0.8125rem',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      textAlign: 'left',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--brand-light)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <FileText size={14} style={{ color: 'var(--brand)' }} />
                    {isBn ? 'পিডিএফ ডাউনলোড' : 'Download PDF'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {!serverSynced && syncError ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 bg-[var(--bg-primary)] border border-[var(--border)] rounded-[0.875rem] mt-1 p-6 text-center">
          <AlertTriangle size={26} className="text-[var(--red)]" />
          <div>
            <div className="text-[0.875rem] font-semibold text-[var(--text-primary)]">
              {isBn ? 'সার্ভার ডেটা লোড করা যায়নি' : 'Server data could not be loaded'}
            </div>
            <div className="text-[0.75rem] text-[var(--text-secondary)] mt-1">{syncError}</div>
            <div className="text-[0.6875rem] text-[var(--text-muted)] mt-1">
              {isBn ? 'লোকাল ডেটা সার্ভার হিসেবে দেখানো হবে না।' : 'Local data is not shown as server data.'}
            </div>
          </div>
          <button
            onClick={() => void syncFromServer()}
            disabled={syncing}
            className="px-4 py-2 rounded-lg bg-[var(--brand)] border-0 text-white text-[0.8125rem] font-medium cursor-pointer disabled:cursor-default disabled:opacity-60"
          >
            {isBn ? 'আবার চেষ্টা করুন' : 'Retry'}
          </button>
        </div>
      ) : !serverSynced ? (
        <div className="mt-1">
          <SkeletonTable rows={8} columns={7} />
        </div>
      ) : (
      <div className="flex-1 overflow-hidden flex flex-col bg-[var(--bg-primary)] border border-[var(--border)] rounded-[0.875rem] mt-1">
        <div className={`flex-1 overflow-y-auto ${isMobile ? 'max-h-[50vh]' : ''}`}>
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[var(--bg-secondary)] border-b border-[var(--border)]">
                <th className="p-2.5 w-[2.25rem]" style={sc('0')}>
                   <ModernCheckbox checked={allSel} onChange={toggleAll} color="brand" size="xs" />
                </th>
                {[
                  { l: '#', w: '2.25rem', sticky: !isMobile, left: '2.25rem' },
                  { l: isBn ? 'ছবি' : 'Photo', w: '2.75rem', sticky: !isMobile, left: '4.5rem' },
                  { l: isBn ? 'আইডি' : 'ID', w: '8.125rem', sticky: !isMobile, left: '7.25rem' },
                  { l: isBn ? 'নাম' : 'Name', w: '10rem', sticky: !isMobile, left: '15.375rem' },
                  { l: isBn ? 'বিভাগ' : 'Dept', w: '6.25rem', sticky: !isMobile, left: '25.375rem' },
                  { l: isBn ? 'পদবি' : 'Designation', w: '7.5rem', sticky: !isMobile, left: '31.625rem' },
                  { l: isBn ? 'লিঙ্গ' : 'Gender', w: '4.0625rem', sticky: false },
                  { l: isBn ? 'রক্ত' : 'Blood', w: '3.4375rem', sticky: false },
                  { l: isBn ? 'মোবাইল' : 'Phone', w: '6.75rem', sticky: false },
                  { l: isBn ? 'ইন টাইম' : 'In Time', w: '4.375rem', sticky: false },
                  { l: isBn ? 'আউট টাইম' : 'Out Time', w: '4.6875rem', sticky: false },
                  { l: isBn ? 'অবস্থা' : 'Status', w: '5.3125rem', sticky: false },
                  { l: isBn ? 'অ্যাকশন' : 'Action', w: '4.375rem', sticky: false },
                ].map((h) => (
                  <th
                    key={h.l}
                    className="py-2.5 px-2 text-left text-[0.625rem] font-semibold text-[var(--text-muted)] uppercase tracking-wider whitespace-nowrap"
                    style={{ minWidth: h.w, ...(h.sticky ? sc(h.left || '0') : {}) }}
                  >
                    {h.l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={14} className="p-10 text-center text-[var(--text-muted)]">
                    <Users size={28} className="block mx-auto mb-2 opacity-30" />
                    {isBn ? 'কোনো শিক্ষক পাওয়া যায়নি' : 'No teachers found'}
                  </td>
                </tr>
              ) : (
                paginated.map((t, i) => (
                  <tr
                    key={t.id}
                    className="border-b border-[var(--border)] group"
                    style={{ background: selected.includes(t.id) ? 'var(--brand-light)' : undefined }}
                  >
                    <td className="p-2.5" style={sc('0')}>
                     <ModernCheckbox checked={selected.includes(t.id)} onChange={() => toggleOne(t.id)} color="brand" size="xs" />
                    </td>
                    <td className="p-2 text-[var(--text-muted)] font-semibold text-[0.6875rem]" style={sc('36px')}>
                      {(sp - 1) * perPage + i + 1}
                    </td>
                    <td className="p-2" style={sc('72px')}>
                      <div className="w-[1.875rem] h-[2.25rem] rounded-[0.3125rem] overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border)] flex items-center justify-center">
                        {t.photo ? (
                           <img src={t.photo} alt={t.nameEn || 'Teacher'} className="w-full h-full object-cover" />
                        ) : (
                          <User size={13} className="text-[var(--text-muted)]" />
                        )}
                      </div>
                    </td>
                    <td className="p-2" style={sc('116px')}>
                      <span className="text-[0.625rem] font-mono text-[var(--brand)] bg-[var(--brand-light)] px-[0.3125rem] py-[0.125rem] rounded">
                        {t.id}
                      </span>
                    </td>
                    <td className="p-2" style={sc('246px')}>
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate max-w-[9.6875rem]">
                        {isBn ? t.nameBn || t.nameEn : t.nameEn}
                      </div>
                      <div className="text-[0.625rem] text-[var(--text-muted)] truncate">{isBn ? t.nameEn : t.nameBn}</div>
                    </td>
                    <td className="p-2 text-[var(--text-secondary)] text-[0.6875rem]" style={sc('406px')}>
                      {getDeptName(t.departmentId)}
                    </td>
                    <td className="p-2 text-[var(--text-secondary)] text-[0.6875rem]" style={sc('506px')}>
                      {t.designation || '—'}
                    </td>
                    <td className="p-2">
                      <span
                        className="text-[0.625rem] px-[0.375rem] py-[0.125rem] rounded-[0.3125rem] font-medium"
                        style={{
                          background: 'var(--bg-secondary)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {formatGender(t.gender, isBn, false)}
                      </span>
                    </td>
                    <td className="p-2 text-[0.6875rem] text-[var(--text-secondary)] font-medium">{t.bloodGroup || '—'}</td>
                    <td className="p-2 text-[var(--text-secondary)] font-mono text-[0.6875rem]">{t.phone}</td>
                    <td className="p-2 text-[var(--text-secondary)] text-[0.6875rem]">{t.inTime || '—'}</td>
                    <td className="p-2 text-[var(--text-secondary)] text-[0.6875rem]">{t.outTime || '—'}</td>
                    <td className="p-2">{statusBadge(t.status)}</td>
                    <td className="p-2">
                      <div className="flex gap-[0.1875rem]">
                        {canView('teachers.all') && (
                          <button
                            onClick={() => setViewT(t)}
                            title="View"
                            className="w-[1.625rem] h-[1.625rem] rounded-[0.375rem] bg-[var(--brand-light)] border-0 cursor-pointer flex items-center justify-center text-[var(--brand)]"
                          >
                            <Eye size={12} />
                          </button>
                        )}
                        {canEdit('teachers.all') && canWriteTeachers && (
                          <button
                            onClick={() => navigate(nav(`/teachers/edit/${t.id}`))}
                            title="Edit"
                            className="w-[1.625rem] h-[1.625rem] rounded-[0.375rem] bg-[var(--bg-secondary)] border border-[var(--border)] cursor-pointer flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--brand)] hover:border-[var(--brand)]"
                          >
                            <Edit2 size={12} />
                          </button>
                        )}
                        {canDelete('teachers.all') && canWriteTeachers && (
                          <button
                            onClick={() => { setDelError(''); setDelConfirm(t.id) }}
                            title="Delete"
                            className="w-[1.625rem] h-[1.625rem] rounded-[0.375rem] bg-[var(--bg-secondary)] border border-[var(--border)] cursor-pointer flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--red-light)] hover:text-[var(--red)] hover:border-[var(--red)]"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {/* Pagination */}
        <div className="flex justify-between items-center px-[0.875rem] py-2.5 border-t border-[var(--border)] bg-[var(--bg-secondary)] flex-wrap gap-2">
          <span className="text-xs text-[var(--text-muted)]">
            {(sp - 1) * perPage + 1}–{Math.min(sp * perPage, filtered.length)} / {filtered.length}
          </span>
          <div className="flex gap-[0.1875rem]">
            {(
              [
                [<ChevronsLeft size={12} />, () => setPage(1), sp === 1] as const,
                [<ChevronLeft size={12} />, () => setPage((p) => Math.max(1, p - 1)), sp === 1] as const,
              ] as [React.ReactNode, () => void, boolean][]
            ).map(([ic, a, d], i) => (
              <button
                key={i}
                onClick={a}
                disabled={d}
                className="w-7 h-7 rounded-md border border-[var(--border)] bg-[var(--bg-primary)] flex items-center justify-center cursor-pointer disabled:cursor-default disabled:text-[var(--text-muted)]"
              >
                {ic}
              </button>
            ))}
            {(() => {
              const start = Math.max(1, Math.min(sp - 2, totalPages - 4))
              return Array.from({ length: Math.min(5, totalPages) }, (_, i) => start + i).map((p) => (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`w-7 h-7 rounded-md border bg-[var(--bg-primary)] text-xs cursor-pointer ${p === sp ? 'border-[var(--brand)] bg-[var(--brand)] text-white font-semibold' : 'border-[var(--border)] text-[var(--text-secondary)]'}`}
                >
                  {p}
                </button>
              ))
            })()}
            {(
              [
                [<ChevronRight size={12} />, () => setPage((p) => Math.min(totalPages, p + 1)), sp === totalPages] as const,
                [<ChevronsRight size={12} />, () => setPage(totalPages), sp === totalPages] as const,
              ] as [React.ReactNode, () => void, boolean][]
            ).map(([ic, a, d], i) => (
              <button
                key={i}
                onClick={a}
                disabled={d}
                className="w-7 h-7 rounded-md border border-[var(--border)] bg-[var(--bg-primary)] flex items-center justify-center cursor-pointer disabled:cursor-default disabled:text-[var(--text-muted)]"
              >
                {ic}
              </button>
            ))}
          </div>
        </div>
      </div>
      )}

      {legacyTeachers.length > 0 && (
        <div className="mt-3 bg-[var(--bg-primary)] border border-dashed border-[var(--border-2)] rounded-[0.875rem] p-[0.875rem]">
          <div className="flex items-center gap-2 flex-wrap">
            <AlertTriangle size={14} className="text-[var(--text-secondary)]" />
            <span className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
              {isBn
                ? `লোকাল রেকর্ড (সার্ভারে মাইগ্রেট করা হয়নি) — ${legacyTeachers.length} টি`
                : `Legacy local records (not migrated) — ${legacyTeachers.length}`}
            </span>
          </div>
          <p className="text-[0.75rem] text-[var(--text-secondary)] mt-1 mb-2">
            {isBn
              ? 'এই রেকর্ডগুলো সার্ভারে নেই; নিচে সংরক্ষিত ব্যাকআপ থেকে দেখানো হচ্ছে — এগুলো সম্পাদনা বা মুছে ফেলা যাবে না।'
              : 'These records do not exist on the server; shown from the local backup — they cannot be edited or deleted here.'}
          </p>
          <ul className="flex flex-col gap-1">
            {legacyTeachers.slice(0, 100).map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-[0.75rem] text-[var(--text-secondary)] flex-wrap">
                <span className="font-mono text-[0.6875rem] text-[var(--brand)] bg-[var(--brand-light)] px-1.5 py-0.5 rounded">{t.id}</span>
                <span className="font-medium text-[var(--text-primary)]">{isBn ? t.nameBn || t.nameEn : t.nameEn}</span>
                <span>{t.phone || '—'}</span>
                {statusBadge(t.status)}
              </li>
            ))}
          </ul>
          {legacyTeachers.length > 100 && (
            <p className="text-[0.6875rem] text-[var(--text-muted)] mt-2">
              {isBn ? `…আরও ${legacyTeachers.length - 100} টি` : `…and ${legacyTeachers.length - 100} more`}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
