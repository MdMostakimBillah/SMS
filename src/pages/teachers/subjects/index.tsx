import { useState, useMemo, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Plus, AlertTriangle, BookOpen, Filter, X, Edit2, Trash2, Building2 } from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { useShallow } from 'zustand/shallow'
import { useTeacherStore } from '@/store/teacherStore'
import { useNavChain, useNavChainClearOnMount } from '@/hooks/useNavChain'
import { useNavPath } from '@/hooks/useNavPath'
import { usePermission } from '@/hooks/usePermission'
import type { Subject } from '@/pages/teachers/types'
import { subjectsApi } from '@/lib/api'
import { isLocalComputerMode } from '@/lib/storageMode'
import { serverSubjectToSubject, getSubjectDepartmentIds } from '@/lib/teacherMappers'
import ModernCheckbox from '@/components/ui/ModernCheckbox'
import { SkeletonTable } from '@/components/ui/Skeleton'

const sel =
  'py-[0.4375rem] px-[0.5625rem] rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] text-xs font-[inherit] cursor-pointer outline-none'

export default function SubjectsPage() {
  const navigate = useNavigate()
  const nav = useNavPath()
  const isBn = useBn()
  const { subjects, departments, legacyDepartments, teachers, serverSynced, syncError, addSubject, updateSubject, deleteSubject, upsertServerSubject, removeServerSubject, syncFromServer } = useTeacherStore(
    useShallow((s) => ({
      subjects: s.subjects,
      departments: s.departments,
      legacyDepartments: s.legacyDepartments,
      teachers: s.teachers,
      serverSynced: s.serverSynced,
      syncError: s.syncError,
      addSubject: s.addSubject,
      updateSubject: s.updateSubject,
      deleteSubject: s.deleteSubject,
      upsertServerSubject: s.upsertServerSubject,
      removeServerSubject: s.removeServerSubject,
      syncFromServer: s.syncFromServer,
    }))
  )
  const { canCreate } = usePermission()

  useEffect(() => {
    void syncFromServer()
  }, [syncFromServer])

  /** Server departments + local legacy backups so older subjects still resolve names. */
  const allDepartments = useMemo(
    () => [...departments, ...legacyDepartments.filter((l) => !departments.some((d) => d.id === l.id))],
    [departments, legacyDepartments]
  )

  const { pushToChain, popFromChain, getChain, setRedirectTimestamp } = useNavChain()
  useNavChainClearOnMount()

  const [fDept, setFDept] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [editS, setEditS] = useState<Subject | null>(null)
  const [delConfirm, setDelConfirm] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [newNameBn, setNewNameBn] = useState('')
  const [newDeptIds, setNewDeptIds] = useState<string[]>([])
  const filtered = useMemo(
    () => (fDept ? subjects.filter((s) => getSubjectDepartmentIds(s).includes(fDept)) : subjects),
    [subjects, fDept]
  )

  const getDeptLabel = (d: { name: string; nameBn: string }) =>
    (isBn ? d.nameBn || d.name : d.name || d.nameBn) || '—'

  const getDeptName = (id: string) => {
    const clean = String(id || '').trim()
    if (!clean) return '—'
    const byId = allDepartments.find((x) => x.id === clean)
    if (byId) return getDeptLabel(byId)
    const lower = clean.toLowerCase()
    const byName = allDepartments.find(
      (x) => x.name.trim().toLowerCase() === lower || (x.nameBn && x.nameBn.trim() === clean)
    )
    return byName ? getDeptLabel(byName) : '—'
  }

  const getSubjectTeacherCount = (id: string) => teachers.filter((t) => t.subjectIds.includes(id)).length

  const handleAdd = async () => {
    if (!newName.trim() || newDeptIds.length === 0) return
    const now = new Date().toISOString().split('T')[0]
    const nextNum =
      subjects.reduce((max, s) => {
        const m = s.id.match(/^SUB-(\d+)$/i)
        return m ? Math.max(max, parseInt(m[1], 10)) : max
      }, 0) + 1
    const localId = `SUB-${String(nextNum).padStart(3, '0')}`

    // Always update local PC storage (Zustand + Vault) immediately
    addSubject({
      id: localId,
      name: newName.trim(),
      nameBn: newNameBn.trim(),
      departmentId: newDeptIds[0],
      departmentIds: newDeptIds,
      createdAt: now,
      updatedAt: now,
    })

    if (isLocalComputerMode()) {
      setNewName('')
      setNewNameBn('')
      setNewDeptIds([])
      setShowAdd(false)
      return
    }

    // Also persist to database in cloud/server mode
    try {
      const created = await subjectsApi.create({
        name: newName.trim(),
        nameBn: newNameBn.trim() || null,
        departmentId: newDeptIds[0] || null,
        departmentIds: newDeptIds,
      })
      if (created?.id) {
        if (created.id !== localId) {
          deleteSubject(localId)
        }
        upsertServerSubject(serverSubjectToSubject(created))
      }
    } catch (err) {
      console.warn('[Subjects] Database create error (persisted to local PC storage):', err)
    }
    setNewName('')
    setNewNameBn('')
    setNewDeptIds([])
    setShowAdd(false)
  }

  const handleEdit = async () => {
    if (!editS || !newName.trim() || newDeptIds.length === 0) return
    // Always update local PC storage (Zustand + Vault) immediately
    updateSubject(editS.id, {
      name: newName.trim(),
      nameBn: newNameBn.trim(),
      departmentId: newDeptIds[0],
      departmentIds: newDeptIds,
    })

    if (isLocalComputerMode()) {
      setEditS(null)
      setNewName('')
      setNewNameBn('')
      setNewDeptIds([])
      return
    }

    // Also persist to database in cloud/server mode
    try {
      const payload = {
        name: newName.trim(),
        nameBn: newNameBn.trim() || null,
        departmentId: newDeptIds[0] || null,
        departmentIds: newDeptIds,
      }
      const isLocalDraft = editS.id.startsWith('SUB-') || editS.id.startsWith('local-')
      if (isLocalDraft) {
        const created = await subjectsApi.create(payload)
        if (created?.id) {
          if (created.id !== editS.id) deleteSubject(editS.id)
          upsertServerSubject(serverSubjectToSubject(created))
        }
      } else {
        try {
          const updated = await subjectsApi.update(editS.id, payload)
          if (updated?.id) {
            upsertServerSubject(serverSubjectToSubject(updated))
          }
        } catch (err) {
          const status = err && typeof err === 'object' && 'status' in err ? (err as { status: number }).status : 0
          if (status === 404) {
            const created = await subjectsApi.create(payload)
            if (created?.id) {
              if (created.id !== editS.id) deleteSubject(editS.id)
              upsertServerSubject(serverSubjectToSubject(created))
            }
          } else {
            throw err
          }
        }
      }
    } catch (err) {
      console.warn('[Subjects] Database update error (persisted to local PC storage):', err)
    }
    setEditS(null)
    setNewName('')
    setNewNameBn('')
    setNewDeptIds([])
  }

  const handleDelete = async (id: string) => {
    // Always delete from local PC storage (Zustand + Vault) immediately
    deleteSubject(id)
    removeServerSubject(id)

    if (isLocalComputerMode()) {
      setDelConfirm(null)
      return
    }

    // Also delete from database in cloud/server mode
    try {
      await subjectsApi.delete(id)
    } catch (err) {
      console.warn('[Subjects] Database delete error:', err)
    }
    setDelConfirm(null)
  }

  const startEdit = (s: Subject) => {
    setNewName(s.name)
    setNewNameBn(s.nameBn)
    setNewDeptIds(getSubjectDepartmentIds(s))
    setEditS(s)
  }

  const toggleDept = (deptId: string) => {
    setNewDeptIds((prev) => (prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId]))
  }

  const input =
    'w-full py-[0.5625rem] px-[0.6875rem] rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-[inherit] outline-none'

  return (
    <div>
      {/* Add/Edit Modal */}
      {(showAdd || editS) && createPortal(
        <div className="modal-overlay">
          <div className="modal-content modal-box" style={{ maxWidth: '25rem' }}>
            <h3 className="text-[0.9375rem] font-semibold text-[var(--text-primary)] mb-[0.875rem]">
              {editS ? (isBn ? 'বিষয় এডিট করুন' : 'Edit Subject') : isBn ? 'নতুন বিষয়' : 'New Subject'}
            </h3>
            <div className="flex flex-col gap-[0.625rem]">
              <div>
                <label className="text-[0.6875rem] font-medium text-[var(--text-secondary)] mb-1 block">
                  {isBn ? 'নাম (ইংরেজি) *' : 'Name (English) *'}
                </label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className={input}
                  placeholder={isBn ? 'বিষয়ের নাম' : 'Subject name'}
                />
              </div>
              <div>
                <label className="text-[0.6875rem] font-medium text-[var(--text-secondary)] mb-1 block">
                  {isBn ? 'নাম (বাংলা)' : 'Name (Bangla)'}
                </label>
                <input
                  value={newNameBn}
                  onChange={(e) => setNewNameBn(e.target.value)}
                  className={input}
                  placeholder={isBn ? 'বাংলায় নাম' : 'Bangla name'}
                />
              </div>
              <div>
                <label className="text-[0.6875rem] font-medium text-[var(--text-secondary)] mb-1 block">
                  {isBn ? 'বিভাগ * (একাধিক নির্বাচন করতে পারেন)' : 'Departments * (select multiple)'}
                </label>
                <div className="flex flex-wrap gap-2 p-2 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg min-h-[2.5rem]">
                  {allDepartments.map((d) => (
                    <label
                      key={d.id}
                      className={`flex items-center gap-[0.3125rem] cursor-pointer py-1 px-2 rounded-md text-xs transition-all ${newDeptIds.includes(d.id) ? 'bg-[var(--brand-light)] border border-[var(--brand)] text-[var(--brand)]' : 'bg-[var(--bg-primary)] border border-[var(--border)] text-[var(--text-secondary)]'}`}
                    >
                      <ModernCheckbox
                        checked={newDeptIds.includes(d.id)}
                        onChange={() => toggleDept(d.id)}
                        color="brand"
                        size="xs"
                      />
                      {getDeptLabel(d)}
                    </label>
                  ))}
                </div>
                {newDeptIds.length === 0 && (
                  <div className="text-[0.625rem] text-[var(--red)] mt-1">
                    {isBn ? 'কমপক্ষে একটি বিভাগ নির্বাচন করুন' : 'Select at least one department'}
                  </div>
                )}
              </div>
            </div>
            <div className="flex gap-2 justify-end mt-4">
              <button
                onClick={() => {
                  setShowAdd(false)
                  setEditS(null)
                  setNewName('')
                  setNewNameBn('')
                  setNewDeptIds([])
                }}
                className="py-2 px-[0.875rem] rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] text-xs cursor-pointer font-[inherit]"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              {canCreate('teachers.subjects') && (
                <button
                  onClick={editS ? handleEdit : handleAdd}
                  className="py-2 px-[0.875rem] rounded-lg bg-[var(--brand)] border-none text-white text-xs font-semibold cursor-pointer font-[inherit]"
                >
                  {editS ? (isBn ? 'সংরক্ষণ' : 'Save') : isBn ? 'যোগ করুন' : 'Add'}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Confirmation */}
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
              {isBn ? 'এই বিষয়টি স্থায়ীভাবে মুছে ফেলা হবে।' : 'This subject will be permanently deleted.'}
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setDelConfirm(null)}
                className="py-2 px-[0.875rem] rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] text-[0.8125rem] cursor-pointer font-[inherit]"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              {canCreate('teachers.subjects') && (
                <button
                  onClick={() => {
                    if (delConfirm) handleDelete(delConfirm)
                  }}
                  className="py-2 px-[0.875rem] rounded-lg bg-[var(--red)] border-none text-white text-[0.8125rem] font-semibold cursor-pointer font-[inherit]"
                >
                  {isBn ? 'মুছে ফেলুন' : 'Delete'}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Header */}
      <div className="flex items-center gap-[0.625rem] mb-4 flex-wrap">
        <button
          onClick={() => {
            const prev = popFromChain()
            if (prev) {
              navigate(prev.path)
            } else {
              navigate(nav('/teachers'))
            }
          }}
          className="flex items-center gap-[0.3125rem] py-[0.4375rem] px-3 rounded-[0.5625rem] bg-[var(--bg-primary)] border border-[var(--border)] cursor-pointer text-[0.8125rem] text-[var(--text-secondary)] font-[inherit] shrink-0"
        >
          <ArrowLeft size={14} />
          {isBn ? 'ফিরে যান' : 'Back'}
        </button>
        <div className="flex-1">
          {/* Breadcrumb */}
          {(() => {
            const chain = getChain()
            if (chain.length === 0) return null
            return (
              <div className="flex items-center gap-1 text-[0.6875rem] text-[var(--text-muted)] mb-1 flex-wrap">
                {chain.map((item: { path: string; label: string }, idx: number) => (
                  <span key={idx} className="flex items-center gap-1">
                    {idx > 0 && <span className="text-[var(--text-muted)]">›</span>}
                    <button
                      onClick={() => {
                        navigate(item.path)
                      }}
                      className="py-[0.1875rem] px-[0.5rem] rounded bg-[var(--bg-secondary)] border border-[var(--border)] hover:bg-[var(--brand-light)] hover:border-[var(--brand)] hover:text-[var(--brand)] cursor-pointer text-[inherit] font-[inherit] transition-colors"
                    >
                      {item.label}
                    </button>
                  </span>
                ))}
                <span className="text-[var(--text-muted)]">›</span>
                <span className="py-[0.1875rem] px-[0.5rem] rounded bg-[var(--brand)] text-white font-medium">
                  {isBn ? 'বিষয়' : 'Subjects'}
                </span>
              </div>
            )
          })()}
          <h1 className="text-[1.375rem] font-semibold text-[var(--text-primary)]">{isBn ? 'বিষয় ব্যবস্থাপনা' : 'Subjects'}</h1>
          <p className="text-[0.8125rem] text-[var(--text-secondary)] mt-[0.1875rem]">
            {isBn ? `মোট ${filtered.length} টি বিষয়` : `${filtered.length} subjects`}
          </p>
        </div>
        {canCreate('teachers.subjects') && (
          <button
            onClick={() => {
              setShowAdd(true)
              setNewName('')
              setNewNameBn('')
              setNewDeptIds([])
            }}
            className="flex items-center gap-[0.3125rem] py-2 px-[0.875rem] rounded-[0.5625rem] bg-[var(--green-light)] border border-[var(--green)] text-[var(--green)] text-[0.8125rem] cursor-pointer font-[inherit] font-medium"
          >
            <Plus size={14} />
            {isBn ? 'নতুন যোগ করুন' : 'Add Subject'}
          </button>
        )}
        {allDepartments.length === 0 && canCreate('teachers.departments') && (
          <button
            onClick={() => {
              pushToChain({ path: nav('/teachers/subjects'), label: isBn ? 'বিষয়' : 'Subjects' })
              setRedirectTimestamp()
              navigate(nav('/teachers/departments'))
            }}
            className="flex items-center gap-[0.3125rem] py-2 px-[0.875rem] rounded-[0.5625rem] bg-[var(--brand)] text-white text-[0.8125rem] cursor-pointer font-[inherit] font-medium"
          >
            <Building2 size={14} />
            {isBn ? 'বিভাগ তৈরি করুন' : 'Create Department'}
            <ArrowRight size={14} />
          </button>
        )}
      </div>

      {/* Filter */}
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl py-3 px-[0.875rem] mb-[0.625rem]">
        <div className="flex items-center gap-2">
          <Filter size={14} className="text-[var(--text-muted)]" />
          <select value={fDept} onChange={(e) => setFDept(e.target.value)} className={sel}>
            <option value="">{isBn ? 'সব বিভাগ' : 'All Departments'}</option>
            {allDepartments.map((d) => (
              <option key={d.id} value={d.id}>
                {getDeptLabel(d)}
              </option>
            ))}
          </select>
          {fDept && (
            <button
              onClick={() => setFDept('')}
              className="flex items-center gap-1 py-1 px-[0.625rem] rounded-md bg-[var(--red-light)] border border-[var(--red)] text-[var(--red)] text-[0.6875rem] cursor-pointer font-[inherit]"
            >
              <X size={11} />
              {isBn ? 'ফিল্টার সরান' : 'Clear'}
            </button>
          )}
        </div>
      </div>

      {/* Table or Skeleton */}
      {!serverSynced && syncError ? (
        <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-[0.875rem] p-8 text-center flex flex-col items-center gap-3">
          <AlertTriangle size={26} className="text-[var(--red)]" />
          <p className="text-sm text-[var(--text-secondary)]">{isBn ? 'সার্ভার ডেটা লোড করা যায়নি' : 'Server data could not be loaded'}</p>
          <p className="text-xs text-[var(--text-muted)]">{syncError}</p>
          <button
            onClick={() => void syncFromServer()}
            className="px-4 py-2 rounded-lg bg-[var(--brand)] border-0 text-white text-[0.8125rem] cursor-pointer"
          >
            {isBn ? 'আবার চেষ্টা করুন' : 'Retry'}
          </button>
        </div>
      ) : !serverSynced ? (
        <SkeletonTable rows={6} columns={6} />
      ) : (
      <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-[0.875rem] overflow-hidden">
        <div className="overflow-x-auto overflow-y-auto max-h-[70vh]">
          <table className="w-full border-collapse text-xs min-w-[31.25rem]">
            <thead className="sticky top-0 z-10" style={{ background: 'var(--bg-secondary)' }}>
              <tr className="bg-[var(--bg-secondary)] border-b border-[var(--border)]">
                {[
                  { l: '#', w: '3.125rem', align: 'center' as const },
                  { l: isBn ? 'নাম (ইংরেজি)' : 'Name (EN)', align: 'left' as const },
                  { l: isBn ? 'নাম (বাংলা)' : 'Name (BN)', align: 'left' as const },
                  { l: isBn ? 'বিভাগ' : 'Department', align: 'left' as const },
                  { l: isBn ? 'শিক্ষক' : 'Teachers', w: '5rem', align: 'center' as const },
                  { l: isBn ? 'অ্যাকশন' : 'Action', w: '5.625rem', align: 'center' as const },
                ].map((h) => (
                  <th
                    key={h.l}
                    className={`py-3 px-3 text-[0.625rem] font-semibold text-[var(--text-muted)] uppercase tracking-wider whitespace-nowrap text-${h.align}`}
                  >
                    {h.l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-[var(--text-muted)]">
                    <BookOpen size={28} className="block mx-auto mb-2 opacity-30" />
                    {isBn ? 'কোনো বিষয় পাওয়া যায়নি' : 'No subjects found'}
                    {allDepartments.length === 0 && (
                      <div className="mt-3">
                        <p className="text-[0.75rem] text-[var(--text-secondary)] mb-2">
                          {isBn ? 'প্রথমে বিভাগ তৈরি করুন' : 'Create departments first'}
                        </p>
                        {canCreate('teachers.departments') && (
                          <button
                            onClick={() => {
                              const chain = JSON.parse(localStorage.getItem('edutech_navChain') || '[]')
                              chain.push({ path: nav('/teachers/subjects'), label: isBn ? 'বিষয়' : 'Subjects' })
                              localStorage.setItem('edutech_navChain', JSON.stringify(chain))
                              sessionStorage.setItem('edutech_lastRedirect', String(Date.now()))
                              navigate(nav('/teachers/departments'))
                            }}
                            className="py-2 px-4 rounded-lg bg-[var(--brand)] text-white text-[0.8125rem] font-medium cursor-pointer border-none"
                          >
                            {isBn ? 'বিভাগ তৈরি করুন →' : 'Create Departments →'}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((s, i) => (
                  <tr key={s.id} className="border-b border-[var(--border)] hover:bg-[var(--bg-secondary)]">
                    <td className="py-3 px-3 text-[var(--text-muted)] font-semibold text-[0.6875rem] text-center">{i + 1}</td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-[var(--green-light)] flex items-center justify-center shrink-0">
                          <BookOpen size={16} className="text-[var(--green)]" />
                        </div>
                        <span className="text-[0.8125rem] font-medium text-[var(--text-primary)]">{s.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-[var(--text-secondary)]">{s.nameBn || '—'}</td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {(() => {
                          const deptIds = getSubjectDepartmentIds(s)
                          if (deptIds.length === 0) {
                            return <span className="text-[0.6875rem] text-[var(--text-muted)]">—</span>
                          }
                          return deptIds.map((deptId) => (
                            <span
                              key={deptId}
                              className="text-[0.625rem] font-medium py-[0.125rem] px-[0.375rem] rounded bg-[var(--amber-light)] text-[var(--amber)]"
                            >
                              {getDeptName(deptId)}
                            </span>
                          ))
                        })()}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className="text-xs font-semibold text-[var(--brand)] bg-[var(--brand-light)] py-[0.1875rem] px-2 rounded-md">
                        {getSubjectTeacherCount(s.id)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="flex gap-1 justify-center">
                        {canCreate('teachers.subjects') && (
                          <button
                            onClick={() => startEdit(s)}
                            title={isBn ? 'এডিট' : 'Edit'}
                            className="w-7 h-7 rounded-[0.4375rem] bg-[var(--amber-light)] border-none cursor-pointer flex items-center justify-center text-[var(--amber)]"
                          >
                            <Edit2 size={12} />
                          </button>
                        )}
                        {canCreate('teachers.subjects') && (
                          <button
                            onClick={() => setDelConfirm(s.id)}
                            title={isBn ? 'মুছুন' : 'Delete'}
                            className="w-7 h-7 rounded-[0.4375rem] bg-[var(--red-light)] border-none cursor-pointer flex items-center justify-center text-[var(--red)]"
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
      </div>
      )}
    </div>
  )
}
