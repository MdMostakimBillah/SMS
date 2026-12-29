import { randomUUID } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import type { MediaStorage } from '../storage'
import { audit } from '../audit'
import { uploadBase64Media } from './media-helper'
import {
  fetchNormalizedExamAndFeeData,
  mergeExamAttendanceLists,
  mergeFeePaymentLists,
  mergeMarkLists,
  upsertExamAttendancesBatch,
  upsertExamMarksBatch,
  upsertFeePaymentsBatch,
  type ExamAttendancePayload,
  type ExamMarkPayload,
  type FeePaymentPayload,
} from './examFeeRecords'

export interface SchoolCloudSummary {
  students: number
  teachers: number
  departments: number
  subjects: number
  designations: number
  notices: number
  mediaCount: number
  storageBytes: number
}

export interface MigrationBundle {
  metadata: {
    app: string
    version: string
    exportedAt: string
    schoolId: string
    schoolSlug: string
    schoolName: string
    counts: SchoolCloudSummary
  }
  stores: Record<string, unknown>
}

export interface PurgeResult {
  deletedStudents: number
  deletedTeachers: number
  deletedDepartments: number
  deletedSubjects: number
  deletedDesignations: number
  deletedNotices: number
  deletedMediaCount: number
  freedBytes: number
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback
  if (typeof raw !== 'string') return raw as T
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function unwrapState(entry: unknown): Record<string, unknown> {
  if (!entry || typeof entry !== 'object') return {}
  const record = entry as Record<string, unknown>
  if (record.state && typeof record.state === 'object') {
    return record.state as Record<string, unknown>
  }
  return record
}

async function streamToBuffer(stream: ReadableStream<Uint8Array> | NodeJS.ReadableStream): Promise<Buffer> {
  if ('getReader' in stream && typeof stream.getReader === 'function') {
    const reader = stream.getReader()
    const chunks: Uint8Array[] = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) chunks.push(value)
    }
    return Buffer.concat(chunks)
  }
  const chunks: Buffer[] = []
  for await (const chunk of stream as AsyncIterable<Uint8Array>) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks)
}

function extractMediaId(urlOrId: unknown): string | null {
  if (typeof urlOrId !== 'string' || !urlOrId) return null
  const match = urlOrId.match(/\/api\/media\/(?:public\/)?([a-zA-Z0-9_-]+)/)
  return match ? match[1] : null
}

async function resolveMediaToDataUrl(
  url: unknown,
  mediaMap: Map<string, { objectKey: string; mimeType: string }>,
  storage: MediaStorage | null | undefined,
  cache: Map<string, string>
): Promise<string> {
  if (typeof url !== 'string' || !url) return ''
  if (url.startsWith('data:')) return url
  const mediaId = extractMediaId(url)
  if (!mediaId || !storage) return url
  const cached = cache.get(mediaId)
  if (cached) return cached
  const meta = mediaMap.get(mediaId)
  if (!meta) return url
  try {
    const stream = await storage.getStream(meta.objectKey)
    const buf = await streamToBuffer(stream)
    const dataUrl = `data:${meta.mimeType};base64,${buf.toString('base64')}`
    cache.set(mediaId, dataUrl)
    return dataUrl
  } catch {
    return url
  }
}

async function uploadPhotoDataUrlToStorage(
  storage: MediaStorage | null | undefined,
  prisma: PrismaClient,
  schoolId: string,
  category: 'student_photo' | 'institution_logo' | 'institution_banner',
  val: unknown
): Promise<string | null> {
  if (typeof val !== 'string' || !val.trim()) return null
  if (!val.startsWith('data:image/')) return val
  if (!storage) return val
  // Reuse tested uploadBase64Media when possible; student_photo can safely share binary validation & R2 put
  if (category === 'institution_logo' || category === 'institution_banner') {
    return uploadBase64Media(storage, prisma, schoolId, category, val)
  }
  const matches = val.match(/^data:([A-Za-z-+/]+);base64,(.+)$/)
  if (!matches || matches.length !== 3) return val
  const mime = matches[1].toLowerCase()
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return val
  const buf = Buffer.from(matches[2], 'base64')
  if (buf.length === 0 || buf.length > 5 * 1024 * 1024) return val
  const ext = mime === 'image/jpeg' ? '.jpg' : mime === 'image/webp' ? '.webp' : '.png'
  const mediaId = randomUUID()
  const objectKey = `schools/${schoolId}/${category}/${mediaId}${ext}`
  try {
    await storage.put(objectKey, buf, mime)
    await prisma.mediaObject.create({
      data: {
        id: mediaId,
        schoolId,
        category,
        objectKey,
        fileName: `${category}_${mediaId}${ext}`,
        mimeType: mime,
        sizeBytes: buf.length,
      },
    })
    return `/api/media/${mediaId}`
  } catch {
    await storage.delete(objectKey).catch(() => undefined)
    return val
  }
}

/**
 * Summarize an institution's active Provider Cloud footprint (relational rows + R2 media bytes).
 */
