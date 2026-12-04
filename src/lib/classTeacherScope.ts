import type { ClassInfo, ClassSection } from '@/store/classStore'
import { isStudentInSection } from '@/lib/classStudentCount'

export interface AssignedClassSection {
  cls: ClassInfo
  section: ClassSection
}

export interface TeacherIdentityInput {
  userId?: string | null
  staffId?: string | null
  studentId?: string | null
  email?: string | null
  staffRecordId?: string | null
}

/**
 * Collects all possible IDs that could appear in `ClassSection.classTeacherId`
 * for the currently logged-in employee/teacher.
 */
export function resolveTeacherIdentifiers(
  identity: TeacherIdentityInput,
  teachers: Array<{ id: string; email?: string | null }>
): Set<string> {
  const ids = new Set<string>()
  const add = (val?: string | null) => {
    const clean = String(val || '').trim()
    if (clean) ids.add(clean)
  }

  add(identity.staffId)
  add(identity.studentId)
  add(identity.userId)
  add(identity.staffRecordId)

  const emailLower = (identity.email || '').trim().toLowerCase()
  for (const t of teachers) {
    if (
      (identity.staffId && t.id === identity.staffId) ||
      (identity.studentId && t.id === identity.studentId) ||
      (identity.userId && t.id === identity.userId) ||
      (identity.staffRecordId && t.id === identity.staffRecordId) ||
      (emailLower && t.email && t.email.trim().toLowerCase() === emailLower)
    ) {
      add(t.id)
    }
  }

  return ids
}

/**
 * Returns every `(ClassInfo, ClassSection)` pair where `section.classTeacherId`
 * matches one of the teacher's identifiers.
 */
export function getAssignedClassSections(
  classes: ClassInfo[],
  teacherIds: Set<string>
): AssignedClassSection[] {
  if (teacherIds.size === 0) return []
  const normalizedIds = new Set(Array.from(teacherIds).map((id) => id.toLowerCase()))
  const assigned: AssignedClassSection[] = []

  for (const cls of classes) {
    for (const section of cls.sections || []) {
      const ctId = String(section.classTeacherId || '').trim().toLowerCase()
      if (ctId && normalizedIds.has(ctId)) {
        assigned.push({ cls, section })
      }
    }
  }

  return assigned
}

/**
 * Checks whether a student belongs to any of the given assigned class/sections.
 */
export function isStudentInAssignedSections(
  student: { class?: string | null; section?: string | null },
  assignedSections: AssignedClassSection[]
): boolean {
  if (assignedSections.length === 0) return false
  return assignedSections.some(({ cls, section }) => isStudentInSection(student, cls, section))
}

/**
 * Filters a list of students to the teacher's assigned class/section(s) when `ownClassOnly` is true.
 */
export function filterStudentsForClassTeacher<T extends { class?: string | null; section?: string | null }>(
  students: T[],
  assignedSections: AssignedClassSection[],
  ownClassOnly: boolean
): T[] {
  if (!ownClassOnly) return students
  if (assignedSections.length === 0) return []
  return students.filter((s) => isStudentInAssignedSections(s, assignedSections))
}
