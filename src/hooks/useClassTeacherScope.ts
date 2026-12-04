import { useMemo, useCallback } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { usePermission } from '@/hooks/usePermission'
import { useTeacherStore } from '@/store/teacherStore'
import { useClassStore } from '@/store/classStore'
import { useSessionStudents } from '@/store/admissionStore'
import {
  resolveTeacherIdentifiers,
  getAssignedClassSections,
  filterStudentsForClassTeacher,
  type AssignedClassSection,
} from '@/lib/classTeacherScope'
import type { StudentAdmission } from '@/pages/students/admission/types'

export interface UseClassTeacherScopeResult {
  /** True when the current non-admin user has `dataScope === 'own_class'`. */
  isOwnClassScope: boolean
  /** Assigned `(ClassInfo, ClassSection)` pairs where this teacher is Class Teacher. */
  assignedSections: AssignedClassSection[]
  /** Session students filtered to the teacher's assigned class/section(s) when `isOwnClassScope` is true. */
  scopedStudents: StudentAdmission[]
  /** Helper to filter any student array by the active class-teacher scope. */
  filterStudents: <T extends { class?: string | null; section?: string | null }>(list: T[]) => T[]
}

/**
 * Resolves the active user's Class Teacher assignments (`own_class` data scope)
 * and filters student datasets to only their assigned class & section(s).
 */
export function useClassTeacherScope(): UseClassTeacherScopeResult {
  const { user } = useAuth()
  const { isAdmin, dataScope, staff } = usePermission()
  const teachers = useTeacherStore((s) => s.teachers)
  const classes = useClassStore((s) => s.classes)
  const sessionStudents = useSessionStudents()

  const isOwnClassScope = !isAdmin && dataScope === 'own_class'

  const teacherIds = useMemo(
    () =>
      resolveTeacherIdentifiers(
        {
          userId: user?.id,
          staffId: user?.staffId,
          studentId: user?.studentId,
          email: user?.email,
          staffRecordId: staff?.staffId,
        },
        teachers
      ),
    [user?.id, user?.staffId, user?.studentId, user?.email, staff?.staffId, teachers]
  )

  const assignedSections = useMemo(
    () => getAssignedClassSections(classes, teacherIds),
    [classes, teacherIds]
  )

  const filterStudents = useCallback(
    <T extends { class?: string | null; section?: string | null }>(list: T[]): T[] =>
      filterStudentsForClassTeacher(list, assignedSections, isOwnClassScope),
    [assignedSections, isOwnClassScope]
  )

  const scopedStudents = useMemo(
    () => filterStudentsForClassTeacher(sessionStudents, assignedSections, isOwnClassScope),
    [sessionStudents, assignedSections, isOwnClassScope]
  )

  return {
    isOwnClassScope,
    assignedSections,
    scopedStudents,
    filterStudents,
  }
}