export async function collectSchoolCloudSummary(
  prisma: PrismaClient,
  schoolId: string
): Promise<SchoolCloudSummary> {
  const [students, teachers, departments, subjects, designations, notices, mediaAgg] =
    await Promise.all([
      prisma.student.count({ where: { schoolId } }),
      prisma.teacher.count({ where: { schoolId } }),
      prisma.department.count({ where: { schoolId } }),
      prisma.subject.count({ where: { schoolId } }),
      prisma.designation.count({ where: { schoolId } }),
      prisma.notice.count({ where: { schoolId } }),
      prisma.mediaObject
        .aggregate({
          where: { schoolId, deletedAt: null },
          _sum: { sizeBytes: true },
          _count: { id: true },
        })
        .catch(() => ({ _sum: { sizeBytes: 0 }, _count: { id: 0 } })),
    ])

  return {
    students,
    teachers,
    departments,
    subjects,
    designations,
    notices,
    mediaCount: mediaAgg._count?.id || 0,
    storageBytes: mediaAgg._sum?.sizeBytes || 0,
  }
}

/**
 * Export 100% of an institution's Provider Cloud database records, JSON domain stores, and R2 media.
 */
export async function exportFullSchoolCloudBundle(
  prisma: PrismaClient,
  storage: MediaStorage | null | undefined,
  schoolId: string
): Promise<MigrationBundle> {
  const school = await prisma.school.findUnique({ where: { id: schoolId } })
  if (!school) {
    throw new Error('Institution not found')
  }

  const [teachers, students, departments, subjects, designations, notices, noticeCategories, mediaRows, normalizedData] =
    await Promise.all([
      prisma.teacher.findMany({ where: { schoolId } }),
      prisma.student.findMany({ where: { schoolId } }),
      prisma.department.findMany({ where: { schoolId } }),
      prisma.subject.findMany({ where: { schoolId } }),
      prisma.designation.findMany({ where: { schoolId } }),
      prisma.notice.findMany({ where: { schoolId }, orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }] }),
      prisma.noticeCategory.findMany({ where: { schoolId } }),
      prisma.mediaObject.findMany({ where: { schoolId, deletedAt: null } }),
      fetchNormalizedExamAndFeeData(prisma, schoolId),
    ])

  const mediaMap = new Map(
    mediaRows.map((m) => [m.id, { objectKey: m.objectKey, mimeType: m.mimeType }])
  )
  const mediaCache = new Map<string, string>()

  const offlineLogo = await resolveMediaToDataUrl(school.logo, mediaMap, storage, mediaCache)
  const offlineBanner = await resolveMediaToDataUrl(school.banner, mediaMap, storage, mediaCache)

  const offlineTeachers = await Promise.all(
    teachers.map(async (t) => ({
      ...t,
      salary: t.salary !== null ? Number(t.salary) : undefined,
      bonus: t.bonus !== null ? Number(t.bonus) : undefined,
      overtime: t.overtime !== null ? Number(t.overtime) : undefined,
      festivalBonus: t.festivalBonus !== null ? Number(t.festivalBonus) : undefined,
      photo: await resolveMediaToDataUrl(t.photo, mediaMap, storage, mediaCache),
      signature: await resolveMediaToDataUrl(t.signature, mediaMap, storage, mediaCache),
    }))
  )

  const offlineStudents = await Promise.all(
    students.map(async (s) => ({
      ...s,
      photo: await resolveMediaToDataUrl(s.photo, mediaMap, storage, mediaCache),
    }))
  )

  const parsedClassesRaw = safeParseJson<unknown>(school.classesData, [])
  const parsedRoutinesRaw = safeParseJson<unknown>(school.routinesData, [])
  const sessions = safeParseJson<string[]>(school.sessions, ['2025-26'])
  const breaks = safeParseJson<unknown[]>(school.breaks, [])
  const bannerPosition = safeParseJson<Record<string, unknown>>(school.bannerPosition, { x: 0, y: 0 })

  const classesObj =
    parsedClassesRaw && typeof parsedClassesRaw === 'object' && !Array.isArray(parsedClassesRaw)
      ? (parsedClassesRaw as Record<string, unknown>)
      : null
  const routinesObj =
    parsedRoutinesRaw && typeof parsedRoutinesRaw === 'object' && !Array.isArray(parsedRoutinesRaw)
      ? (parsedRoutinesRaw as Record<string, unknown>)
      : null

  const classesList = Array.isArray(parsedClassesRaw)
    ? parsedClassesRaw
    : (classesObj?.classes as unknown[]) || []
  const routinesList = Array.isArray(parsedRoutinesRaw)
    ? parsedRoutinesRaw
    : (routinesObj?.routines as unknown[]) || []

  const attendanceParsed = safeParseJson<Record<string, unknown>>(school.attendanceData, {})
  const devicesParsed = safeParseJson<Record<string, unknown>>(school.devicesData, {})
  const onlineParsed = safeParseJson<unknown>(school.onlineData, [])
  const notificationsParsed = safeParseJson<unknown>(school.notificationsData, [])

  const slug = school.domain || school.id
  const summary: SchoolCloudSummary = {
    students: students.length,
    teachers: teachers.length,
    departments: departments.length,
    subjects: subjects.length,
    designations: designations.length,
    notices: notices.length,
    mediaCount: mediaRows.length,
    storageBytes: mediaRows.reduce((acc, m) => acc + (m.sizeBytes || 0), 0),
  }

  const stores: Record<string, unknown> = {
    'edutech-classes': {
      state: {
        classes: classesList,
        routines: routinesList,
        sessionClasses: classesObj?.sessionClasses || { [sessions[0] || '2025-26']: classesList },
        sessionRoutines: routinesObj?.sessionRoutines || { [sessions[0] || '2025-26']: routinesList },
        currentSession: (classesObj?.currentSession as string) || sessions[0] || '2025-26',
        institution: {
          name: school.name,
          nameBn: school.nameBn || school.name,
          brandName: school.brandName || school.name,
          brandColor: school.brandColor || '#6366f1',
          logo: offlineLogo,
          banner: offlineBanner,
          bannerPosition,
          motto: school.motto || '',
          mottoBn: school.mottoBn || '',
          eiin: school.eiin || '',
          website: school.website || '',
          phone: school.phone || '',
          email: school.email || '',
          address: school.address || '',
          addressBn: school.addressBn || '',
          sessions,
          breaks,
          startTime: school.startTime || '07:30',
          endTime: school.endTime || '14:30',
          storageMode: 'local_computer',
          folderName: school.folderName || '',
          status: school.status,
          expiresAt: school.expiresAt ? school.expiresAt.toISOString() : null,
        },
      },
      version: 0,
    },
    'edutech-teachers': {
      state: {
        teachers: offlineTeachers,
        departments,
        subjects,
        designations,
        attendance: {},
        serverSynced: true,
      },
      version: 3,
    },
    'edutech-admissions': {
      state: {
        students: offlineStudents,
      },
      version: 0,
    },
    'edutech-notices': {
      state: {
        notices,
        categories: noticeCategories.map((c) => c.name),
      },
      version: 4,
    },
    'edutech-fees': {
      state: (() => {
        const parsedFees = safeParseJson<Record<string, any>>(school.feesData, {})
        const mergedPayments = mergeFeePaymentLists(
          Array.isArray(parsedFees.payments) ? (parsedFees.payments as FeePaymentPayload[]) : [],
          normalizedData.payments
        )
        return { ...parsedFees, payments: mergedPayments }
      })(),
      version: 1,
    },
    'edutech-store': { state: safeParseJson(school.storeData, {}), version: 1 },
    'edutech-transport': { state: safeParseJson(school.transportData, {}), version: 1 },
    'edutech-hostel': { state: safeParseJson(school.hostelData, {}), version: 1 },
    'edutech-others-income': { state: safeParseJson(school.othersIncomeData, {}), version: 1 },
    'edutech-expenses': { state: safeParseJson(school.expensesData, {}), version: 1 },
    'edutech-hr': { state: safeParseJson(school.hrData, {}), version: 1 },
    'edutech-exams': {
      state: (() => {
        const parsedExams = safeParseJson<Record<string, any>>(school.examsData, {})
        return {
          ...parsedExams,
          studentMarks: mergeMarkLists(
            Array.isArray(parsedExams.studentMarks) ? (parsedExams.studentMarks as ExamMarkPayload[]) : [],
            normalizedData.marks
          ),
          attendances: mergeExamAttendanceLists(
            Array.isArray(parsedExams.attendances) ? (parsedExams.attendances as ExamAttendancePayload[]) : [],
            normalizedData.attendances
          ),
        }
      })(),
      version: 1,
    },
    'edutech-syllabus': { state: safeParseJson(school.syllabusData, {}), version: 1 },
    'edutech-assignments': { state: safeParseJson(school.assignmentsData, {}), version: 1 },
    'edutech-online': {
      state: Array.isArray(onlineParsed) ? { classes: onlineParsed } : onlineParsed,
      version: 0,
    },
    'edutech-attendance': {
      state: { ...attendanceParsed, ...devicesParsed },
      version: 1,
    },
    'edutech-library': { state: safeParseJson(school.libraryData, {}), version: 1 },
    'edutech-notifications': {
      state: {
        notifications: Array.isArray(notificationsParsed) ? notificationsParsed : [],
      },
      version: 0,
    },
    'edutech-bookmarks': {
      state: safeParseJson(school.bookmarksData, {}),
      version: 1,
    },
  }

  return {
    metadata: {
      app: 'EduTech SMS',
      version: '2.0.0',
      exportedAt: new Date().toISOString(),
      schoolId,
      schoolSlug: slug,
      schoolName: school.name,
      counts: summary,
    },
    stores,
  }
}

