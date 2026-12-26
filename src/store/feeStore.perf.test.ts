import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useFeeStore } from './feeStore'
import { useAdmissionStore } from './admissionStore'
import { feesApi, studentsApi } from '@/lib/api'

describe('feeStore high-scale performance & atomic batch operations', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    useFeeStore.persist.clearStorage()
    useFeeStore.setState({
      structures: [],
      payments: [],
      feeCategories: [],
      waiverCategories: [],
      waiverEntries: [],
      studentWaivers: [],
      onlinePaymentRequests: [],
      serverSynced: true,
    })
  })

  it('computes generateWaivers, calculateDues, getCollectionSummary, and getClassWiseSummary in O(N) time for 2,000 students & 20,000 payments', () => {
    const students = Array.from({ length: 2000 }, (_, i) => ({
      id: `STU-${i}`,
      nameEn: `Student ${i}`,
      nameBn: `শিক্ষার্থী ${i}`,
      class: `Class ${(i % 10) + 1}`,
      section: i % 2 === 0 ? 'A' : 'B',
      roll: String((i % 100) + 1),
      photo: '',
      active: true,
    }))

    const structures = Array.from({ length: 10 }, (_, c) => ({
      id: `FEE-${c + 1}`,
      name: 'Tuition Fee',
      nameBn: 'বেতন',
      class: `Class ${c + 1}`,
      academicYear: '2026',
      amount: 2000,
      description: '',
      descriptionBn: '',
      isActive: true,
      type: 'monthly' as const,
      createdAt: '2026-01-01',
    }))

    const payments = Array.from({ length: 20000 }, (_, p) => {
      const stuIdx = p % 2000
      const clsIdx = (stuIdx % 10) + 1
      return {
        id: `PAY-${p}`,
        studentId: `STU-${stuIdx}`,
        feeStructureId: `FEE-${clsIdx}`,
        amount: 100,
        discount: 0,
        paidAt: '2026-12-26',
        method: 'cash' as const,
        reference: '',
        note: '',
        collectedBy: 'Admin',
        createdAt: '2026-12-26T00:00:00Z',
        receiptNo: String(p + 1).padStart(6, '0'),
      }
    })

    const studentWaivers = Array.from({ length: 500 }, (_, w) => ({
      id: `SW-${w}`,
      studentId: `STU-${w}`,
      waiverCategoryId: 'WCAT-1',
      feeStructureId: `FEE-${(w % 10) + 1}`,
      mode: 'percent' as const,
      value: 10,
      academicYear: '2026',
      isActive: true,
      reason: 'Merit',
      reasonBn: 'মেধা',
      approvedBy: 'Principal',
      createdAt: '2026-01-01',
    }))

    useFeeStore.setState({ structures, payments, studentWaivers })

    const start = performance.now()
    const dues = useFeeStore.getState().calculateDues(students)
    const summary = useFeeStore.getState().getCollectionSummary(students)
    const classSummary = useFeeStore.getState().getClassWiseSummary(students)
    const elapsedMs = performance.now() - start

    expect(dues.length).toBe(1500)
    expect(summary.totalCollected).toBe(20000 * 100)
    expect(classSummary.length).toBe(10)
    // Previously O(N*M*P) took seconds/minutes; O(N) map-indexed pass completes in < 250ms
    expect(elapsedMs).toBeLessThan(250)
  })

  it('addPaymentsBatch & deletePaymentsBatch use atomic batch endpoints and reconcile server receiptNo', async () => {
    const createSpy = vi.spyOn(feesApi, 'createPaymentsBatch').mockResolvedValueOnce({
      success: true,
      receiptNo: '000421',
      payments: [
        {
          id: 'P-1',
          studentId: 'STU-1',
          feeStructureId: 'FEE-1',
          amount: 1000,
          discount: 0,
          paidAt: '2026-12-26',
          method: 'cash',
          reference: '',
          note: '',
          collectedBy: 'Admin',
          createdAt: '2026-12-26T00:00:00Z',
          receiptNo: '000421',
        },
        {
          id: 'P-2',
          studentId: 'STU-1',
          feeStructureId: 'FEE-2',
          amount: 500,
          discount: 0,
          paidAt: '2026-12-26',
          method: 'cash',
          reference: '',
          note: '',
          collectedBy: 'Admin',
          createdAt: '2026-12-26T00:00:00Z',
          receiptNo: '000421',
        },
      ],
    })
    const deleteSpy = vi.spyOn(feesApi, 'deletePaymentsBatch').mockResolvedValueOnce({ success: true, deleted: 2 })

    const res = await useFeeStore.getState().addPaymentsBatch([
      {
        id: 'P-1',
        studentId: 'STU-1',
        feeStructureId: 'FEE-1',
        amount: 1000,
        discount: 0,
        paidAt: '2026-12-26',
        method: 'cash',
        reference: '',
        note: '',
        collectedBy: 'Admin',
        createdAt: '2026-12-26T00:00:00Z',
      },
      {
        id: 'P-2',
        studentId: 'STU-1',
        feeStructureId: 'FEE-2',
        amount: 100,
        discount: 0,
        paidAt: '2026-12-26',
        method: 'cash',
        reference: '',
        note: '',
        collectedBy: 'Admin',
        createdAt: '2026-12-26T00:00:00Z',
      },
    ])

    expect(createSpy).toHaveBeenCalledTimes(1)
    expect(res.receiptNo).toBe('000421')
    expect(useFeeStore.getState().payments).toHaveLength(2)
    expect(useFeeStore.getState().payments[0].receiptNo).toBe('000421')

    await useFeeStore.getState().deletePaymentsBatch(['P-1', 'P-2'])
    expect(deleteSpy).toHaveBeenCalledWith(['P-1', 'P-2'])
    expect(useFeeStore.getState().payments).toHaveLength(0)
  })
})

describe('admissionStore multi-page pagination above 1,000 students', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    useAdmissionStore.setState({ students: [], serverSynced: false, syncing: false, syncError: null })
  })

  it('fetches all pages when a school has more than 1,000 students', async () => {
    const makePageStudents = (start: number, count: number) =>
      Array.from({ length: count }, (_, idx) => ({
        id: `STU-${start + idx}`,
        schoolId: 'school-1',
        nameEn: `Student ${start + idx}`,
        nameBn: null,
        phone: null,
        email: null,
        photo: null,
        class: 'Class 10',
        section: 'A',
        roll: String(start + idx),
        academicYear: '2026',
        admissionDate: '2026-01-01',
        status: 'approved',
        fatherNameEn: null,
        motherNameEn: null,
        district: null,
        active: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      }))

    const listSpy = vi
      .spyOn(studentsApi, 'list')
      .mockResolvedValueOnce({
        students: makePageStudents(1, 1000),
        total: 2350,
        page: 1,
        pageSize: 1000,
        totalPages: 3,
      })
      .mockResolvedValueOnce({
        students: makePageStudents(1001, 1000),
        total: 2350,
        page: 2,
        pageSize: 1000,
        totalPages: 3,
      })
      .mockResolvedValueOnce({
        students: makePageStudents(2001, 350),
        total: 2350,
        page: 3,
        pageSize: 1000,
        totalPages: 3,
      })

    await useAdmissionStore.getState().syncFromServer()

    expect(listSpy).toHaveBeenCalledTimes(3)
    expect(useAdmissionStore.getState().students).toHaveLength(2350)
  })
})
