import { describe, it, expect, beforeEach, vi } from 'vitest'
import { resetExplicitDeleteForTests, isRecentExplicitDelete } from '@/lib/vault/bridge'
import {
  useClassStore,
  flushClassServerSync,
  extractClassNumber,
  getClassOptions,
  buildSectionsMap,
  getAllSections,
  mapSchoolToInstitutionSettings,
  type ClassInfo,
} from './classStore'
import { classesApi } from '@/lib/api'

vi.mock('@/lib/api', () => ({
  classesApi: {
    get: vi.fn(),
    update: vi.fn(),
    updateRoutines: vi.fn(),
  },
  authApi: {
    getPublicSchool: vi.fn(),
    updateSchool: vi.fn(),
  },
}))

describe('classStore pure functions', () => {
  it('extractClassNumber extracts number from "Class 1"', () => {
    expect(extractClassNumber('Class 1')).toBe('1')
  })

  it('extractClassNumber returns original if no digits', () => {
    expect(extractClassNumber('No Number')).toBe('No Number')
  })

  it('extractClassNumber handles "Class 10"', () => {
    expect(extractClassNumber('Class 10')).toBe('10')
  })

  it('getClassOptions returns class numbers', () => {
    const classes = [
      { id: '1', name: 'Class 1', sections: [] },
      { id: '2', name: 'Class 2', sections: [] },
    ] as ClassInfo[]
    expect(getClassOptions(classes)).toEqual(['1', '2'])
  })

  it('buildSectionsMap maps class numbers to section names', () => {
    const classes = [
      { id: '1', name: 'Class 1', sections: [{ id: 's1', name: 'A', seatQuantity: 40, classTeacherId: '', subjectIds: [] }] },
      { id: '2', name: 'Class 2', sections: [{ id: 's2', name: 'A', seatQuantity: 40, classTeacherId: '', subjectIds: [] }, { id: 's3', name: 'B', seatQuantity: 40, classTeacherId: '', subjectIds: [] }] },
    ] as ClassInfo[]
    const map = buildSectionsMap(classes)
    expect(map['1']).toEqual(['A'])
    expect(map['2']).toEqual(['A', 'B'])
  })

  it('getAllSections returns deduplicated sorted sections', () => {
    const classes = [
      { id: '1', name: 'Class 1', sections: [{ id: 's1', name: 'B', seatQuantity: 40, classTeacherId: '', subjectIds: [] }, { id: 's2', name: 'A', seatQuantity: 40, classTeacherId: '', subjectIds: [] }] },
      { id: '2', name: 'Class 2', sections: [{ id: 's3', name: 'A', seatQuantity: 40, classTeacherId: '', subjectIds: [] }] },
    ] as ClassInfo[]
    expect(getAllSections(classes)).toEqual(['A', 'B'])
  })
})

