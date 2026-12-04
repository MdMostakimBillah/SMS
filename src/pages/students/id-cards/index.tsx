import { useState, useMemo, useCallback, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, IdCard, Printer, Search, User } from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { useWindowSize } from '@/hooks/useWindowSize'
import { useAdmissionStore } from '@/store/admissionStore'
import { useNavPath } from '@/hooks/useNavPath'
import { useClassStore, getClassOptions, buildSectionsMap } from '@/store/classStore'
import type { StudentAdmission } from '@/pages/students/admission/types'
import QRCode from 'qrcode'
import { getPDFBranding } from '@/lib/pdfBranding'
import { printRawHTML } from '@/lib/pdf'
import { escapeHtml } from '@/lib/sanitize'
import ModernCheckbox from '@/components/ui/ModernCheckbox'
import { usePermission } from '@/hooks/usePermission'
import { useClassTeacherScope } from '@/hooks/useClassTeacherScope'
import { isMatchingSession } from '@/lib/classStudentCount'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { isLocalComputerMode } from '@/lib/storageMode'

const TEMPLATES = [
  { id: 'classic', name: 'Classic', nameBn: 'ক্লাসিক', primary: '#6366f1', secondary: '#eef2ff', accent: '#4f46e5', radius: 12 },
  { id: 'ocean', name: 'Ocean', nameBn: 'ওশান', primary: '#0ea5e9', secondary: '#e0f2fe', accent: '#0284c7', radius: 16 },
  { id: 'forest', name: 'Forest', nameBn: 'ফরেস্ট', primary: '#10b981', secondary: '#d1fae5', accent: '#059669', radius: 12 },
  { id: 'sunset', name: 'Sunset', nameBn: 'সানসেট', primary: '#f59e0b', secondary: '#fef3c7', accent: '#d97706', radius: 14 },
  { id: 'rose', name: 'Rose', nameBn: 'রোজ', primary: '#f43f5e', secondary: '#ffe4e6', accent: '#e11d48', radius: 10 },
  { id: 'midnight', name: 'Midnight', nameBn: 'মিডনাইট', primary: '#1e293b', secondary: '#f1f5f9', accent: '#0f172a', radius: 16 },
]

const FIELDS = [
  { key: 'photo', label: 'Photo', labelBn: 'ছবি', default: true },
  { key: 'nameEn', label: 'Name (EN)', labelBn: 'নাম (ইং)', default: true },
  { key: 'nameBn', label: 'Name (BN)', labelBn: 'নাম (বাং)', default: true },
  { key: 'class', label: 'Class & Section', labelBn: 'শ্রেণি ও সেকশন', default: true },
  { key: 'roll', label: 'Roll', labelBn: 'রোল', default: true },
  { key: 'id', label: 'Student ID', labelBn: 'ছাত্র আইডি', default: true },
  { key: 'bloodGroup', label: 'Blood Group', labelBn: 'রক্তের গ্রুপ', default: true },
  { key: 'fatherNameEn', label: "Father's Name", labelBn: 'পিতার নাম', default: false },
  { key: 'fatherPhone', label: "Father's Mobile", labelBn: 'পিতার মোবাইল', default: false },
  { key: 'motherNameEn', label: "Mother's Name", labelBn: 'মাতার নাম', default: false },
  { key: 'phone', label: 'Student Mobile', labelBn: 'ছাত্রের মোবাইল', default: false },
  { key: 'dob', label: 'Date of Birth', labelBn: 'জন্ম তারিখ', default: false },
  { key: 'religion', label: 'Religion', labelBn: 'ধর্ম', default: false },
  { key: 'address', label: 'Address', labelBn: 'ঠিকানা', default: false },
  { key: 'qrCode', label: 'QR Code', labelBn: 'QR কোড', default: true },
]

