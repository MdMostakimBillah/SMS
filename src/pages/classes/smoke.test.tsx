import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TestWrapper } from '@/test-wrapper'
import ClassesPage from '@/pages/classes'
import RoutineTab from '@/pages/classes/tabs/RoutineTab'

describe('ClassesPage', () => {
  it('renders without crashing', () => {
    render(<TestWrapper><ClassesPage /></TestWrapper>)
  })

  it('renders RoutineTab without crashing when class times are inverted or negative (RangeError prevention)', () => {
    const mockClass = {
      id: 'cls-1',
      name: 'Class 1',
      nameBn: 'শ্রেণি ১',
      startTime: '10:00',
      endTime: '02:00', // 12-hour format entered without 24-hour PM
      sections: [{ id: 'sec-1', name: 'A' }],
    }
    const mockInstitution = {
      startTime: '10:00',
      endTime: '02:00',
      breaks: [],
    }

    render(
      <TestWrapper>
        <RoutineTab
          classes={[mockClass]}
          routines={[]}
          teachers={[]}
          subjects={[]}
          institution={mockInstitution}
          updateRoutine={() => {}}
          setRoutineSlot={() => {}}
          clearRoutineSlot={() => {}}
          isBn={false}
          isMobile={false}
        />
      </TestWrapper>
    )

    // Should render periods successfully without throwing RangeError
    expect(screen.getByText('Class 1')).toBeInTheDocument()
  })

  it('renders RoutineTab safely when times are completely invalid or missing', () => {
    const mockClass = {
      id: 'cls-2',
      name: 'Class 2',
      nameBn: 'শ্রেণি ২',
      startTime: 'invalid',
      endTime: '',
      sections: [{ id: 'sec-2', name: 'B' }],
    }
    const mockInstitution = {
      startTime: '',
      endTime: '',
      breaks: [],
    }

    render(
      <TestWrapper>
        <RoutineTab
          classes={[mockClass]}
          routines={[]}
          teachers={[]}
          subjects={[]}
          institution={mockInstitution}
          updateRoutine={() => {}}
          setRoutineSlot={() => {}}
          clearRoutineSlot={() => {}}
          isBn={false}
          isMobile={false}
        />
      </TestWrapper>
    )

    expect(screen.getByText('Class 2')).toBeInTheDocument()
  })

  it('auto-selects first class and renders hydrated routine slots when classes load asynchronously', () => {
    const props = {
      routines: [
        {
          classId: 'cls-async',
          sectionId: 'sec-async',
          periodDuration: 40,
          weekendDays: [5],
          periods: [[{ subjectId: 'sub-math', teacherId: 'tch-1', teacherName: 'Karim Sir' }]],
        },
      ],
      teachers: [{ id: 'tch-1', nameEn: 'Karim Sir', status: 'active', subjectIds: ['sub-math'] }],
      subjects: [{ id: 'sub-math', name: 'Mathematics' }],
      institution: { startTime: '08:00', endTime: '14:00', breaks: [] },
      updateRoutine: () => {},
      setRoutineSlot: () => {},
      clearRoutineSlot: () => {},
      isBn: false,
      isMobile: false,
    }

    const { rerender } = render(
      <TestWrapper>
        <RoutineTab classes={[]} {...props} />
      </TestWrapper>
    )

    rerender(
      <TestWrapper>
        <RoutineTab
          classes={[
            {
              id: 'cls-async',
              name: 'Class 8',
              nameBn: 'অষ্টম',
              startTime: '08:00',
              endTime: '14:00',
              sections: [{ id: 'sec-async', name: 'A' }],
            },
          ]}
          {...props}
        />
      </TestWrapper>
    )

    expect(screen.getByText('Mathematics')).toBeInTheDocument()
    expect(screen.getByText('Karim Sir')).toBeInTheDocument()
  })
})
