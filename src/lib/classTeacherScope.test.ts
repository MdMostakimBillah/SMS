import { describe, it, expect } from 'vitest'
import {
  resolveTeacherIdentifiers,
  getAssignedClassSections,
  filterStudentsForClassTeacher,
} from './classTeacherScope'
import type { ClassInfo } from '@/store/classStore'

const CLASSES: ClassInfo[] = [
  {
    id: 'CLS-5',
    name: 'Class 5',
    nameBn: '৫ম শ্রেণি',
    sections: [
      { id: 'SEC-5A', name: 'A', seatQuantity: 40, classTeacherId: 'TCH-101', subjectIds: [] },
      { id: 'SEC-5B', name: 'B', seatQuantity: 40, classTeacherId: 'TCH-202', subjectIds: [] },
    ],
    subjectIds: [],
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'CLS-6',
    name: 'Class 6',
    nameBn: '৬ষ্ঠ শ্রেণি',
    sections: [
      { id: 'SEC-6A', name: 'A', seatQuantity: 40, classTeacherId: 'TCH-303', subjectIds: [] },
    ],
    subjectIds: [],
    createdAt: '',
    updatedAt: '',
  },
]

describe('classTeacherScope', () => {
  it('resolves teacher identifiers from staffId, userId, and email match', () => {
    const ids = resolveTeacherIdentifiers(
      { userId: 'u-1', email: 'karim@school.bd' },
      [{ id: 'TCH-101', email: 'karim@school.bd' }, { id: 'TCH-202', email: 'other@school.bd' }]
    )
    expect(ids.has('u-1')).toBe(true)
    expect(ids.has('TCH-101')).toBe(true)
    expect(ids.has('TCH-202')).toBe(false)
  })

  it('returns only sections where teacher is assigned as classTeacherId', () => {
    const ids = new Set(['TCH-101'])
    const assigned = getAssignedClassSections(CLASSES, ids)
    expect(assigned).toHaveLength(1)
    expect(assigned[0].cls.id).toBe('CLS-5')
    expect(assigned[0].section.id).toBe('SEC-5A')
  })

  it('filters students strictly to assigned class and section when ownClassOnly is true', () => {
    const students = [
      { id: 'S1', class: 'Class 5', section: 'A', phone: '01711111111' },
      { id: 'S2', class: 'Class 5', section: 'B', phone: '01722222222' },
      { id: 'S3', class: 'Class 6', section: 'A', phone: '01733333333' },
    ]
    const assigned = getAssignedClassSections(CLASSES, new Set(['TCH-101']))

    const scoped = filterStudentsForClassTeacher(students, assigned, true)
    expect(scoped.map((s) => s.id)).toEqual(['S1'])

    const unscoped = filterStudentsForClassTeacher(students, assigned, false)
    expect(unscoped).toHaveLength(3)

    const unassignedTeacher = filterStudentsForClassTeacher(students, [], true)
    expect(unassignedTeacher).toEqual([])
  })
})
