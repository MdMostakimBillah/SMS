import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { TestWrapper } from '@/test-wrapper'
import ClassesPage from '@/pages/classes'
import RoutineTab from '@/pages/classes/tabs/RoutineTab'
import InstitutionTab from '@/pages/classes/tabs/InstitutionTab'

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

  it('InstitutionTab renders banner and logo images and falls back cleanly on broken URLs', () => {
    const inst = {
      name: 'Magnet Smart Coaching',
      nameBn: 'ম্যাগনেট স্মার্ট কোচিং',
      brandName: 'Magnet',
      logo: '/api/media/public/logo-test-id',
      banner: '/api/media/public/banner-test-id',
      bannerPosition: { x: 0, y: 0 },
      phone: '015581658558',
      email: 'magnetmsc@gmail.com',
      address: 'Kadamtali',
      startTime: '16:00',
      endTime: '20:30',
      breaks: [],
      sessions: ['2025-26'],
      currentSession: '2025-26',
      storageMode: 'local_computer',
    }

    render(
      <TestWrapper>
        <InstitutionTab
          institution={inst}
          instForm={inst}
          setInstForm={() => {}}
          editingInst={false}
          setEditingInst={() => {}}
          saved={false}
          expandedMode={null}
          setExpandedMode={() => {}}
          newSessionInput=""
          setNewSessionInput={() => {}}
          handleSaveInstitution={() => {}}
          isBn={false}
        />
      </TestWrapper>
    )

    const bannerImg = screen.getByAltText('Banner') as HTMLImageElement
    const logoImg = screen.getByAltText('Logo') as HTMLImageElement
    expect(bannerImg.getAttribute('src')).toBe('/api/media/public/banner-test-id')
    expect(logoImg.getAttribute('src')).toBe('/api/media/public/logo-test-id')

    // Triggering error removes broken img tags and shows clean fallback placeholders
    fireEvent.error(bannerImg)
    fireEvent.error(logoImg)
    expect(screen.queryByAltText('Banner')).not.toBeInTheDocument()
    expect(screen.queryByAltText('Logo')).not.toBeInTheDocument()
  })

  it('InstitutionTab falls back to cached local data URL when remote media fails in local_computer mode', async () => {
    const { cacheLocalMedia, removeCachedLocalMedia } = await import('@/lib/mediaCache')
    const localLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    const localBanner = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWPjfDwAEvgHf017tewAAAABJRU5ErkJggg=='
    cacheLocalMedia('msc-fallback', 'logo', localLogo)
    cacheLocalMedia('msc-fallback', 'banner', localBanner)

    try {
      const inst = {
        slug: 'msc-fallback',
        domain: 'msc-fallback',
        name: 'Magnet Smart Coaching',
        nameBn: 'ম্যাগনেট স্মার্ট কোচিং',
        brandName: 'Magnet',
        logo: '/api/media/public/offline-logo-404',
        banner: '/api/media/public/offline-banner-404',
        bannerPosition: { x: 0, y: 0 },
        phone: '015581658558',
        email: 'magnetmsc@gmail.com',
        address: 'Kadamtali',
        startTime: '16:00',
        endTime: '20:30',
        breaks: [],
        sessions: ['2025-26'],
        currentSession: '2025-26',
        storageMode: 'local_computer',
      }

      render(
        <TestWrapper>
          <InstitutionTab
            institution={inst}
            instForm={inst}
            setInstForm={() => {}}
            editingInst={false}
            setEditingInst={() => {}}
            saved={false}
            expandedMode={null}
            setExpandedMode={() => {}}
            newSessionInput=""
            setNewSessionInput={() => {}}
            handleSaveInstitution={() => {}}
            isBn={false}
          />
        </TestWrapper>
      )

      const bannerImg = screen.getByAltText('Banner') as HTMLImageElement
      const logoImg = screen.getByAltText('Logo') as HTMLImageElement
      expect(bannerImg.getAttribute('src')).toBe('/api/media/public/offline-banner-404')
      expect(logoImg.getAttribute('src')).toBe('/api/media/public/offline-logo-404')

      // Simulate offline / 404 error -> falls back to locally cached data URL instead of blank placeholder
      fireEvent.error(bannerImg)
      fireEvent.error(logoImg)
      expect((screen.getByAltText('Banner') as HTMLImageElement).getAttribute('src')).toBe(localBanner)
      expect((screen.getByAltText('Logo') as HTMLImageElement).getAttribute('src')).toBe(localLogo)
    } finally {
      removeCachedLocalMedia('msc-fallback', 'logo')
      removeCachedLocalMedia('msc-fallback', 'banner')
    }
  })

  it('ClassesPage renders SkeletonInstitution while syncing empty institution from database', async () => {
    const { useClassStore } = await import('@/store/classStore')
    const prev = useClassStore.getState()
    useClassStore.setState({
      syncing: true,
      institution: {
        ...prev.institution,
        name: '',
      },
    })
    try {
      render(<TestWrapper><ClassesPage /></TestWrapper>)
      expect(screen.getByTestId('skeleton-institution')).toBeInTheDocument()
    } finally {
      useClassStore.setState({ syncing: false, institution: prev.institution })
    }
  })

  it('InstitutionTab renders skeleton shimmer for remote images until loaded and shows DB syncing indicator', () => {
    const inst = {
      name: 'Magnet Smart Coaching',
      nameBn: 'ম্যাগনেট স্মার্ট কোচিং',
      brandName: 'Magnet',
      logo: '/api/media/public/logo-loading',
      banner: '/api/media/public/banner-loading',
      bannerPosition: { x: 0, y: 0 },
      sessions: ['2025-26'],
      currentSession: '2025-26',
    }
    const { container } = render(
      <TestWrapper>
        <InstitutionTab
          institution={inst}
          instForm={inst}
          setInstForm={() => {}}
          editingInst={false}
          setEditingInst={() => {}}
          saved={false}
          expandedMode={null}
          setExpandedMode={() => {}}
          newSessionInput=""
          setNewSessionInput={() => {}}
          handleSaveInstitution={() => {}}
          loadingFromDb={true}
          isBn={false}
        />
      </TestWrapper>
    )

    expect(screen.getByTestId('institution-db-syncing')).toBeInTheDocument()
    const bannerImg = screen.getByAltText('Banner') as HTMLImageElement
    const logoImg = screen.getByAltText('Logo') as HTMLImageElement
    expect(bannerImg.className).toContain('opacity-0')
    expect(logoImg.className).toContain('opacity-0')
    expect(logoImg.className).toContain('object-cover')
    expect(logoImg.className).not.toContain('rounded-full')
    expect(logoImg.parentElement?.className).toContain('rounded-2xl')
    expect(logoImg.parentElement?.className).toContain('overflow-hidden')
    expect(container.querySelectorAll('.skeleton').length).toBeGreaterThanOrEqual(3)

    fireEvent.load(bannerImg)
    fireEvent.load(logoImg)
    expect(bannerImg.className).toContain('opacity-100')
    expect(logoImg.className).toContain('opacity-100')
  })
})
