import { getSlug } from '@/lib/storage'
import { authApi } from '@/lib/api'
import { isLocalComputerMode } from '@/lib/storageMode'
import { useClassStore } from '@/store/classStore'
import { usePermissionStore, type RolePerm } from '@/store/permissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useUserAccountStore } from '@/store/userAccountStore'
import type { Teacher } from '@/pages/teachers/types'

/**
 * Resolves the active institution slug or ID across direct login, URL slug,
 * and Super Admin "viewing as institution" contexts.
 */
export function resolveActiveSchoolTarget(userSchoolId?: string | null): string | undefined {
  if (typeof sessionStorage !== 'undefined') {
    const viewingId = sessionStorage.getItem('edutech_viewing_id')
    if (viewingId) return viewingId
  }
  const slug = getSlug()
  if (slug) return slug
  if (typeof sessionStorage !== 'undefined') {
    const schoolId = sessionStorage.getItem('edutech_school_id')
    if (schoolId) return schoolId
  }
  return userSchoolId || undefined
}

/**
 * Distinguishes non-teaching Staff members from Teaching staff using category
 * with designation fallback for legacy records.
 */
export function isStaffCategory(employee: Pick<Teacher, 'category' | 'designation'>): boolean {
  if (employee.category === 'staff') return true
  if (employee.category === 'teacher') return false
  const desig = (employee.designation || '').toLowerCase()
  return /accountant|librarian|hr|transport|driver|reception|clerk|peon|guard|office|staff|cashier/.test(desig)
}

/**
 * Resolves the best matching system role ID for a teacher or staff member
 * based on category and designation.
 */
export function resolveDefaultRoleIdForEmployee(
  employee: Pick<Teacher, 'category' | 'designation'>,
  roles: RolePerm[]
): string {
  const findRoleId = (id: string) => roles.find((r) => r.id === id)?.id
  const desig = (employee.designation || '').toLowerCase()

  if (desig.includes('accountant') || desig.includes('cashier') || desig.includes('finance')) {
    const id = findRoleId('role-accountant')
    if (id) return id
  }
  if (desig.includes('librarian') || desig.includes('library')) {
    const id = findRoleId('role-librarian')
    if (id) return id
  }
  if (desig.includes('hr') || desig.includes('human resource')) {
    const id = findRoleId('role-hr_manager')
    if (id) return id
  }
  if (desig.includes('transport') || desig.includes('driver')) {
    const id = findRoleId('role-transport_staff')
    if (id) return id
  }
  if (desig.includes('reception') || desig.includes('front desk') || desig.includes('office') || desig.includes('clerk')) {
    const id = findRoleId('role-receptionist')
    if (id) return id
  }
  if (desig.includes('exam controller') || desig.includes('controller')) {
    const id = findRoleId('role-exam_controller')
    if (id) return id
  }
  if (desig.includes('class teacher')) {
    const id = findRoleId('role-class_teacher')
    if (id) return id
  }

  if (isStaffCategory(employee)) {
    return (
      findRoleId('role-receptionist') ||
      findRoleId('role-accountant') ||
      findRoleId('role-teacher') ||
      roles[0]?.id ||
      ''
    )
  }

  return findRoleId('role-teacher') || roles[0]?.id || ''
}

/**
 * Assigns a list of teachers/staff to roles (explicit roleId or inferred default),
 * ensures login accounts exist, and sets initial server passwords in cloud mode.
 */
export function assignEmployeesToRoles(
  employees: Teacher[],
  explicitRoleId?: string
): string[] {
  if (employees.length === 0) return []

  const permStore = usePermissionStore.getState()
  if (permStore.roles.length === 0) {
    permStore.ensurePresetRoles()
  }
  const roles = usePermissionStore.getState().roles
  const accStore = useUserAccountStore.getState()
  const { departments } = useTeacherStore.getState()
  const inst = useClassStore.getState().institution
  const slug = getSlug() || 'default'
  const defaultPw = accStore.defaultEmployeePassword || '123456'

  accStore.syncFromTeachers(employees, { id: slug, name: inst?.name || 'Institution', slug }, departments)

  const assignedPermIds: string[] = []
  for (const emp of employees) {
    const roleId = explicitRoleId || resolveDefaultRoleIdForEmployee(emp, roles)
    if (!roleId) continue
    const permId = permStore.assignStaffToRole({
      staffId: emp.id,
      staffName: emp.nameEn,
      staffNameBn: emp.nameBn,
      roleId,
      email: emp.email,
      defaultPassword: defaultPw,
    })
    assignedPermIds.push(permId)
    if (!isLocalComputerMode()) {
      void authApi.setStaffPassword({
        staffId: emp.id,
        password: defaultPw,
        name: emp.nameEn,
        email: emp.email,
      }).catch(() => {})
    }
  }
  return assignedPermIds
}