function toNullableDecimal(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null
  const num = Number(val)
  return Number.isFinite(num) ? num : null
}

/**
 * Import a staged Local PC migration snapshot into PostgreSQL + R2/MediaStorage and switch to Cloud.
 */
export async function importSnapshotToCloud(
  prisma: PrismaClient,
  storage: MediaStorage | null | undefined,
  schoolId: string,
  bundle: { stores?: Record<string, unknown> }
): Promise<SchoolCloudSummary> {
  const stores = bundle?.stores || {}
  const classesState = unwrapState(stores['edutech-classes'])
  const teachersState = unwrapState(stores['edutech-teachers'])
  const admissionsState = unwrapState(stores['edutech-admissions'])
  const noticesState = unwrapState(stores['edutech-notices'])
  const feesState = unwrapState(stores['edutech-fees'])
  const storeState = unwrapState(stores['edutech-store'])
  const transportState = unwrapState(stores['edutech-transport'])
  const hostelState = unwrapState(stores['edutech-hostel'])
  const othersIncomeState = unwrapState(stores['edutech-others-income'])
  const expensesState = unwrapState(stores['edutech-expenses'])
  const hrState = unwrapState(stores['edutech-hr'])
  const examsState = unwrapState(stores['edutech-exams'])
  const syllabusState = unwrapState(stores['edutech-syllabus'])
  const assignmentsState = unwrapState(stores['edutech-assignments'])
  const onlineState = unwrapState(stores['edutech-online'])
  const attendanceState = unwrapState(stores['edutech-attendance'])
  const libraryState = unwrapState(stores['edutech-library'])
  const notificationsState = unwrapState(stores['edutech-notifications'])
  const bookmarksState = unwrapState(stores['edutech-bookmarks'])

  const instMeta = (classesState.institution as Record<string, unknown>) || {}
  const uploadedLogo = await uploadPhotoDataUrlToStorage(
    storage,
    prisma,
    schoolId,
    'institution_logo',
    instMeta.logo
  )
  const uploadedBanner = await uploadPhotoDataUrlToStorage(
    storage,
    prisma,
    schoolId,
    'institution_banner',
    instMeta.banner
  )

  const departments = Array.isArray(teachersState.departments)
    ? (teachersState.departments as Array<Record<string, unknown>>)
    : []
  const subjects = Array.isArray(teachersState.subjects)
    ? (teachersState.subjects as Array<Record<string, unknown>>)
    : []
  const designations = Array.isArray(teachersState.designations)
    ? (teachersState.designations as Array<Record<string, unknown>>)
    : []
  const teachersRaw = Array.isArray(teachersState.teachers)
    ? (teachersState.teachers as Array<Record<string, unknown>>)
    : []
  const studentsRaw = Array.isArray(admissionsState.students)
    ? (admissionsState.students as Array<Record<string, unknown>>)
    : []
  const noticesRaw = Array.isArray(noticesState.notices)
    ? (noticesState.notices as Array<Record<string, unknown>>)
    : []
  const noticeCatsRaw = Array.isArray(noticesState.categories)
    ? (noticesState.categories as unknown[])
    : []

  // Upload binary data-URL photos to R2 before writing rows inside transaction
  const teachersPrepared: Array<Record<string, unknown>> = await Promise.all(
    teachersRaw.map(async (t): Promise<Record<string, unknown>> => ({
      ...t,
      photo: await uploadPhotoDataUrlToStorage(storage, prisma, schoolId, 'student_photo', t.photo),
      signature: await uploadPhotoDataUrlToStorage(
        storage,
        prisma,
        schoolId,
        'student_photo',
        t.signature
      ),
    }))
  )

  const studentsPrepared: Array<Record<string, unknown>> = await Promise.all(
    studentsRaw.map(async (s): Promise<Record<string, unknown>> => ({
      ...s,
      photo: await uploadPhotoDataUrlToStorage(storage, prisma, schoolId, 'student_photo', s.photo),
    }))
  )

  await prisma.$transaction(async (tx) => {
    const deptIdMap = new Map<string, string>()
    const deptIdByName = new Map<string, string>()
    const subjIdMap = new Map<string, string>()

    for (const d of departments) {
      const name = String(d.name || '').trim()
      if (!name) continue
      const candidateId = typeof d.id === 'string' && d.id ? d.id : randomUUID()
      const existingOwn = await tx.department.findFirst({ where: { id: candidateId, schoolId } })
      const foreign = existingOwn ? null : await tx.department.findUnique({ where: { id: candidateId } })
      const safeId = foreign ? randomUUID() : candidateId
      const persistedDept = await tx.department.upsert({
        where: { name_schoolId: { name, schoolId } },
        create: {
          id: safeId,
          schoolId,
          name,
          nameBn: typeof d.nameBn === 'string' ? d.nameBn : null,
          head: typeof d.head === 'string' ? d.head : null,
        },
        update: {
          nameBn: typeof d.nameBn === 'string' ? d.nameBn : null,
          head: typeof d.head === 'string' ? d.head : null,
        },
      })
      if (typeof d.id === 'string' && d.id) {
        deptIdMap.set(d.id, persistedDept.id)
      }
      deptIdByName.set(name.toLowerCase(), persistedDept.id)
    }

    for (const sub of subjects) {
      const name = String(sub.name || '').trim()
      if (!name) continue
      const candidateId = typeof sub.id === 'string' && sub.id ? sub.id : randomUUID()
      const existingOwn = await tx.subject.findFirst({ where: { id: candidateId, schoolId } })
      const foreign = existingOwn ? null : await tx.subject.findUnique({ where: { id: candidateId } })
      const safeId = foreign ? randomUUID() : candidateId
      const rawDepartmentIds = Array.isArray(sub.departmentIds) && sub.departmentIds.length > 0
        ? sub.departmentIds.map(String).filter(Boolean)
        : sub.departmentId
          ? [String(sub.departmentId)]
          : []
      const departmentIds = Array.from(
        new Set(
          rawDepartmentIds
            .map((id) => deptIdMap.get(id) ?? deptIdByName.get(id.trim().toLowerCase()) ?? id)
            .filter(Boolean)
        )
      )
      const rawPrimary = typeof sub.departmentId === 'string' && sub.departmentId ? sub.departmentId : departmentIds[0] || null
      const departmentId = rawPrimary
        ? (deptIdMap.get(rawPrimary) ?? deptIdByName.get(rawPrimary.trim().toLowerCase()) ?? rawPrimary)
        : (departmentIds[0] ?? null)

      const persistedSub = await tx.subject.upsert({
        where: { name_schoolId: { name, schoolId } },
        create: {
          id: safeId,
          schoolId,
          name,
          nameBn: typeof sub.nameBn === 'string' ? sub.nameBn : null,
          departmentId,
          departmentIds,
        },
        update: {
          nameBn: typeof sub.nameBn === 'string' ? sub.nameBn : null,
          departmentId,
          departmentIds,
        },
      })
      if (typeof sub.id === 'string' && sub.id) {
        subjIdMap.set(sub.id, persistedSub.id)
      }
    }

    for (const des of designations) {
      const name = String(des.name || des || '').trim()
      if (!name) continue
      await tx.designation.upsert({
        where: { name_schoolId: { name, schoolId } },
        create: {
          id: typeof des.id === 'string' && des.id ? des.id : randomUUID(),
          schoolId,
          name,
          nameBn: typeof des.nameBn === 'string' ? des.nameBn : null,
        },
        update: {
          nameBn: typeof des.nameBn === 'string' ? des.nameBn : null,
        },
      })
    }

    for (const t of teachersPrepared) {
      const nameEn = String(t.nameEn || t.name || '').trim()
      if (!nameEn) continue
      const candidateId = typeof t.id === 'string' && t.id ? t.id : randomUUID()
      const existingOwn = await tx.teacher.findFirst({ where: { id: candidateId, schoolId } })
      const foreign = existingOwn ? null : await tx.teacher.findUnique({ where: { id: candidateId } })
      const safeId = foreign ? randomUUID() : candidateId
      const payload = {
        schoolId,
        nameEn,
        nameBn: typeof t.nameBn === 'string' ? t.nameBn : null,
        gender: typeof t.gender === 'string' ? t.gender : null,
        dob: typeof t.dob === 'string' ? t.dob : null,
        bloodGroup: typeof t.bloodGroup === 'string' ? t.bloodGroup : null,
        religion: typeof t.religion === 'string' ? t.religion : null,
        phone: typeof t.phone === 'string' ? t.phone : null,
        email: typeof t.email === 'string' ? t.email : null,
        address: typeof t.address === 'string' ? t.address : null,
        nid: typeof t.nid === 'string' ? t.nid : null,
        emergencyPhone: typeof t.emergencyPhone === 'string' ? t.emergencyPhone : null,
        photo: typeof t.photo === 'string' ? t.photo : null,
        departmentId: typeof t.departmentId === 'string' && t.departmentId
          ? (deptIdMap.get(t.departmentId) ?? deptIdByName.get(t.departmentId.trim().toLowerCase()) ?? t.departmentId)
          : null,
        subjectIds: Array.isArray(t.subjectIds)
          ? t.subjectIds.map((id) => subjIdMap.get(String(id)) ?? String(id))
          : [],
        designation: typeof t.designation === 'string' ? t.designation : null,
        qualification: typeof t.qualification === 'string' ? t.qualification : null,
        experience: typeof t.experience === 'string' ? t.experience : null,
        salary: toNullableDecimal(t.salary),
        salaryStartDate: typeof t.salaryStartDate === 'string' ? t.salaryStartDate : null,
        bonus: toNullableDecimal(t.bonus),
        overtime: toNullableDecimal(t.overtime),
        festivalBonus: toNullableDecimal(t.festivalBonus),
        status: typeof t.status === 'string' && t.status ? t.status : 'active',
        category: typeof t.category === 'string' ? t.category : null,
        joiningDate: typeof t.joiningDate === 'string' ? t.joiningDate : null,
        inTime: typeof t.inTime === 'string' ? t.inTime : null,
        outTime: typeof t.outTime === 'string' ? t.outTime : null,
        signature: typeof t.signature === 'string' ? t.signature : null,
        applySalaryRule: Boolean(t.applySalaryRule),
      }
      if (existingOwn) {
        await tx.teacher.update({ where: { id: safeId }, data: payload })
      } else {
        await tx.teacher.create({ data: { id: safeId, ...payload } })
      }
    }

    for (const s of studentsPrepared) {
      const nameEn = String(s.nameEn || s.name || '').trim()
      if (!nameEn) continue
      const candidateId = typeof s.id === 'string' && s.id ? s.id : randomUUID()
      const existingOwn = await tx.student.findFirst({ where: { id: candidateId, schoolId } })
      const foreign = existingOwn ? null : await tx.student.findUnique({ where: { id: candidateId } })
      const safeId = foreign ? randomUUID() : candidateId
      const payload = {
        schoolId,
        nameEn,
        nameBn: typeof s.nameBn === 'string' ? s.nameBn : null,
        phone: typeof s.phone === 'string' ? s.phone : null,
        email: typeof s.email === 'string' ? s.email : null,
        photo: typeof s.photo === 'string' ? s.photo : null,
        class: typeof s.class === 'string' ? s.class : null,
        section: typeof s.section === 'string' ? s.section : null,
        roll: typeof s.roll === 'string' ? s.roll : null,
        academicYear: typeof s.academicYear === 'string' ? s.academicYear : null,
        dob: typeof s.dob === 'string' ? s.dob : null,
        gender: typeof s.gender === 'string' ? s.gender : null,
        bloodGroup: typeof s.bloodGroup === 'string' ? s.bloodGroup : null,
        religion: typeof s.religion === 'string' ? s.religion : null,
        nationality: typeof s.nationality === 'string' ? s.nationality : null,
        admissionDate: typeof s.admissionDate === 'string' ? s.admissionDate : null,
        presentAddress: typeof s.presentAddress === 'string' ? s.presentAddress : null,
        permanentAddress: typeof s.permanentAddress === 'string' ? s.permanentAddress : null,
        status: typeof s.status === 'string' && s.status ? s.status : 'approved',
        fatherNameEn: typeof s.fatherNameEn === 'string' ? s.fatherNameEn : null,
        fatherNameBn: typeof s.fatherNameBn === 'string' ? s.fatherNameBn : null,
        fatherPhone: typeof s.fatherPhone === 'string' ? s.fatherPhone : null,
        motherNameEn: typeof s.motherNameEn === 'string' ? s.motherNameEn : null,
        motherNameBn: typeof s.motherNameBn === 'string' ? s.motherNameBn : null,
        motherPhone: typeof s.motherPhone === 'string' ? s.motherPhone : null,
        guardianName: typeof s.guardianName === 'string' ? s.guardianName : null,
        guardianRelation: typeof s.guardianRelation === 'string' ? s.guardianRelation : null,
        guardianPhone: typeof s.guardianPhone === 'string' ? s.guardianPhone : null,
        active: s.active !== false,
      }
      if (existingOwn) {
        await tx.student.update({ where: { id: safeId }, data: payload })
      } else {
        await tx.student.create({ data: { id: safeId, ...payload } })
      }
    }

    for (const rawCat of noticeCatsRaw) {
      const catName = String(rawCat || '').trim()
      if (!catName) continue
      await tx.noticeCategory.upsert({
        where: { name_schoolId: { name: catName, schoolId } },
        create: { schoolId, name: catName },
        update: {},
      })
    }

    for (const n of noticesRaw) {
      const title = String(n.title || '').trim()
      const content = String(n.content || title || '').trim()
      if (!title) continue
      const localId = String(n.localId || n.id || randomUUID())
      await tx.notice.upsert({
        where: { schoolId_localId: { schoolId, localId } },
        create: {
          schoolId,
          localId,
          title,
          titleBn: typeof n.titleBn === 'string' ? n.titleBn : null,
          content,
          contentBn: typeof n.contentBn === 'string' ? n.contentBn : null,
          author: typeof n.author === 'string' ? n.author : null,
          authorBn: typeof n.authorBn === 'string' ? n.authorBn : null,
          target: typeof n.target === 'string' ? n.target : 'all',
          priority: typeof n.priority === 'string' ? n.priority : 'medium',
          category: typeof n.category === 'string' ? n.category : 'General',
          pinned: Boolean(n.pinned),
          isActive: n.isActive !== false,
          publishedAt: n.publishedAt ? new Date(String(n.publishedAt)) : new Date(),
          expiresAt: n.expiresAt ? new Date(String(n.expiresAt)) : null,
        },
        update: {
          title,
          titleBn: typeof n.titleBn === 'string' ? n.titleBn : null,
          content,
          contentBn: typeof n.contentBn === 'string' ? n.contentBn : null,
          target: typeof n.target === 'string' ? n.target : 'all',
          priority: typeof n.priority === 'string' ? n.priority : 'medium',
          category: typeof n.category === 'string' ? n.category : 'General',
          pinned: Boolean(n.pinned),
          isActive: n.isActive !== false,
        },
      })
    }

    const classesPayload =
      classesState.sessionClasses || classesState.classes
        ? {
            classes: classesState.classes || [],
            sessionClasses: classesState.sessionClasses || {},
            currentSession: classesState.currentSession || '2025-26',
          }
        : []
    const routinesPayload =
      classesState.sessionRoutines || classesState.routines
        ? {
            routines: classesState.routines || [],
            sessionRoutines: classesState.sessionRoutines || {},
          }
        : []

    const devicesPayload: Record<string, unknown> = {
      devices: attendanceState.devices || [],
      rfidEntries: attendanceState.rfidEntries || [],
      fpEntries: attendanceState.fpEntries || [],
      faceEntries: attendanceState.faceEntries || [],
      mobileDevices: attendanceState.mobileDevices || [],
    }
    const pureAttendancePayload: Record<string, unknown> = {
      ...attendanceState,
    }
    delete pureAttendancePayload.devices
    delete pureAttendancePayload.rfidEntries
    delete pureAttendancePayload.fpEntries
    delete pureAttendancePayload.faceEntries
    delete pureAttendancePayload.mobileDevices

    const existingSchoolBookmarks = await tx.school.findUnique({
      where: { id: schoolId },
      select: { bookmarksData: true },
    })
    const existingBookmarksParsed = safeParseJson<{
      byUser?: Record<string, { bookmarks?: string[]; updatedAt?: number }>
      updatedAt?: number
    }>(existingSchoolBookmarks?.bookmarksData, { byUser: {} })

    const emailToUserId = new Map<string, string>()
    if (typeof (tx as unknown as { user?: { findMany?: unknown } }).user?.findMany === 'function') {
      const schoolUsers = await tx.user.findMany({
        where: { schoolId },
        select: { id: true, email: true },
      })
      for (const u of schoolUsers) {
        if (u.email && u.id) emailToUserId.set(u.email.toLowerCase(), u.id)
      }
    }

    const mergedByUser: Record<string, { bookmarks: string[]; updatedAt: number }> = {
      ...(existingBookmarksParsed.byUser
        ? Object.fromEntries(
            Object.entries(existingBookmarksParsed.byUser)
              .filter(([, v]) => v && Array.isArray(v.bookmarks))
              .map(([k, v]) => [k, { bookmarks: v.bookmarks as string[], updatedAt: Number(v.updatedAt) || 0 }])
          )
        : {}),
    }

    const incomingByUser = (bookmarksState.byUser as Record<string, { bookmarks?: string[]; updatedAt?: number }> | undefined) || {}
    let mergedLatestTs = Number(existingBookmarksParsed.updatedAt) || 0
    for (const [rawKey, entry] of Object.entries(incomingByUser)) {
      if (!rawKey || rawKey === 'default' || rawKey === 'anon' || !entry || !Array.isArray(entry.bookmarks)) continue
      const targetKey = emailToUserId.get(rawKey.toLowerCase()) || rawKey
      const entryTs = Number(entry.updatedAt) || 0
      const existingEntry = mergedByUser[targetKey]
      if (!existingEntry || entryTs >= existingEntry.updatedAt) {
        mergedByUser[targetKey] = { bookmarks: entry.bookmarks, updatedAt: entryTs }
      }
      if (entryTs > mergedLatestTs) mergedLatestTs = entryTs
    }
    const mergedBookmarksPayload =
      Object.keys(mergedByUser).length > 0
        ? { byUser: mergedByUser, updatedAt: mergedLatestTs || Date.now() }
        : (bookmarksState || {})

    const importedPayments = Array.isArray(feesState.payments) ? (feesState.payments as FeePaymentPayload[]) : []
    const importedMarks = Array.isArray(examsState.studentMarks) ? (examsState.studentMarks as ExamMarkPayload[]) : []
    const importedExamAtts = Array.isArray(examsState.attendances) ? (examsState.attendances as ExamAttendancePayload[]) : []

    if (importedPayments.length > 0) {
      await upsertFeePaymentsBatch(tx, schoolId, importedPayments)
    }
    if (importedMarks.length > 0) {
      await upsertExamMarksBatch(tx, schoolId, importedMarks)
    }
    if (importedExamAtts.length > 0) {
      await upsertExamAttendancesBatch(tx, schoolId, importedExamAtts)
    }

    await tx.school.update({
      where: { id: schoolId },
      data: {
        storageMode: 'cloud',
        folderName: '',
        ...(uploadedLogo ? { logo: uploadedLogo } : {}),
        ...(uploadedBanner ? { banner: uploadedBanner } : {}),
        ...(Array.isArray(instMeta.sessions) ? { sessions: JSON.stringify(instMeta.sessions) } : {}),
        ...(Array.isArray(instMeta.breaks) ? { breaks: JSON.stringify(instMeta.breaks) } : {}),
        classesData: JSON.stringify(classesPayload),
        routinesData: JSON.stringify(routinesPayload),
        feesData: JSON.stringify(feesState),
        storeData: JSON.stringify(storeState),
        transportData: JSON.stringify(transportState),
        hostelData: JSON.stringify(hostelState),
        othersIncomeData: JSON.stringify(othersIncomeState),
        expensesData: JSON.stringify(expensesState),
        hrData: JSON.stringify(hrState),
        examsData: JSON.stringify(examsState),
        syllabusData: JSON.stringify(syllabusState),
        assignmentsData: JSON.stringify(assignmentsState),
        onlineData: JSON.stringify(onlineState.classes || []),
        attendanceData: JSON.stringify(pureAttendancePayload),
        devicesData: JSON.stringify(devicesPayload),
        libraryData: JSON.stringify(libraryState),
        notificationsData: JSON.stringify(
          Array.isArray(notificationsState.notifications) ? notificationsState.notifications : []
        ),
        bookmarksData: JSON.stringify(mergedBookmarksPayload),
      },
    })
  })

  return collectSchoolCloudSummary(prisma, schoolId)
}