describe('classStore actions', () => {
  beforeEach(() => {
    resetExplicitDeleteForTests()
    localStorage.clear()
    useClassStore.setState({
      classes: [],
      routines: [],
      sessionClasses: {},
      sessionRoutines: {},
      institution: {
        ...useClassStore.getState().institution,
        currentSession: '2025-26',
        sessions: ['2024-25', '2025-26'],
      },
    })
  })

  it('addClass adds a class', () => {
    const cls = { id: 'CLS-1', name: 'Class 1', sections: [] } as any
    useClassStore.getState().addClass(cls)
    expect(useClassStore.getState().classes).toHaveLength(1)
  })

  it('updateClass merges data', () => {
    useClassStore.getState().addClass({ id: 'CLS-1', name: 'Class 1', updatedAt: '' } as any)
    useClassStore.getState().updateClass('CLS-1', { name: 'Updated' })
    expect(useClassStore.getState().classes[0].name).toBe('Updated')
    expect(useClassStore.getState().classes[0].updatedAt).toBeTruthy()
  })

  it('deleteClass removes class', () => {
    useClassStore.getState().addClass({ id: 'CLS-1' } as any)
    useClassStore.getState().deleteClass('CLS-1')
    expect(useClassStore.getState().classes).toHaveLength(0)
  })

  it('addSection adds section to class', () => {
    useClassStore.getState().addClass({ id: 'CLS-1', sections: [] } as any)
    useClassStore.getState().addSection('CLS-1', { id: 'SEC-1', name: 'A', seatQuantity: 40, classTeacherId: '', subjectIds: [] })
    expect(useClassStore.getState().classes[0].sections).toHaveLength(1)
  })

  it('deleteSection removes section from class', () => {
    useClassStore.getState().addClass({ id: 'CLS-1', sections: [{ id: 'SEC-1', name: 'A', seatQuantity: 40, classTeacherId: '', subjectIds: [] }] } as any)
    useClassStore.getState().deleteSection('CLS-1', 'SEC-1')
    expect(useClassStore.getState().classes[0].sections).toHaveLength(0)
  })

  it('updateRoutine upserts routine', () => {
    useClassStore.getState().updateRoutine('CLS-1', { sectionId: 'SEC-1', periodDuration: 40, weekendDays: [5], periods: [] })
    expect(useClassStore.getState().routines).toHaveLength(1)
    // Upsert: same classId + sectionId should update, not create
    useClassStore.getState().updateRoutine('CLS-1', { sectionId: 'SEC-1', periodDuration: 50 })
    expect(useClassStore.getState().routines).toHaveLength(1)
    expect(useClassStore.getState().routines[0].periodDuration).toBe(50)
  })

  it('setRoutineSlot creates and extends arrays', () => {
    useClassStore.getState().setRoutineSlot('CLS-1', 0, 0, { subjectId: 'SUB-1', teacherId: 'TCH-1', sectionId: 'SEC-1' })
    const routine = useClassStore.getState().routines[0]
    expect(routine.periods[0][0].subjectId).toBe('SUB-1')
  })

  it('clearRoutineSlot resets slot', () => {
    useClassStore.getState().setRoutineSlot('CLS-1', 0, 0, { subjectId: 'SUB-1', teacherId: 'TCH-1', sectionId: 'SEC-1' })
    useClassStore.getState().clearRoutineSlot('CLS-1', 0, 0, 'SEC-1')
    const routine = useClassStore.getState().routines.find(r => r.classId === 'CLS-1' && r.sectionId === 'SEC-1')
    expect(routine!.periods[0][0].subjectId).toBe('')
  })

  it('addSession adds session if not duplicate', () => {
    useClassStore.getState().addSession('2024-25')
    expect(useClassStore.getState().institution.sessions).toContain('2024-25')
    // Duplicate should not add
    useClassStore.getState().addSession('2024-25')
    const count = useClassStore.getState().institution.sessions.filter(s => s === '2024-25').length
    expect(count).toBe(1)
  })

  it('removeSession removes session and data', () => {
    useClassStore.getState().addSession('2024-25')
    useClassStore.getState().removeSession('2024-25')
    expect(useClassStore.getState().institution.sessions).not.toContain('2024-25')
  })

  it('removeSession triggers isRecentExplicitDelete and prevents syncFromServer from resurrecting deleted session', async () => {
    useClassStore.getState().addSession('2026-27')
    expect(useClassStore.getState().institution.sessions).toContain('2026-27')

    useClassStore.getState().removeSession('2026-27')
    expect(isRecentExplicitDelete()).toBe(true)
    expect(useClassStore.getState().institution.sessions).not.toContain('2026-27')

    // Simulate server returning old sessions before server processed delete
    vi.mocked(classesApi.get).mockResolvedValueOnce({
      sessions: ['2025-26', '2026-27'],
      sessionClasses: { '2025-26': [], '2026-27': [{ id: 'CLS-X', name: 'Ghost', sections: [] }] },
      sessionRoutines: { '2025-26': [], '2026-27': [{ classId: 'CLS-X', sectionId: 'A', periods: [] }] },
      classes: [],
      routines: [],
      breaks: [],
    })

    await useClassStore.getState().syncFromServer('test-slug')
    expect(useClassStore.getState().institution.sessions).not.toContain('2026-27')
    expect(useClassStore.getState().sessionClasses['2026-27']).toBeUndefined()
    expect(useClassStore.getState().sessionRoutines['2026-27']).toBeUndefined()
  })

  it('mapSchoolToInstitutionSettings does not resurrect deleted session or hardcode 2025-26', () => {
    const dbSchool = {
      id: 'sch-1',
      name: 'Test School',
      sessions: JSON.stringify(['2025-26', '2026-27']),
    }
    const currentSettings = {
      ...useClassStore.getState().institution,
      sessions: ['2026-27'],
      currentSession: '2026-27',
    }

    // When an explicit delete was recently done
    useClassStore.getState().removeSession('2025-26')
    expect(isRecentExplicitDelete()).toBe(true)

    const mapped = mapSchoolToInstitutionSettings(dbSchool, currentSettings)
    expect(mapped.sessions).not.toContain('2025-26')
    expect(mapped.sessions).toEqual(['2026-27'])
    expect(mapped.currentSession).toBe('2026-27')
  })

  it('switchSession swaps classes and routines and preserves independence', () => {
    useClassStore.getState().addSession('2026-27')
    useClassStore.getState().addClass({ id: 'CLS-2025', name: 'Class 2025', sections: [] } as any)
    
    // Switch to new session
    useClassStore.getState().switchSession('2026-27')
    expect(useClassStore.getState().institution.currentSession).toBe('2026-27')
    expect(useClassStore.getState().classes.find(c => c.id === 'CLS-2025')).toBeUndefined()
    expect(useClassStore.getState().classes).toHaveLength(0)

    // Add a class to the new session
    useClassStore.getState().addClass({ id: 'CLS-2026', name: 'Class 2026', sections: [] } as any)
    expect(useClassStore.getState().classes).toHaveLength(1)
    expect(useClassStore.getState().classes[0].id).toBe('CLS-2026')

    // Switch back to 2025-26
    useClassStore.getState().switchSession('2025-26')
    expect(useClassStore.getState().institution.currentSession).toBe('2025-26')
    expect(useClassStore.getState().classes.find(c => c.id === 'CLS-2025')).toBeDefined()
    expect(useClassStore.getState().classes.find(c => c.id === 'CLS-2026')).toBeUndefined()

    // Switch back to 2026-27
    useClassStore.getState().switchSession('2026-27')
    expect(useClassStore.getState().institution.currentSession).toBe('2026-27')
    expect(useClassStore.getState().classes.find(c => c.id === 'CLS-2026')).toBeDefined()
    expect(useClassStore.getState().classes.find(c => c.id === 'CLS-2025')).toBeUndefined()
  })

  it('updateInstitution with different currentSession performs session switch', () => {
    useClassStore.getState().addSession('2026-27')
    useClassStore.getState().addClass({ id: 'CLS-2025-A', name: 'Class A', sections: [] } as any)

    useClassStore.getState().updateInstitution({ currentSession: '2026-27' })
    expect(useClassStore.getState().institution.currentSession).toBe('2026-27')
    expect(useClassStore.getState().classes).toHaveLength(0)

    useClassStore.getState().updateInstitution({ currentSession: '2025-26' })
    expect(useClassStore.getState().institution.currentSession).toBe('2025-26')
    expect(useClassStore.getState().classes.find(c => c.id === 'CLS-2025-A')).toBeDefined()
  })

  it('updateInstitution merges data', () => {
    useClassStore.getState().updateInstitution({ name: 'New School' })
    expect(useClassStore.getState().institution.name).toBe('New School')
  })

  it('mapSchoolToInstitutionSettings maps database school and R2 image correctly', () => {
    const dbSchool = {
      name: 'Udvash Academic & Admission Care',
      nameBn: 'উদ্ভাস একাডেমি',
      brandName: 'Udvash',
      brandColor: '#a855f7',
      logo: '/api/media/public/med-1234',
      banner: '/api/media/public/med-5678',
      domain: 'udvash',
    }
    const mapped = mapSchoolToInstitutionSettings(dbSchool)
    expect(mapped.name).toBe('Udvash Academic & Admission Care')
    expect(mapped.nameBn).toBe('উদ্ভাস একাডেমি')
    expect(mapped.brandName).toBe('Udvash')
    expect(mapped.logo).toBe('/api/media/public/med-1234')
    expect(mapped.banner).toBe('/api/media/public/med-5678')
    expect(mapped.lightColors?.brand).toBe('#a855f7')
    expect(mapped.darkColors?.brand).toBeDefined()
  })

  it('syncFromServer updates store when server returns classes and routines', async () => {
    const mockClasses = [{ id: 'CLS-99', name: 'Class 99', sections: [], subjectIds: [] }]
    const mockRoutines = [{ classId: 'CLS-99', sectionId: 'SEC-1', periodDuration: 45, weekendDays: [5], periods: [] }]
    vi.mocked(classesApi.get).mockResolvedValueOnce({
      classes: mockClasses as any,
      routines: mockRoutines as any,
      sessions: ['2025-26'],
      breaks: [],
    })

    await useClassStore.getState().syncFromServer('test-slug')
    expect(useClassStore.getState().classes).toEqual(mockClasses)
    expect(useClassStore.getState().routines).toEqual(mockRoutines)
    expect(useClassStore.getState().serverSynced).toBe(true)
  })

  it('syncToServer calls classesApi.update with current classes and routines', async () => {
    vi.mocked(classesApi.update).mockResolvedValueOnce({ success: true })
    useClassStore.getState().addClass({ id: 'CLS-SYNC', name: 'Sync Class', sections: [] } as any)

    await useClassStore.getState().syncToServer()
    expect(classesApi.update).toHaveBeenCalledWith(
      expect.objectContaining({
        classes: expect.arrayContaining([expect.objectContaining({ id: 'CLS-SYNC' })]),
      })
    )
  })

  it('in local_computer mode, syncFromServer hydrates from localStorage and syncs with Provider Cloud DB (dual persistence)', async () => {
    sessionStorage.setItem('edutech_storage_mode', 'local_computer')
    sessionStorage.setItem('edutech_inst_slug', 'test-slug')
    useClassStore.setState({
      classes: [],
      institution: {
        ...useClassStore.getState().institution,
        storageMode: 'local_computer',
      },
    })
    localStorage.setItem(
      'edutech-classes_test-slug',
      JSON.stringify({
        state: {
          classes: [{ id: 'LOC-1', name: 'Local Class 1', sections: [] }],
          routines: [],
          sessionClasses: { '2025-26': [{ id: 'LOC-1', name: 'Local Class 1', sections: [] }] },
          sessionRoutines: { '2025-26': [] },
          institution: { currentSession: '2025-26', storageMode: 'local_computer' },
        },
      })
    )
    vi.mocked(classesApi.get).mockClear()
    vi.mocked(classesApi.update).mockClear()
    vi.mocked(classesApi.get).mockResolvedValueOnce({ classes: [], routines: [], sessions: ['2025-26'] })
    vi.mocked(classesApi.update).mockResolvedValueOnce({ success: true })

    await useClassStore.getState().syncFromServer('test-slug')
    expect(classesApi.get).toHaveBeenCalledWith('test-slug', '2025-26')
    expect(classesApi.update).toHaveBeenCalledWith(
      expect.objectContaining({
        classes: expect.arrayContaining([expect.objectContaining({ id: 'LOC-1' })]),
      })
    )
    expect(useClassStore.getState().classes).toHaveLength(1)
    expect(useClassStore.getState().classes[0].id).toBe('LOC-1')
  })

  it('in local_computer mode, syncFromServer preserves localStorage data when offline / API unreachable', async () => {
    sessionStorage.setItem('edutech_storage_mode', 'local_computer')
    sessionStorage.setItem('edutech_inst_slug', 'offline-slug')
    localStorage.setItem(
      'edutech-classes_offline-slug',
      JSON.stringify({
        state: {
          classes: [{ id: 'OFF-1', name: 'Offline Class', sections: [] }],
          routines: [],
          sessionClasses: { '2025-26': [{ id: 'OFF-1', name: 'Offline Class', sections: [] }] },
          sessionRoutines: { '2025-26': [] },
          institution: { currentSession: '2025-26', storageMode: 'local_computer' },
        },
      })
    )
    vi.mocked(classesApi.get).mockRejectedValueOnce(new Error('Network offline'))

    await useClassStore.getState().syncFromServer('offline-slug')
    expect(useClassStore.getState().classes).toHaveLength(1)
    expect(useClassStore.getState().classes[0].id).toBe('OFF-1')
    expect(useClassStore.getState().serverSynced).toBe(true)
  })

  it('in local_computer mode, creating new session and switching isolates session classes and routines in localStorage', () => {
    sessionStorage.setItem('edutech_storage_mode', 'local_computer')
    useClassStore.setState({
      institution: {
        ...useClassStore.getState().institution,
        storageMode: 'local_computer',
        currentSession: '2025-26',
        sessions: ['2025-26'],
      },
    })

    // Add class to 2025-26
    useClassStore.getState().addClass({
      id: 'CLS-2025',
      name: 'Class 2025',
      sections: [],
      subjectIds: [],
      startTime: '08:00',
      endTime: '13:00',
    })
    expect(useClassStore.getState().classes).toHaveLength(1)
    expect(useClassStore.getState().sessionClasses['2025-26']).toHaveLength(1)

    // User creates new session '2026-27'
    useClassStore.getState().addSession('2026-27')
    expect(useClassStore.getState().sessionClasses['2026-27']).toEqual([])

    // User switches to '2026-27'
    useClassStore.getState().switchSession('2026-27')
    expect(useClassStore.getState().institution.currentSession).toBe('2026-27')
    expect(useClassStore.getState().classes).toEqual([]) // Must be empty!

    // Add a class specific to 2026-27
    useClassStore.getState().addClass({
      id: 'CLS-2026',
      name: 'Class 2026',
      sections: [],
      subjectIds: [],
      startTime: '08:00',
      endTime: '13:00',
    })
    expect(useClassStore.getState().classes).toHaveLength(1)
    expect(useClassStore.getState().classes[0].id).toBe('CLS-2026')
    expect(useClassStore.getState().sessionClasses['2026-27']).toHaveLength(1)
    expect(useClassStore.getState().sessionClasses['2025-26']).toHaveLength(1)
    expect(useClassStore.getState().sessionClasses['2025-26'][0].id).toBe('CLS-2025')

    // Switch back to 2025-26
    useClassStore.getState().switchSession('2025-26')
    expect(useClassStore.getState().institution.currentSession).toBe('2025-26')
    expect(useClassStore.getState().classes).toHaveLength(1)
    expect(useClassStore.getState().classes[0].id).toBe('CLS-2025')
  })

  it('in cloud mode, adding and switching session syncs to server and syncFromServer merges sessions', async () => {
    vi.useFakeTimers()
    try {
      sessionStorage.removeItem('edutech_storage_mode')
      useClassStore.setState({
        institution: {
          ...useClassStore.getState().institution,
          storageMode: 'cloud',
          currentSession: '2025-26',
          sessions: ['2025-26'],
        },
        serverSynced: true,
      })
      vi.mocked(classesApi.update).mockResolvedValue({
        success: true,
        sessions: ['2025-26', '2026-27'],
        currentSession: '2026-27',
      })

      useClassStore.getState().addSession('2026-27')
      useClassStore.getState().switchSession('2026-27')

      expect(useClassStore.getState().institution.sessions).toContain('2026-27')
      expect(useClassStore.getState().institution.currentSession).toBe('2026-27')

      // Advance timers for queueServerSync debounce
      await vi.advanceTimersByTimeAsync(500)
      expect(classesApi.update).toHaveBeenCalledWith(
        expect.objectContaining({
          currentSession: '2026-27',
          sessions: ['2025-26', '2026-27'],
        })
      )

      // syncFromServer should merge sessions without wiping 2026-27
      vi.mocked(classesApi.get).mockResolvedValue({
        classes: [],
        routines: [],
        sessionClasses: { '2025-26': [] },
        sessionRoutines: { '2025-26': [] },
        sessions: ['2024-25', '2025-26'],
        currentSession: '2025-26',
      })

      await useClassStore.getState().syncFromServer('test-slug')
      expect(useClassStore.getState().institution.sessions).toEqual(
        expect.arrayContaining(['2024-25', '2025-26', '2026-27'])
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('syncToServer includes both class-level and section-level subjectIds in server payload', async () => {
    vi.mocked(classesApi.update).mockResolvedValueOnce({ success: true })
    useClassStore.getState().addClass({
      id: 'CLS-SUBJ-1',
      name: 'Class with subjects',
      sections: [
        {
          id: 'SEC-CLS-SUBJ-1-A',
          name: 'A',
          seatQuantity: 40,
          classTeacherId: 'TEA-1',
          subjectIds: ['SUB-01', 'SUB-02'],
        },
      ],
      subjectIds: ['SUB-01', 'SUB-02', 'SUB-03'],
    } as any)

    await useClassStore.getState().syncToServer()

    expect(classesApi.update).toHaveBeenCalledWith(
      expect.objectContaining({
        classes: expect.arrayContaining([
          expect.objectContaining({
            id: 'CLS-SUBJ-1',
            subjectIds: ['SUB-01', 'SUB-02', 'SUB-03'],
            sections: expect.arrayContaining([
              expect.objectContaining({
                id: 'SEC-CLS-SUBJ-1-A',
                subjectIds: ['SUB-01', 'SUB-02'],
              }),
            ]),
          }),
        ]),
      })
    )
  })

  it('syncFromServer normalizes missing or legacy subjects into subjectIds array', async () => {
    vi.mocked(classesApi.get).mockResolvedValueOnce({
      classes: [
        {
          id: 'CLS-LEGACY',
          name: 'Legacy Class',
          subjects: ['SUB-L1', 'SUB-L2'],
          sections: [
            {
              id: 'SEC-CLS-LEGACY-A',
              name: 'A',
              subjects: ['SUB-L1'],
            },
          ],
        },
      ] as any,
      routines: [],
      sessions: ['2025-26'],
    })

    await useClassStore.getState().syncFromServer('test-slug')

    const cls = useClassStore.getState().classes.find((c) => c.id === 'CLS-LEGACY')
    expect(cls).toBeDefined()
    expect(cls?.subjectIds).toEqual(['SUB-L1', 'SUB-L2'])
    expect(cls?.sections[0].subjectIds).toEqual(['SUB-L1'])
  })

  it('cloud mode saves routine slots and periodDurations to server and merges without wiping during syncFromServer', async () => {
    vi.mocked(classesApi.update).mockResolvedValue({ success: true })
    sessionStorage.setItem('edutech_inst_slug', 'cloud-school')
    sessionStorage.setItem('edutech_storage_mode_cloud-school', 'cloud')
    sessionStorage.setItem('edutech_storage_mode', 'cloud')

    useClassStore.getState().setRoutineSlot('CLS-1', 0, 0, {
      subjectId: 'SUB-MATH',
      teacherId: 'TCH-1',
      teacherName: 'Hasan',
      sectionId: 'SEC-A',
    })
    useClassStore.getState().updateRoutine('CLS-1', {
      sectionId: 'SEC-A',
      periodDuration: 45,
      periodDurations: [45, 40, 40],
    })
    flushClassServerSync()

    expect(classesApi.update).toHaveBeenCalledWith(
      expect.objectContaining({
        routines: expect.arrayContaining([
          expect.objectContaining({
            classId: 'CLS-1',
            sectionId: 'SEC-A',
            periodDuration: 45,
            periodDurations: [45, 40, 40],
          }),
        ]),
        sessionRoutines: expect.objectContaining({
          '2025-26': expect.arrayContaining([
            expect.objectContaining({ classId: 'CLS-1', sectionId: 'SEC-A' }),
          ]),
        }),
      })
    )

    // Subsequent server hydration returning empty sessionRoutines must not erase unsynced local routines
    vi.mocked(classesApi.get).mockResolvedValueOnce({
      classes: [{ id: 'CLS-1', name: 'Class 1', sections: [{ id: 'SEC-A', name: 'A' }] }] as any,
      routines: [],
      sessionClasses: { '2025-26': [{ id: 'CLS-1', name: 'Class 1', sections: [{ id: 'SEC-A', name: 'A' }] }] } as any,
      sessionRoutines: { '2025-26': [] },
      sessions: ['2025-26'],
    })

    await useClassStore.getState().syncFromServer('cloud-school')
    expect(useClassStore.getState().routines).toHaveLength(1)
    expect(useClassStore.getState().routines[0].periods[0][0]).toEqual(
      expect.objectContaining({ subjectId: 'SUB-MATH', teacherId: 'TCH-1' })
    )
    expect(useClassStore.getState().routines[0].periodDurations).toEqual([45, 40, 40])
  })

  it('local_computer mode persists routines locally AND syncs to Provider Cloud DB and hydrates from sessionRoutines', async () => {
    sessionStorage.setItem('edutech_inst_slug', 'local-pc-school')
    sessionStorage.setItem('edutech_storage_mode_local-pc-school', 'local_computer')
    sessionStorage.setItem('edutech_storage_mode', 'local_computer')
    vi.clearAllMocks()
    vi.mocked(classesApi.update).mockResolvedValue({ success: true })

    useClassStore.getState().setRoutineSlot('CLS-2', 1, 2, {
      subjectId: 'SUB-ENG',
      teacherId: 'TCH-2',
      teacherName: 'Nadia',
      sectionId: 'SEC-B',
    })
    useClassStore.getState().updateRoutine('CLS-2', {
      sectionId: 'SEC-B',
      periodDuration: 50,
      periodDurations: [50, 50],
    })
    flushClassServerSync()
    expect(classesApi.update).toHaveBeenCalledWith(
      expect.objectContaining({
        routines: expect.arrayContaining([expect.objectContaining({ classId: 'CLS-2', sectionId: 'SEC-B' })]),
      })
    )

    const savedRaw = localStorage.getItem('edutech-classes_local-pc-school')
    expect(savedRaw).toBeTruthy()
    const saved = JSON.parse(savedRaw!)
    expect(saved.state.routines).toHaveLength(1)
    expect(saved.state.sessionRoutines['2025-26']).toHaveLength(1)

    // Simulate reload where top-level `routines` is empty but `sessionRoutines` holds the routine
    useClassStore.setState({ routines: [], sessionRoutines: {} })
    localStorage.setItem(
      'edutech-classes_local-pc-school',
      JSON.stringify({
        state: {
          ...saved.state,
          routines: [],
        },
        version: 7,
      })
    )
    vi.mocked(classesApi.get).mockResolvedValueOnce({ classes: [], routines: [], sessions: ['2025-26'] })

    await useClassStore.getState().syncFromServer('local-pc-school')
    expect(classesApi.get).toHaveBeenCalledWith('local-pc-school', '2025-26')
    expect(useClassStore.getState().routines).toHaveLength(1)
    expect(useClassStore.getState().routines[0].periods[1][2]).toEqual(
      expect.objectContaining({ subjectId: 'SUB-ENG', sectionId: 'SEC-B' })
    )
    expect(useClassStore.getState().routines[0].periodDurations).toEqual([50, 50])
  })

  it('mapSchoolToInstitutionSettings preserves local PC logo & banner when server returns null even if current.slug is unset', () => {
    sessionStorage.setItem('edutech_inst_slug', 'msc')
    const current = {
      ...useClassStore.getState().institution,
      name: 'Magnet Smart Coaching',
      logo: 'data:image/webp;base64,LOCAL_LOGO',
      banner: 'data:image/webp;base64,LOCAL_BANNER',
      storageMode: 'local_computer',
    }
    const mapped = mapSchoolToInstitutionSettings(
      {
        id: 'school-msc',
        domain: 'msc',
        name: 'Magnet Smart Coaching',
        logo: null,
        banner: null,
        storageMode: 'local_computer',
      },
      current
    )
    expect(mapped.slug).toBe('msc')
    expect(mapped.logo).toBe('data:image/webp;base64,LOCAL_LOGO')
    expect(mapped.banner).toBe('data:image/webp;base64,LOCAL_BANNER')

    // When server returns R2 media URLs, they are adopted
    const mappedWithServerMedia = mapSchoolToInstitutionSettings(
      {
        id: 'school-msc',
        domain: 'msc',
        name: 'Magnet Smart Coaching',
        logo: '/api/media/public/logo-123',
        banner: '/api/media/public/banner-456',
        storageMode: 'local_computer',
      },
      current
    )
    expect(mappedWithServerMedia.logo).toBe('/api/media/public/logo-123')
    expect(mappedWithServerMedia.banner).toBe('/api/media/public/banner-456')
  })

  it('mapSchoolToInstitutionSettings preserves local_computer mode & images when public response omits storageMode', () => {
    sessionStorage.setItem('edutech_inst_slug', 'msc-omitted')
    sessionStorage.setItem('edutech_storage_mode_msc-omitted', 'local_computer')
    const current = {
      ...useClassStore.getState().institution,
      slug: 'msc-omitted',
      domain: 'msc-omitted',
      name: 'Magnet Smart Coaching',
      logo: 'data:image/webp;base64,LOCAL_LOGO_KEEP',
      banner: 'data:image/webp;base64,LOCAL_BANNER_KEEP',
      storageMode: 'local_computer',
    }
    const mapped = mapSchoolToInstitutionSettings(
      {
        id: 'school-msc',
        domain: 'msc-omitted',
        name: 'Magnet Smart Coaching',
        logo: null,
        banner: null,
        storageMode: undefined,
      },
      current
    )
    expect(mapped.storageMode).toBe('local_computer')
    expect(mapped.logo).toBe('data:image/webp;base64,LOCAL_LOGO_KEEP')
    expect(mapped.banner).toBe('data:image/webp;base64,LOCAL_BANNER_KEEP')
  })

  it('syncFromServer hydrates institution logo/banner from localStorage even when classes are empty', async () => {
    sessionStorage.setItem('edutech_inst_slug', 'empty-cls-school')
    sessionStorage.setItem('edutech_storage_mode_empty-cls-school', 'local_computer')
    localStorage.setItem(
      'edutech-classes_empty-cls-school',
      JSON.stringify({
        state: {
          classes: [],
          routines: [],
          sessionClasses: {},
          sessionRoutines: {},
          institution: {
            slug: 'empty-cls-school',
            name: 'Empty Classes School',
            logo: 'data:image/webp;base64,LOGO_ONLY',
            banner: 'data:image/webp;base64,BANNER_ONLY',
            storageMode: 'local_computer',
            currentSession: '2025-26',
            sessions: ['2025-26'],
          },
        },
      })
    )
    vi.mocked(classesApi.get).mockResolvedValueOnce({
      classes: [],
      routines: [],
      sessions: ['2025-26'],
    })

    await useClassStore.getState().syncFromServer('empty-cls-school')
    expect(useClassStore.getState().institution.logo).toBe('data:image/webp;base64,LOGO_ONLY')
    expect(useClassStore.getState().institution.banner).toBe('data:image/webp;base64,BANNER_ONLY')
  })
})
