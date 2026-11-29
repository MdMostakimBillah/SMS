import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Home, BedDouble, Users, Search } from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { usePermission } from '@/hooks/usePermission'
import { useHostelStore, pruneExpiredHostelAssignments } from '@/store/hostelStore'
import { useTabSlider } from '@/hooks/useTabSlider'
import { useQueryView } from '@/hooks/useQueryView'
import { toBnNum } from '@/lib/i18n'
import { RoomsTab } from './tabs/RoomsTab'
import { StudentsTab } from './tabs/StudentsTab'

type View = 'rooms' | 'students'
const VALID_VIEWS: readonly View[] = ['rooms', 'students']

function StatCards({ stats, bn }: { stats: { totalRooms: number; activeRooms: number; assignedStudents: number; totalBeds: number }; bn: boolean }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[
        { labelBn: 'মোট রুম', labelEn: 'Total Rooms', value: stats.totalRooms, icon: <Home size={14} />, color: 'var(--brand)' },
        { labelBn: 'সক্রিয় রুম', labelEn: 'Active Rooms', value: stats.activeRooms, icon: <Home size={14} />, color: 'var(--teal)' },
        { labelBn: 'বরাদ্দ ছাত্র', labelEn: 'Assigned Students', value: stats.assignedStudents, icon: <Users size={14} />, color: 'var(--amber)' },
        { labelBn: 'মোট আসন', labelEn: 'Total Beds', value: stats.totalBeds, icon: <BedDouble size={14} />, color: 'var(--green)' },
      ].map((s) => (
        <div key={s.labelEn} className="flex items-center gap-3 p-3 rounded-[0.625rem] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-xs)]">
          <div className="w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: `${s.color}18`, color: s.color }}>
            {s.icon}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-[1.125rem] text-[var(--text-primary)] leading-tight">
              {bn ? toBnNum(s.value) : s.value}
            </div>
            <div className="text-[0.6875rem] text-[var(--text-secondary)] whitespace-nowrap">{bn ? s.labelBn : s.labelEn}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

export default function HostelPage() {
  const bn = useBn()
  const { canRead } = usePermission()
  const rooms = useHostelStore((s) => s.rooms)
  const assignments = useHostelStore((s) => s.assignments)

  const [activeTab, setActiveTab] = useQueryView<View>('rooms', VALID_VIEWS)
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(true)

  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const sliderRef = useRef<HTMLDivElement>(null)

  useTabSlider({
    activeTab,
    tabRefs,
    sliderRef,
    getContainer: (slider) => slider?.parentElement ?? null,
  })

  useEffect(() => {
    let active = true
    setLoading(true)
    const timeout = setTimeout(() => {
      if (active) setLoading(false)
    }, 1500)
    pruneExpiredHostelAssignments()
    useHostelStore
      .getState()
      .syncFromServer()
      .finally(() => {
        if (active) {
          clearTimeout(timeout)
          setLoading(false)
        }
      })
    return () => {
      active = false
      clearTimeout(timeout)
    }
  }, [])

  const stats = useMemo(() => {
    const totalRooms = rooms.length
    const activeRooms = rooms.filter((r) => r.isActive).length
    const assignedStudents = assignments.filter((a) => a.isActive).length
    const totalBeds = rooms.filter((r) => r.isActive).reduce((sum, r) => sum + r.capacity, 0)
    return { totalRooms, activeRooms, assignedStudents, totalBeds }
  }, [rooms, assignments])

  const tabs = useMemo(() => [
    { id: 'rooms' as View, icon: Home, label: bn ? 'রুম' : 'Rooms' },
    { id: 'students' as View, icon: Users, label: bn ? 'ছাত্র' : 'Students' },
  ].filter((t) => canRead('hostel', t.id)), [bn, canRead])

  const handleTabChange = useCallback((v: View) => { setActiveTab(v); setSearchQuery('') }, [])

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-7 w-48 rounded-lg" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-[3.25rem] rounded-[0.625rem]" />)}
        </div>
        <div className="skeleton h-10 w-full rounded-xl" />
        <div className="skeleton h-64 w-full rounded-[0.625rem]" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
          {bn ? 'হোস্টেল ব্যবস্থাপনা' : 'Hostel Management'}
        </h1>
      </div>

      <StatCards stats={stats} bn={bn} />

      {/* Tab Bar */}
      <div className="relative flex gap-[0.375rem] glass rounded-xl p-[0.3125rem] w-full">
        <div
          ref={sliderRef}
          className="absolute top-[0.3125rem] bottom-[0.3125rem] rounded-[0.5625rem] [transition:width_300ms_ease-out,transform_300ms_ease-out,background-color_300ms_ease-out]"
          style={{
            background: 'var(--brand)',
            boxShadow: '0 2px 8px rgba(99,102,241,0.3)',
            zIndex: 0,
          }}
        />
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={(el) => { if (el) tabRefs.current.set(tab.id, el) }}
            onClick={() => handleTabChange(tab.id)}
            className={`relative z-10 flex-1 flex items-center justify-center gap-[0.375rem] py-2 px-4 rounded-[0.5625rem] border-none cursor-pointer text-[0.8125rem] font-medium font-[inherit] transition-colors duration-200 whitespace-nowrap ${
              activeTab === tab.id ? 'text-white' : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            style={{ background: 'transparent' }}
          >
            <tab.icon size={15} />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full h-9 pl-9 pr-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-xs font-[inherit] outline-none box-border"
          placeholder={bn ? 'খুঁজুন...' : 'Search...'}
        />
      </div>

      {/* Tab Content */}
      {activeTab === 'rooms' && <RoomsTab searchQuery={searchQuery} />}
      {activeTab === 'students' && <StudentsTab searchQuery={searchQuery} />}
    </div>
  )
}