function IDCard({
  student,
  template,
  fields,
  institution,
  isBn,
  qrDataUrl,
}: {
  student: StudentAdmission
  template: (typeof TEMPLATES)[0]
  fields: string[]
  institution: string
  isBn: boolean
  qrDataUrl?: string
}) {
  const t = template
  const show = (k: string) => fields.includes(k)

  return (
    <div
      className="w-[21.25rem] h-[13.125rem] overflow-hidden flex flex-col font-['Inter',sans-serif] shadow-[0_2px_8px_rgba(0,0,0,0.08)] shrink-0 bg-white"
      style={{ borderRadius: `${t.radius}px`, border: `2px solid ${t.primary}` }}
    >
      {/* Header */}
      <div className="py-2 px-3.5 flex items-center gap-2.5" style={{ background: t.primary }}>
        <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center text-sm font-bold text-white">ET</div>
        <div>
          <div className="text-[0.6875rem] font-bold text-white tracking-wider">{institution}</div>
          <div className="text-[0.5rem] text-white/70 mt-px">Student Identity Card</div>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 flex py-2 px-3 gap-2.5" style={{ background: t.secondary }}>
        {/* Photo */}
        {show('photo') && (
          <div
            className="w-[4.0625rem] h-20 rounded-lg border-2 overflow-hidden bg-white flex items-center justify-center shrink-0"
            style={{ borderColor: t.primary }}
          >
            {student.photo ? (
               <img src={student.photo} alt={student.nameEn || 'Student'} className="w-full h-full object-cover" />
            ) : (
              <User size={24} className="opacity-40" style={{ color: t.primary }} />
            )}
          </div>
        )}

        {/* Info */}
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          {show('nameEn') && (
            <div className="text-[0.8125rem] font-bold text-[#1a1a1a] overflow-hidden text-ellipsis whitespace-nowrap">{student.nameEn}</div>
          )}
          {show('nameBn') && student.nameBn && <div className="text-[0.625rem] text-[#666] mb-0.5">{student.nameBn}</div>}
          <div className="flex flex-wrap gap-[0.1875rem] mt-0.5">
            {show('class') && (
              <span className="text-[0.5rem] font-semibold py-0.5 px-1.5 rounded text-white" style={{ background: t.primary }}>
                {isBn ? `শ্র ${student.class}-${student.section}` : `Cls ${student.class}-${student.section}`}
              </span>
            )}
            {show('roll') && student.roll && (
              <span
                className="text-[0.5rem] font-medium py-0.5 px-1.5 rounded bg-white"
                style={{ color: t.primary, border: `1px solid ${t.primary}` }}
              >
                {isBn ? `রোল ${student.roll}` : `Roll ${student.roll}`}
              </span>
            )}
            {show('bloodGroup') && student.bloodGroup && (
              <span className="text-[0.5rem] font-medium py-0.5 px-1.5 rounded bg-red-50 text-red-500 border border-red-200">
                {student.bloodGroup}
              </span>
            )}
          </div>
          <div className="mt-auto flex flex-col gap-px">
            {show('id') && <div className="text-[0.5rem] text-[#888] font-mono">ID: {student.id}</div>}
            {show('fatherNameEn') && student.fatherNameEn && (
              <div className="text-[0.5rem] text-[#666]">
                {isBn ? 'পিতা' : 'Father'}: {student.fatherNameEn}
              </div>
            )}
            {show('fatherPhone') && student.fatherPhone && (
              <div className="text-[0.5rem] text-[#666]">
                {isBn ? 'পিতার মোবাইল' : 'Father Mobile'}: {student.fatherPhone}
              </div>
            )}
            {show('motherNameEn') && student.motherNameEn && (
              <div className="text-[0.5rem] text-[#666]">
                {isBn ? 'মাতা' : 'Mother'}: {student.motherNameEn}
              </div>
            )}
            {show('phone') && student.phone && (
              <div className="text-[0.5rem] text-[#666]">
                {isBn ? 'মোবাইল' : 'Mobile'}: {student.phone}
              </div>
            )}
            {show('dob') && student.dob && (
              <div className="text-[0.5rem] text-[#666]">
                {isBn ? 'জন্ম' : 'DOB'}: {student.dob}
              </div>
            )}
            {show('religion') && student.religion && (
              <div className="text-[0.5rem] text-[#666]">
                {isBn ? 'ধর্ম' : 'Religion'}: {student.religion.split(' / ')[0]}
              </div>
            )}
            {show('address') && student.presentAddress && (
              <div className="text-[0.5rem] text-[#666] overflow-hidden text-ellipsis whitespace-nowrap">
                {isBn ? 'ঠিকানা' : 'Address'}: {student.presentAddress}
              </div>
            )}
          </div>
        </div>

        {/* QR Code */}
        {show('qrCode') && qrDataUrl && (
          <div className="flex flex-col items-center justify-center shrink-0">
            <img src={qrDataUrl} alt="QR" className="w-[2.75rem] h-[2.75rem]" />
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="py-1 px-3 flex justify-between items-center" style={{ background: t.accent }}>
        <span className="text-[0.4375rem] text-white/70">Academic Year {student.academicYear?.replace('-', '–')}</span>
        <div className="flex gap-5">
          <div className="text-center">
            <div className="w-12 h-px bg-white/50 mb-px" />
            <span className="text-[0.375rem] text-white/70">Principal</span>
          </div>
          <div className="text-center">
            <div className="w-12 h-px bg-white/50 mb-px" />
            <span className="text-[0.375rem] text-white/70">Seal</span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function IDCardsPage() {
  const navigate = useNavigate()
  const nav = useNavPath()
  const { isMobile } = useWindowSize()
  const allStudents = useAdmissionStore((s) => s.students)
  const serverSynced = useAdmissionStore((s) => s.serverSynced)
  const syncing = useAdmissionStore((s) => s.syncing)
  const { classes, institution } = useClassStore()
  const isBn = useBn()
  const { canPrint } = usePermission()
  const { filterStudents } = useClassTeacherScope()

  const currentSession = institution.currentSession
  const sessions = institution.sessions

  const [fSession, setFSession] = useState(currentSession)

  const students = useMemo(() => {
    if (!allStudents || allStudents.length === 0) return []
    const bySession = fSession ? allStudents.filter((s) => isMatchingSession(s.academicYear, fSession)) : allStudents
    return filterStudents(bySession)
  }, [allStudents, fSession, filterStudents])

  const approved = useMemo(() => students.filter((s) => s.status === 'approved' && s.active !== false), [students])
  const classOptions = useMemo(() => getClassOptions(classes), [classes])
  const sectionsMap = useMemo(() => buildSectionsMap(classes), [classes])
  const allSections = useMemo(() => {
    const set = new Set<string>()
    classes.forEach((cls) => cls.sections.forEach((s) => set.add(s.name)))
    return Array.from(set).sort()
  }, [classes])

  const [template, setTemplate] = useState(TEMPLATES[0])
  const [fields, setFields] = useState<string[]>(FIELDS.filter((f) => f.default).map((f) => f.key))
  const brand = getPDFBranding()
  const [institutionName, setInstitutionName] = useState(brand.schoolName)
  const [fClass, setFClass] = useState('')
  const [fSection, setFSection] = useState('')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])

  useEffect(() => {
    useAdmissionStore.getState().syncFromServer().catch(() => {})
  }, [])

  const filtered = useMemo(
    () =>
      approved.filter((s) => {
        if (fClass && s.class !== fClass) return false
        if (fSection && s.section !== fSection) return false
        if (search) {
          const q = search.toLowerCase()
          if (!s.nameEn.toLowerCase().includes(q) && !s.nameBn.includes(search) && !s.id.includes(search)) return false
        }
        return true
      }),
    [approved, fClass, fSection, search]
  )

  const displayList = selected.length > 0 ? approved.filter((s) => selected.includes(s.id)) : filtered

  // Generate QR code data URLs
  const [qrMap, setQrMap] = useState<Record<string, string>>({})
  useEffect(() => {
    const map: Record<string, string> = {}
    let cancelled = false
    Promise.all(
      displayList.map((s) =>
        QRCode.toDataURL(s.id, { width: 64, margin: 0 }).then((url) => {
          map[s.id] = url
        })
      )
    ).then(() => {
      if (!cancelled) setQrMap({ ...map })
    })
    return () => { cancelled = true }
  }, [displayList])

  const toggleField = useCallback((key: string) => {
    setFields((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]))
  }, [])

  const selectAll = useCallback(() => {
    setSelected((p) => (p.length === filtered.length ? [] : filtered.map((s) => s.id)))
  }, [filtered])

  const printCards = useCallback(async () => {
    // Generate QR codes for print
    const qrUrls: Record<string, string> = {}
    await Promise.all(
      displayList.map(async (s) => {
        qrUrls[s.id] = await QRCode.toDataURL(s.id, { width: 64, margin: 0 })
      })
    )

    const cards = displayList
      .map((s) => {
        const t = template
        const show = (k: string) => fields.includes(k)
        const qrImg = show('qrCode') && qrUrls[s.id] ? `<div style="display:flex;align-items:center;justify-content:center;flex-shrink:0"><img src="${qrUrls[s.id]}" style="width:44px;height:44px" /></div>` : ''
        return `<div style="width:340px;height:210px;border-radius:${t.radius}px;border:2px solid ${t.primary};overflow:hidden;display:inline-flex;flex-direction:column;font-family:Arial,sans-serif;margin:8px;box-shadow:0 2px 8px rgba(0,0,0,0.08);page-break-inside:avoid;background:#fff">
        <div style="background:${t.primary};padding:8px 14px;display:flex;align-items:center;gap:10px">
          <div style="width:32px;height:32px;border-radius:8px;background:rgba(255,255,255,0.2);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;color:#fff">ET</div>
          <div><div style="font-size:11px;font-weight:700;color:#fff">${escapeHtml(institutionName)}</div><div style="font-size:8px;color:rgba(255,255,255,0.7)">Student Identity Card</div></div>
        </div>
        <div style="flex:1;display:flex;padding:8px 12px;gap:10px;background:${t.secondary}">
          ${show('photo') ? `<div style="width:65px;height:80px;border-radius:8px;border:2px solid ${t.primary};overflow:hidden;background:#fff;display:flex;align-items:center;justify-content:center;flex-shrink:0">${s.photo ? `<img src="${s.photo}" style="width:100%;height:100%;object-fit:cover" />` : `<span style="font-size:24px;color:${t.primary};opacity:0.4">👤</span>`}</div>` : ''}
          <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
            ${show('nameEn') ? `<div style="font-size:13px;font-weight:700;color:#1a1a1a">${escapeHtml(s.nameEn)}</div>` : ''}
            ${show('nameBn') && s.nameBn ? `<div style="font-size:10px;color:#666">${escapeHtml(s.nameBn)}</div>` : ''}
            <div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:2px">
              ${show('class') ? `<span style="font-size:8px;font-weight:600;padding:2px 6px;border-radius:4px;background:${t.primary};color:#fff">Cls ${escapeHtml(s.class)}-${escapeHtml(s.section)}</span>` : ''}
              ${show('roll') && s.roll ? `<span style="font-size:8px;padding:2px 6px;border-radius:4px;background:#fff;color:${t.primary};border:1px solid ${t.primary}">Roll ${escapeHtml(String(s.roll))}</span>` : ''}
              ${show('bloodGroup') && s.bloodGroup ? `<span style="font-size:8px;padding:2px 6px;border-radius:4px;background:#fef2f2;color:#ef4444;border:1px solid #fecaca">${escapeHtml(s.bloodGroup)}</span>` : ''}
            </div>
            <div style="margin-top:auto;display:flex;flex-direction:column;gap:1px">
              ${show('id') ? `<div style="font-size:8px;color:#888;font-family:monospace">ID: ${escapeHtml(s.id)}</div>` : ''}
              ${show('fatherNameEn') && s.fatherNameEn ? `<div style="font-size:8px;color:#666">Father: ${escapeHtml(s.fatherNameEn)}</div>` : ''}
              ${show('fatherPhone') && s.fatherPhone ? `<div style="font-size:8px;color:#666">Father Mobile: ${escapeHtml(s.fatherPhone)}</div>` : ''}
              ${show('motherNameEn') && s.motherNameEn ? `<div style="font-size:8px;color:#666">Mother: ${escapeHtml(s.motherNameEn)}</div>` : ''}
              ${show('phone') && s.phone ? `<div style="font-size:8px;color:#666">Mobile: ${escapeHtml(s.phone)}</div>` : ''}
            </div>
          </div>
          ${qrImg}
        </div>
        <div style="padding:4px 12px;background:${t.accent};display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:7px;color:rgba(255,255,255,0.7)">Academic Year ${escapeHtml(s.academicYear?.replace('-', '–') || '')}</span>
          <div style="display:flex;gap:20px"><div style="text-align:center"><div style="width:50px;height:1px;background:rgba(255,255,255,0.5)"></div><span style="font-size:6px;color:rgba(255,255,255,0.7)">Principal</span></div><div style="text-align:center"><div style="width:50px;height:1px;background:rgba(255,255,255,0.5)"></div><span style="font-size:6px;color:rgba(255,255,255,0.7)">Seal</span></div></div>
        </div>
      </div>`
      })
      .join('')

    printRawHTML(
      `<!DOCTYPE html><html><head><title>ID Cards</title><style>@page{size:auto;margin:10mm}body{margin:0;padding:0;font-family:Arial,sans-serif}.cards{display:flex;flex-wrap:wrap;justify-content:center;gap:0}</style></head><body><div class="cards">${cards}</div></body></html>`,
      500
    )
  }, [displayList, template, fields, institutionName])

  const inp =
    "w-full py-[0.4375rem] px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-xs font-['Inter',sans-serif] outline-none"

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-2.5 mb-[1.125rem] flex-wrap">
        <button
          onClick={() => navigate(nav('/students'))}
          className="flex items-center gap-1.5 py-[0.4375rem] px-3 rounded-[0.5625rem] bg-[var(--bg-primary)] border border-[var(--border)] cursor-pointer text-[0.8125rem] text-[var(--text-secondary)] font-['Inter',sans-serif] shrink-0"
        >
          <ArrowLeft size={14} />
          {isBn ? 'ফিরে যান' : 'Back'}
        </button>
        <div className="flex-1">
          <h1 className={`font-semibold text-[var(--text-primary)] ${isMobile ? 'text-lg' : 'text-[1.375rem]'}`}>
            {isBn ? 'আইডি কার্ড' : 'ID Cards'}
          </h1>
          <p className="text-[0.8125rem] text-[var(--text-secondary)] mt-[0.1875rem]">
            {isBn ? `${displayList.length} জন ছাত্রের আইডি কার্ড তৈরি করুন` : `Generate ID cards for ${displayList.length} students`}
          </p>
        </div>
        {canPrint('students.id-cards') && (
          <button
            onClick={printCards}
            disabled={displayList.length === 0}
            className={`flex items-center gap-1.5 py-[0.5625rem] px-[1.125rem] rounded-[0.5625rem] border-none text-white text-[0.8125rem] font-semibold font-['Inter',sans-serif] ${displayList.length === 0 ? 'bg-[var(--border-2)] cursor-not-allowed' : 'bg-[var(--brand)] cursor-pointer shadow-[0_4px_12px_rgba(99,102,241,0.3)]'}`}
          >
            <Printer size={14} />
            {isBn ? 'প্রিন্ট করুন' : 'Print'}
          </button>
        )}
      </div>

      <div className={`grid gap-4 items-start ${isMobile ? 'grid-cols-1' : 'grid-cols-[280px_1fr]'}`}>
        {/* Left sidebar */}
        <div className="flex flex-col gap-3">
          {/* Institution name */}
          <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl p-3.5">
            <div className="text-[0.6875rem] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2">
              ① {isBn ? 'প্রতিষ্ঠানের নাম' : 'Institution Name'}
            </div>
              <input value={institutionName} onChange={(e) => setInstitutionName(e.target.value)} className={inp} />
          </div>

          {/* Template selector */}
          <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl p-3.5">
            <div className="text-[0.6875rem] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2">
              ② {isBn ? 'ডিজাইন টেমপ্লেট' : 'Design Template'}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTemplate(t)}
                  className="p-2 rounded-lg border-2 cursor-pointer font-['Inter',sans-serif] text-left transition-all duration-150"
                  style={{
                    borderColor: template.id === t.id ? t.primary : 'var(--border)',
                    background: template.id === t.id ? t.secondary : 'var(--bg-secondary)',
                  }}
                >
                  <div className="flex items-center gap-1.5 mb-[0.1875rem]">
                    <div className="w-3 h-3 rounded-full" style={{ background: t.primary }} />
                    <span
                      className="text-[0.6875rem] font-semibold"
                      style={{ color: template.id === t.id ? t.primary : 'var(--text-secondary)' }}
                    >
                      {isBn ? t.nameBn : t.name}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Field toggles */}
          <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl p-3.5">
            <div className="text-[0.6875rem] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2">
              ③ {isBn ? 'তথ্য অপশন' : 'Field Options'} ({fields.length}/{FIELDS.length})
            </div>
            <div className="flex flex-col gap-1">
              {FIELDS.map((f) => (
                <label
                  key={f.key}
                  className="flex items-center gap-2 py-[0.3125rem] px-2 rounded-md cursor-pointer transition-all duration-100"
                  style={{
                    border: `1px solid ${fields.includes(f.key) ? 'var(--brand)' : 'var(--border)'}`,
                    background: fields.includes(f.key) ? 'var(--brand-light)' : 'transparent',
                  }}
                >
                  <ModernCheckbox
                    checked={fields.includes(f.key)}
                    onChange={() => toggleField(f.key)}
                    color="brand"
                    size="xs"
                  />
                  <span
                    className={`text-[0.6875rem] ${fields.includes(f.key) ? 'font-medium text-[var(--brand)]' : 'font-normal text-[var(--text-secondary)]'}`}
                  >
                    {isBn ? f.labelBn : f.label}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Filter */}
          <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl p-3.5">
            <div className="text-[0.6875rem] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2">
              ④ {isBn ? 'ফিল্টার' : 'Filter'}
            </div>
            <div className="flex flex-col gap-1.5">
              <select
                value={fSession}
                onChange={(e) => {
                  setFSession(e.target.value)
                  setFClass('')
                  setFSection('')
                  setSelected([])
                }}
                className={`${inp} border-[var(--brand)] bg-[var(--brand-light)] text-[var(--brand)] font-medium`}
              >
                {sessions.map((s) => (
                  <option key={s} value={s}>
                    {s} {s === currentSession ? (isBn ? '(বর্তমান)' : '(Current)') : ''}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1.5 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-[0.4375rem] py-1.5 px-2">
                <Search size={12} className="text-[var(--text-muted)]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isBn ? 'নাম বা আইডি...' : 'Name or ID...'}
                  className="flex-1 border-none bg-transparent outline-none text-[0.6875rem] text-[var(--text-primary)] font-['Inter',sans-serif]"
                />
              </div>
              <select
                value={fClass}
                onChange={(e) => {
                  setFClass(e.target.value)
                  setFSection('')
                }}
                className={inp}
              >
                <option value="">{isBn ? 'সব শ্রেণি' : 'All Classes'}</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select value={fSection} onChange={(e) => setFSection(e.target.value)} className={inp}>
                <option value="">{isBn ? 'সব সেকশন' : 'All Sections'}</option>
                {(fClass ? sectionsMap[fClass] || [] : allSections).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button
                onClick={selectAll}
                className="py-1.5 rounded-[0.4375rem] text-[0.6875rem] cursor-pointer font-['Inter',sans-serif] font-medium"
                style={{
                  border: `1px solid ${selected.length > 0 ? 'var(--brand)' : 'var(--border)'}`,
                  background: selected.length > 0 ? 'var(--brand-light)' : 'var(--bg-secondary)',
                  color: selected.length > 0 ? 'var(--brand)' : 'var(--text-secondary)',
                }}
              >
                {selected.length > 0
                  ? `${selected.length} ${isBn ? 'নির্বাচিত' : 'selected'}`
                  : isBn
                    ? `সব বাছুন (${filtered.length})`
                    : `Select All (${filtered.length})`}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Preview */}
        <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-[0.875rem] p-4">
          <div className="flex items-center justify-between mb-3.5">
            <span className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
              {isBn ? 'প্রিভিউ' : 'Preview'} ({displayList.length} {isBn ? 'জন' : 'cards'})
            </span>
          </div>
          {(!serverSynced && !isLocalComputerMode()) || (syncing && allStudents.length === 0) ? (
            <SkeletonCards count={6} />
          ) : displayList.length === 0 ? (
            <div className="text-center p-10 text-[var(--text-muted)]">
              <IdCard size={32} className="block mx-auto mb-2 opacity-30" />
              {isBn ? 'কোনো ছাত্র নির্বাচন করুন' : 'Select students to preview'}
            </div>
          ) : (
            <div className="flex flex-wrap gap-3 justify-start">
              {displayList.map((s) => (
                <IDCard key={s.id} student={s} template={template} fields={fields} institution={institutionName} isBn={isBn} qrDataUrl={qrMap[s.id]} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