/**
 * Clean all institution domain data and R2 objects from Provider Cloud once Local PC holds all data.
 * Preserves minimal skeleton (School row identity/plan/SMS, User accounts, Sessions) for auth & billing.
 */
export async function purgeSchoolCloudData(
  prisma: PrismaClient,
  storage: MediaStorage | null | undefined,
  schoolId: string,
  options?: { folderName?: string; completionNotification?: Record<string, unknown>; actorId?: string; actorRole?: string }
): Promise<PurgeResult> {
  const [studentsCount, teachersCount, departmentsCount, subjectsCount, designationsCount, noticesCount, mediaRows] =
    await Promise.all([
      prisma.student.count({ where: { schoolId } }),
      prisma.teacher.count({ where: { schoolId } }),
      prisma.department.count({ where: { schoolId } }),
      prisma.subject.count({ where: { schoolId } }),
      prisma.designation.count({ where: { schoolId } }),
      prisma.notice.count({ where: { schoolId } }),
      prisma.mediaObject.findMany({ where: { schoolId } }),
    ])

  const freedBytes = mediaRows.reduce((sum, m) => sum + (m.sizeBytes || 0), 0)

  if (storage && mediaRows.length > 0) {
    for (const media of mediaRows) {
      await storage.delete(media.objectKey).catch((err) => {
        console.warn(`[schoolMigration] failed to delete R2 key ${media.objectKey}:`, err)
      })
    }
  }

  const finalNotifications = options?.completionNotification
    ? JSON.stringify([options.completionNotification])
    : '[]'

  await prisma.$transaction(async (tx) => {
    await tx.mediaObject.deleteMany({ where: { schoolId } })
    await tx.notice.deleteMany({ where: { schoolId } })
    await tx.noticeCategory.deleteMany({ where: { schoolId } })
    await tx.student.deleteMany({ where: { schoolId } })
    await tx.teacher.deleteMany({ where: { schoolId } })
    await tx.subject.deleteMany({ where: { schoolId } })
    await tx.department.deleteMany({ where: { schoolId } })
    await tx.designation.deleteMany({ where: { schoolId } })
    await (tx as unknown as { examMark?: PrismaClient['examMark'] }).examMark?.deleteMany?.({ where: { schoolId } })
    await (tx as unknown as { examAttendanceRecord?: PrismaClient['examAttendanceRecord'] }).examAttendanceRecord?.deleteMany?.({ where: { schoolId } })
    await (tx as unknown as { feePaymentRecord?: PrismaClient['feePaymentRecord'] }).feePaymentRecord?.deleteMany?.({ where: { schoolId } })
    await (tx as unknown as { schoolCounter?: PrismaClient['schoolCounter'] }).schoolCounter?.deleteMany?.({ where: { schoolId } })

    const currentSchool = await tx.school.findUnique({
      where: { id: schoolId },
      select: { logo: true, banner: true, folderName: true },
    })
    const shouldClearLogo =
      currentSchool?.logo?.includes('/api/media/') ||
      (typeof currentSchool?.logo === 'string' && currentSchool.logo.startsWith('data:'))
    const shouldClearBanner =
      currentSchool?.banner?.includes('/api/media/') ||
      (typeof currentSchool?.banner === 'string' && currentSchool.banner.startsWith('data:'))

    await tx.school.update({
      where: { id: schoolId },
      data: {
        storageMode: 'local_computer',
        ...(options?.folderName !== undefined ? { folderName: options.folderName } : {}),
        ...(shouldClearLogo ? { logo: null } : {}),
        ...(shouldClearBanner ? { banner: null } : {}),
        classesData: '[]',
        routinesData: '[]',
        feesData: '{}',
        storeData: '{}',
        transportData: '{}',
        hostelData: '{}',
        othersIncomeData: '{}',
        expensesData: '{}',
        hrData: '{}',
        examsData: '{}',
        syllabusData: '{}',
        assignmentsData: '{}',
        onlineData: '[]',
        attendanceData: '{}',
        devicesData: '{}',
        libraryData: '{}',
        notificationsData: finalNotifications,
      },
    })
  })

  audit({
    action: 'school.storage_cloud_purged',
    actorId: options?.actorId,
    actorRole: options?.actorRole,
    schoolId,
    outcome: 'success',
    detail: {
      deletedStudents: studentsCount,
      deletedTeachers: teachersCount,
      deletedMediaCount: mediaRows.length,
      freedBytes,
    },
  })

  return {
    deletedStudents: studentsCount,
    deletedTeachers: teachersCount,
    deletedDepartments: departmentsCount,
    deletedSubjects: subjectsCount,
    deletedDesignations: designationsCount,
    deletedNotices: noticesCount,
    deletedMediaCount: mediaRows.length,
    freedBytes,
  }
}
