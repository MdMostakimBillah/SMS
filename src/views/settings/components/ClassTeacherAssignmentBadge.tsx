import React, { useMemo } from 'react'
import { Building2, X } from 'lucide-react'
import { useClassStore } from '@/store/classStore'
import { useTeacherStore } from '@/store/teacherStore'

interface Props {
  teacherId: string
  bn: boolean
  canEdit: boolean
}

/**
 * Displays and manages a teacher's Class Teacher section assignments directly
 * inside Roles & Permissions so `own_class` data scope works immediately.
 */
export const ClassTeacherAssignmentBadge = React.memo(function ClassTeacherAssignmentBadge({
  teacherId,
  bn,
  canEdit,
}: Props) {
  const classes = useClassStore((s) => s.classes)
  const updateSection = useClassStore((s) => s.updateSection)
  const teachers = useTeacherStore((s) => s.teachers)

  const assigned = useMemo(() => {
    const list: Array<{ classId: string; sectionId: string; label: string }> = []
    for (const cls of classes) {
      const clsName = bn ? cls.nameBn || cls.name : cls.name
      for (const sec of cls.sections || []) {
        if (sec.classTeacherId && sec.classTeacherId.toLowerCase() === teacherId.toLowerCase()) {
          list.push({
            classId: cls.id,
            sectionId: sec.id,
            label: `${clsName} - ${sec.name}`,
          })
        }
      }
    }
    return list
  }, [classes, teacherId, bn])

  const allOptions = useMemo(() => {
    const opts: Array<{ value: string; classId: string; sectionId: string; label: string; assignedToOther?: string }> = []
    for (const cls of classes) {
      const clsName = bn ? cls.nameBn || cls.name : cls.name
      for (const sec of cls.sections || []) {
        if (sec.classTeacherId && sec.classTeacherId.toLowerCase() === teacherId.toLowerCase()) continue
        const otherTeacher = sec.classTeacherId ? teachers.find((t) => t.id === sec.classTeacherId) : undefined
        opts.push({
          value: `${cls.id}::${sec.id}`,
          classId: cls.id,
          sectionId: sec.id,
          label: `${clsName} - ${sec.name}`,
          assignedToOther: otherTeacher ? (bn ? otherTeacher.nameBn || otherTeacher.nameEn : otherTeacher.nameEn) : undefined,
        })
      }
    }
    return opts
  }, [classes, teacherId, teachers, bn])

  const handleAssign = (val: string) => {
    if (!val || !canEdit) return
    const [classId, sectionId] = val.split('::')
    if (classId && sectionId) {
      updateSection(classId, sectionId, { classTeacherId: teacherId })
    }
  }

  const handleRemove = (classId: string, sectionId: string) => {
    if (!canEdit) return
    updateSection(classId, sectionId, { classTeacherId: '' })
  }

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-[0.625rem] font-medium text-[var(--text-muted)]">
        <Building2 size={10} className="text-[var(--brand)]" />
        {bn ? 'নির্ধারিত শ্রেণি:' : 'Assigned Class:'}
      </span>

      {assigned.length === 0 ? (
        <span className="text-[0.625rem] px-1.5 py-0.5 rounded bg-[var(--amber-light)] text-[var(--amber)] font-medium">
          {bn ? 'শ্রেণি নির্ধারিত নেই' : 'No class assigned'}
        </span>
      ) : (
        assigned.map((item) => (
          <span
            key={`${item.classId}-${item.sectionId}`}
            className="inline-flex items-center gap-1 text-[0.625rem] font-semibold px-1.5 py-0.5 rounded bg-[var(--brand-light)] text-[var(--brand)]"
          >
            {item.label}
            {canEdit && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleRemove(item.classId, item.sectionId)
                }}
                aria-label={bn ? `${item.label} সরান` : `Remove ${item.label}`}
                className="bg-transparent border-none p-0 text-[var(--brand)] hover:text-[var(--red)] cursor-pointer flex items-center"
              >
                <X size={10} />
              </button>
            )}
          </span>
        ))
      )}

      {canEdit && allOptions.length > 0 && (
        <select
          value=""
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => handleAssign(e.target.value)}
          aria-label={bn ? 'শ্রেণি নির্ধারণ করুন' : 'Assign class section'}
          className="h-6 px-1.5 rounded border border-[var(--border)] bg-[var(--bg-primary)] text-[0.625rem] text-[var(--text-secondary)] outline-none focus:border-[var(--brand)] cursor-pointer"
        >
          <option value="">{bn ? '+ শ্রেণি যোগ করুন' : '+ Assign class'}</option>
          {allOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}{opt.assignedToOther ? ` (${opt.assignedToOther})` : ''}
            </option>
          ))}
        </select>
      )}
    </div>
  )
})
