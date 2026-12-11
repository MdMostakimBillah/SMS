import type { PrismaClient, Teacher, User } from '@prisma/client'
import { hash } from '@node-rs/argon2'
import {
  SCHOOL_AUTH_SELECT,
  asCleanString,
  doesUserBelongToInstitution,
  type SchoolAuthSummary,
} from './resolveSchool.js'
import { syncUserToNeonAuth } from './neonAuthSync.js'

export const EMPLOYEE_ARGON2_OPTIONS = {
  algorithm: 2,
  memoryCost: 64 * 1024,
  timeCost: 3,
  parallelism: 1,
} as const

export function buildEmployeeAuthEmail(teacherId: string, schoolId: string): string {
  return `emp_${teacherId.trim().toLowerCase()}@${schoolId}.internal`
}

export function extractTeacherIdFromAuthEmail(email: string): string | undefined {
  const m = email.trim().match(/^emp_([^@]+)@[^@]+\.internal$/i)
  return m?.[1]?.toUpperCase()
}

export interface EmployeeUserMeta {
  staffId: string
  photo: string | null
  nameEn: string | null
  nameBn: string | null
}

export async function resolveEmployeeMetaForUser(
  prisma: PrismaClient,
  user: Pick<User, 'role' | 'email' | 'schoolId'>
): Promise<EmployeeUserMeta | undefined> {
  if (user.role !== 'teacher') return undefined
  const fromSynthetic = extractTeacherIdFromAuthEmail(user.email)
  if (fromSynthetic) {
    if (user.schoolId) {
      const exact = await prisma.teacher.findFirst({
        where: { schoolId: user.schoolId, id: { equals: fromSynthetic, mode: 'insensitive' } },
        select: { id: true, photo: true, nameEn: true, nameBn: true },
      })
      if (exact) {
        return {
          staffId: exact.id,
          photo: exact.photo ?? null,
          nameEn: exact.nameEn ?? null,
          nameBn: exact.nameBn ?? null,
        }
      }
    }
    return { staffId: fromSynthetic, photo: null, nameEn: null, nameBn: null }
  }
  if (user.schoolId) {
    const byEmail = await prisma.teacher.findFirst({
      where: { schoolId: user.schoolId, email: { equals: user.email, mode: 'insensitive' } },
      select: { id: true, photo: true, nameEn: true, nameBn: true },
    })
    if (byEmail) {
      return {
        staffId: byEmail.id,
        photo: byEmail.photo ?? null,
        nameEn: byEmail.nameEn ?? null,
        nameBn: byEmail.nameBn ?? null,
      }
    }
  }
  return undefined
}

export async function resolveStaffIdForUser(
  prisma: PrismaClient,
  user: Pick<User, 'role' | 'email' | 'schoolId'>
): Promise<string | undefined> {
  const meta = await resolveEmployeeMetaForUser(prisma, user)
  return meta?.staffId
}

export async function ensureEmployeeAuthUser(
  prisma: PrismaClient,
  teacher: Pick<Teacher, 'id' | 'schoolId' | 'email' | 'nameEn' | 'nameBn' | 'status'> & { photo?: string | null },
  defaultPassword = '123456'
): Promise<(User & { school: SchoolAuthSummary | null }) | null> {
  const syntheticEmail = buildEmployeeAuthEmail(teacher.id, teacher.schoolId)
  const existingSynthetic = await prisma.user.findUnique({
    where: { email: syntheticEmail },
    include: { school: { select: SCHOOL_AUTH_SELECT } },
  })
  if (existingSynthetic) return existingSynthetic

  const cleanEmail = teacher.email?.trim().toLowerCase()
  if (cleanEmail) {
    const existingByEmail = await prisma.user.findUnique({
      where: { email: cleanEmail },
      include: { school: { select: SCHOOL_AUTH_SELECT } },
    })
    if (existingByEmail && existingByEmail.schoolId === teacher.schoolId && existingByEmail.role === 'teacher') {
      return existingByEmail
    }
  }

  let targetEmail = syntheticEmail
  if (cleanEmail) {
    const taken = await prisma.user.findUnique({ where: { email: cleanEmail }, select: { id: true } })
    if (!taken) targetEmail = cleanEmail
  }

  try {
    const pwHash = await hash(defaultPassword, EMPLOYEE_ARGON2_OPTIONS)
    const created = await prisma.user.create({
      data: {
        email: targetEmail,
        passwordHash: pwHash,
        name: teacher.nameEn || teacher.nameBn || teacher.id,
        role: 'teacher',
        schoolId: teacher.schoolId,
        avatar: teacher.photo ?? null,
        isActive: teacher.status !== 'inactive',
      },
      include: { school: { select: SCHOOL_AUTH_SELECT } },
    })
    await syncUserToNeonAuth(created)
    return created
  } catch (err: unknown) {
    // Handle concurrent first-time login race condition cleanly (P2002 unique email violation)
    const code = typeof err === 'object' && err !== null && 'code' in err ? (err as { code?: unknown }).code : undefined
    if (code === 'P2002') {
      return prisma.user.findUnique({
        where: { email: targetEmail },
        include: { school: { select: SCHOOL_AUTH_SELECT } },
      })
    }
    return null
  }
}

export async function findLoginUserWithEmployeeFallback(
  prisma: PrismaClient,
  rawIdentifier: string,
  institutionSlug?: string
): Promise<(User & { school: SchoolAuthSummary | null }) | null> {
  const clean = typeof rawIdentifier === 'string' ? rawIdentifier.replace(/\0/g, '').trim() : ''
  const cleanLower = clean.toLowerCase()
  const cleanInst = asCleanString(institutionSlug)
  if (!cleanLower) return null

  const directUser = await prisma.user.findUnique({
    where: { email: cleanLower },
    include: { school: { select: SCHOOL_AUTH_SELECT } },
  })
  if (directUser && (!cleanInst || doesUserBelongToInstitution(directUser, cleanInst))) {
    return directUser
  }

  const schoolScope = cleanInst
    ? {
        school: {
          OR: [
            { domain: { equals: cleanInst, mode: 'insensitive' as const } },
            { id: cleanInst },
          ],
        },
      }
    : {}

  const matchedTeacher = await prisma.teacher.findFirst({
    where: {
      ...schoolScope,
      OR: [
        { id: { equals: clean, mode: 'insensitive' } },
        { email: { equals: cleanLower, mode: 'insensitive' } },
        { phone: { equals: clean } },
      ],
    },
    select: {
      id: true,
      schoolId: true,
      email: true,
      nameEn: true,
      nameBn: true,
      status: true,
      photo: true,
    },
  })

  if (!matchedTeacher) return null

  const syntheticEmail = buildEmployeeAuthEmail(matchedTeacher.id, matchedTeacher.schoolId)
  const candidates = [syntheticEmail, matchedTeacher.email?.trim().toLowerCase()].filter(Boolean) as string[]

  const existingEmpUser = await prisma.user.findFirst({
    where: {
      schoolId: matchedTeacher.schoolId,
      role: 'teacher',
      email: { in: candidates },
    },
    include: { school: { select: SCHOOL_AUTH_SELECT } },
  })
  if (existingEmpUser) return existingEmpUser

  // Provision initial default account ('123456') for existing DB teacher on first ID login
  return ensureEmployeeAuthUser(prisma, matchedTeacher, '123456')
}
