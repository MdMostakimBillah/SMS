import { useState, useRef, useMemo, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Settings,
  Users,
  CalendarDays,
  Download,
} from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { useWindowSize } from '@/hooks/useWindowSize'
import { useTabSlider } from '@/hooks/useTabSlider'
import { useQueryView } from '@/hooks/useQueryView'
import { usePermission } from '@/hooks/usePermission'
import { useNavChain, useNavChainClearOnMount } from '@/hooks/useNavChain'
import { useClassStore, flushClassServerSync, mapSchoolToInstitutionSettings, generateLightColors, generateDarkColors, populateClassesFromStudents } from '@/store/classStore'
import { useShallow } from 'zustand/shallow'
import { useTeacherStore } from '@/store/teacherStore'
import { useAdmissionStore } from '@/store/admissionStore'
import { useAuth } from '@/contexts/AuthContext'
import { authApi } from '@/lib/api'
import { getSlug, flushPendingWrites } from '@/lib/storage'
import { flushVaultWrites } from '@/lib/vault/vault'
import { setLocalStorageMode } from '@/lib/storageMode'
import { applyThemeColors } from '@/hooks/useThemeColors'
import { useAppStore } from '@/store/appStore'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { SkeletonCards } from '@/components/ui/Skeleton'
import ClassesTab from './ClassesTab'
import InstitutionTab from './tabs/InstitutionTab'
import RoutineTab from './tabs/RoutineTab'

const VALID_CLASS_TABS = ['institution', 'classes', 'routine'] as const

export default function ClassesPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { isMobile } = useWindowSize()
  const {
    institution,
    classes,
    routines,
    syncing,
    updateInstitution,
    addClass,
    updateClass,
    deleteClass,
    addSection,
    updateSection,
    deleteSection,
    updateRoutine,
    setRoutineSlot,
    clearRoutineSlot,
    switchSession,
    importFromSession,
  } = useClassStore()
  const { teachers, subjects } = useTeacherStore(
    useShallow((s) => ({
      teachers: s.teachers,
      subjects: s.subjects,
    }))
  )
  const { students } = useAdmissionStore()
  const isBn = useBn()
  const { canRead } = usePermission()

  const [activeTab, setActiveTab] = useQueryView<'institution' | 'classes' | 'routine'>('institution', VALID_CLASS_TABS)
  const [editingInst, setEditingInst] = useState(false)
  const [instForm, setInstForm] = useState(() => ({
    ...institution,
    breaks: institution.breaks?.length > 0 ? institution.breaks : [{ id: 'BRK-1', label: 'Tiffin', start: '11:00', end: '11:30' }],
  }))
  const [saved, setSaved] = useState(false)
  const [expandedMode, setExpandedMode] = useState<'light' | 'dark' | null>(null)
  const [newSessionInput, setNewSessionInput] = useState('')
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const sliderRef = useRef<HTMLDivElement>(null)
  const lastFetchedSlugRef = useRef<string | null>(null)

  const tabs = useMemo(() => [
    { id: 'institution' as const, icon: Settings, label: isBn ? 'প্রতিষ্ঠান' : 'Institution' },
    { id: 'classes' as const, icon: Users, label: isBn ? 'শ্রেণি' : 'Classes' },
    { id: 'routine' as const, icon: CalendarDays, label: isBn ? 'রুটিন' : 'Routine' },
  ].filter((t) => canRead('classes', t.id)), [isBn, canRead])

  useTabSlider({
    activeTab,
    tabRefs,
    sliderRef,
    scrollIntoView: true,
    getContainer: (slider) => slider?.parentElement ?? null,
  })

  useEffect(() => {
    if (tabs.length > 0 && !tabs.find((t) => t.id === activeTab)) {
      setActiveTab(tabs[0].id)
    }
  }, [tabs, activeTab])

  // Sync instForm when store institution changes
  useEffect(() => {
    setInstForm((prev: any) => ({
      ...prev,
      ...institution,
      breaks: institution.breaks?.length > 0 ? institution.breaks : prev.breaks,
    }))
  }, [institution])

  // Fetch institution data and classes/routines from database on mount if available
  useEffect(() => {
    const viewingId = useSuperAdminStore.getState().viewingInstitutionId || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_viewing_id') : null)
    const slug = (user?.role === 'super_admin' && viewingId) ? viewingId : (getSlug() || user?.subdomain || (user?.schoolId ? String(user.schoolId) : null) || viewingId)
    if (slug) {
      if (lastFetchedSlugRef.current === slug) return
      lastFetchedSlugRef.current = slug

      authApi
        .getPublicSchool(slug)
        .then((res) => {
          if (res?.school) {
            const mapped = mapSchoolToInstitutionSettings(res.school, useClassStore.getState().institution)
            updateInstitution(mapped)
            setInstForm((prev: any) => ({ ...prev, ...mapped }))

            // Apply theme colors dynamically
            const brand = res.school.brandColor || '#6366f1'
            const currentTheme = useAppStore.getState().theme
            const isDark = currentTheme === 'dark' || (currentTheme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
            applyThemeColors(isDark ? generateDarkColors(brand) : generateLightColors(brand))
          }
        })
        .catch(() => {})
    }

    // Load classes and routines from database, and teachers/subjects and students for capacity counts
    useClassStore.getState().syncFromServer(slug || undefined).catch(() => {})
    useTeacherStore.getState().syncFromServer().catch(() => {})
    useAdmissionStore.getState().syncFromServer().catch(() => {})
    return () => {
      flushPendingWrites()
      flushClassServerSync()
    }
  }, [user?.subdomain, user?.schoolId, user?.role])

  // Automatically recover and populate classes from enrolled student records if classes are empty
  useEffect(() => {
    if (classes.length === 0 && students.length > 0) {
      const recovered = populateClassesFromStudents(students, institution.startTime, institution.endTime)
      if (recovered.length > 0) {
        recovered.forEach((cls) => addClass(cls))
        flushPendingWrites()
        void flushVaultWrites()
      }
    }
  }, [classes.length, students, addClass, institution.startTime, institution.endTime])

  const handleSaveInstitution = async () => {
    updateInstitution(instForm)
    setEditingInst(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
    flushPendingWrites()
    await flushVaultWrites()

    try {
      const viewingId = useSuperAdminStore.getState().viewingInstitutionId || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_viewing_id') : null)
      const targetId = (user?.role === 'super_admin' && viewingId)
        ? viewingId
        : (user?.schoolId || getSlug() || viewingId || sessionStorage.getItem('edutech_inst_slug'))
      if (targetId) {
        const brandColor = instForm.lightColors?.brand || '#6366f1'
        const isLocalComp = instForm.storageMode === 'local_computer'
        setLocalStorageMode(instForm.storageMode || 'cloud', instForm.serverUrl || '')

        const matchingInst = useSuperAdminStore.getState().institutions.find(
          (i) => i.id === targetId || i.slug === targetId || i.subdomain === targetId
        )
        if (matchingInst) {
          useSuperAdminStore.getState().updateInstitution(matchingInst.id, {
            sessions: instForm.sessions,
            currentSession: instForm.currentSession || useClassStore.getState().institution.currentSession,
          })
        }

        const res = await authApi.updateSchool(targetId, {
          name: instForm.name,
          nameBn: instForm.nameBn,
          brandName: instForm.brandName,
          brandColor,
          logo: instForm.logo,
          banner: instForm.banner,
          bannerPosition: JSON.stringify(instForm.bannerPosition || { x: 0, y: 0 }),
          motto: instForm.motto,
          mottoBn: instForm.mottoBn,
          eiin: instForm.eiin,
          phone: instForm.phone,
          email: instForm.email,
          address: instForm.address,
          addressBn: instForm.addressBn,
          website: instForm.website,
          startTime: instForm.startTime,
          endTime: instForm.endTime,
          sessions: JSON.stringify(instForm.sessions || []),
          breaks: JSON.stringify(instForm.breaks || []),
          subjects: instForm.subjects || [],
          storageMode: instForm.storageMode || 'cloud',
          serverUrl: instForm.serverUrl || '',
          folderName: instForm.folderName || '',
          classes: isLocalComp
            ? null
            : {
                sessionClasses: useClassStore.getState().sessionClasses,
                classes: useClassStore.getState().classes,
                currentSession: instForm.currentSession || useClassStore.getState().institution.currentSession,
              },
          routines: isLocalComp
            ? null
            : {
                sessionRoutines: useClassStore.getState().sessionRoutines,
                routines: useClassStore.getState().routines,
              },
        })

        if (res?.school) {
          const mapped = mapSchoolToInstitutionSettings(res.school, instForm)
          updateInstitution(mapped)
          setInstForm(mapped)
          setLocalStorageMode(mapped.storageMode || 'cloud', mapped.serverUrl || '')
          useAppStore.getState().updateSettings({
            storageSettings: {
              ...(useAppStore.getState().settings?.storageSettings || { serverUrl: '', folderName: '' }),
              mode: (mapped.storageMode as any) || 'cloud',
              serverUrl: mapped.serverUrl || '',
              folderName: mapped.folderName || '',
            },
          })

          // If super admin edited an institution, update it in superAdminStore too so /super-admin/schools reflects it immediately
          useSuperAdminStore.getState().updateInstitution(res.school.id, {
            name: res.school.name,
            nameBn: res.school.nameBn || res.school.name,
            brandName: res.school.brandName || res.school.name,
            brandColor,
            logo: res.school.logo || '',
            banner: res.school.banner || '',
            address: res.school.address || '',
            addressBn: res.school.addressBn || res.school.address || '',
            phone: res.school.phone || '',
            email: res.school.email || '',
            website: res.school.website || '',
            eiin: res.school.eiin || '',
            storageMode: res.school.storageMode || 'cloud',
            serverUrl: res.school.serverUrl || '',
            folderName: res.school.folderName || '',
          })

          // Apply theme colors dynamically
          const currentTheme = useAppStore.getState().theme
          const isDark = currentTheme === 'dark' || (currentTheme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
          applyThemeColors(isDark ? mapped.darkColors : mapped.lightColors)
        }
      }
    } catch (err) {
      console.error('Failed to sync institution to database:', err)
    }
  }

  const { getChain } = useNavChain()
  useNavChainClearOnMount()

  return (
    <div>
      {/* Header */}
      <div className="mb-4">
        <div className="flex items-center gap-1 text-[0.6875rem] text-[var(--text-muted)] mb-1 flex-wrap">
          {(() => {
            const chain = getChain()
            if (chain.length === 0) return null
            return chain.map((item: { path: string; label: string }, idx: number) => (
              <span key={idx} className="flex items-center gap-1">
                {idx > 0 && <span className="text-[var(--text-muted)]">›</span>}
                <button
                  onClick={() => {
                    navigate(item.path)
                  }}
                  className="py-[0.1875rem] px-[0.5rem] rounded bg-[var(--bg-secondary)] border border-[var(--border)] hover:bg-[var(--brand-light)] hover:border-[var(--brand)] hover:text-[var(--brand)] cursor-pointer text-[inherit] font-[inherit] transition-colors"
                >
                  {item.label}
                </button>
              </span>
            ))
          })()}
        </div>
        <div className="flex-1">
          <h1 className={`font-semibold text-[var(--text-primary)] ${isMobile ? 'text-lg' : 'text-[1.375rem]'}`}>
            {isBn ? 'শ্রেণি ও সেকশন' : 'Classes & Sections'}
          </h1>
          <p className="text-[0.8125rem] text-[var(--text-secondary)] mt-[0.1875rem]">
            {isBn ? 'শ্রেণি, সেকশন ও রুটিন পরিচালনা করুন' : 'Manage classes, sections and routines'}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="relative flex gap-[0.375rem] glass rounded-xl p-[0.3125rem] mb-[0.875rem] w-full overflow-x-auto scrollbar-hide">
        <div
          ref={sliderRef}
          className="absolute left-0 top-[0.3125rem] bottom-[0.3125rem] rounded-[0.5625rem] [transition:width_300ms_ease-out,transform_300ms_ease-out,background-color_300ms_ease-out]"
          style={{
            background: activeTab === 'institution' ? 'var(--brand)' : activeTab === 'classes' ? 'var(--teal)' : 'var(--purple)',
            boxShadow: activeTab === 'institution' ? '0 2px 8px rgba(99,102,241,0.3)' : activeTab === 'classes' ? '0 2px 8px rgba(20,184,166,0.3)' : '0 2px 8px rgba(168,85,247,0.3)',
            zIndex: 0,
          }}
        />
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={(el) => { if (el) tabRefs.current.set(tab.id, el) }}
            onClick={() => setActiveTab(tab.id)}
            className={`relative z-10 flex-1 flex items-center justify-center gap-[0.375rem] py-2 px-2.5 sm:px-4 rounded-[0.5625rem] border-none cursor-pointer text-[0.8125rem] font-medium font-[inherit] transition-colors duration-200 whitespace-nowrap ${
              activeTab === tab.id ? 'text-white' : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            style={{ background: 'transparent' }}
          >
            <tab.icon size={15} />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Institution Tab */}
      {activeTab === 'institution' && (
        <InstitutionTab
          institution={institution}
          instForm={instForm}
          setInstForm={setInstForm}
          editingInst={editingInst}
          setEditingInst={setEditingInst}
          saved={saved}
          expandedMode={expandedMode}
          setExpandedMode={setExpandedMode}
          newSessionInput={newSessionInput}
          setNewSessionInput={setNewSessionInput}
          handleSaveInstitution={handleSaveInstitution}
          isBn={isBn}
        />
      )}

      {/* Classes Tab */}
      {activeTab === 'classes' && (
        syncing && classes.length === 0 ? (
          <div className="space-y-4">
            <div className="skeleton h-12 w-full rounded-xl" />
            <SkeletonCards count={6} />
          </div>
        ) : (
          <ClassesTab
            institution={institution}
            classes={classes}
            teachers={teachers}
            subjects={subjects}
            students={students}
            addClass={addClass}
            updateClass={updateClass}
            deleteClass={deleteClass}
            addSection={addSection}
            updateSection={updateSection}
            deleteSection={deleteSection}
            switchSession={switchSession}
            importFromSession={importFromSession}
            isBn={isBn}
            isMobile={isMobile}
          />
        )
      )}

      {/* Routine Tab */}
      {activeTab === 'routine' && (
        <>
          <div className="flex items-center gap-2 mb-3 py-2 px-3 rounded-lg bg-[var(--purple-light)] border border-[var(--purple)]">
            <CalendarDays size={14} className="text-[var(--purple)]" />
            <span className="text-[0.75rem] font-semibold text-[var(--purple)]">{institution.currentSession}</span>
            <span className="text-[0.6875rem] text-[var(--text-muted)]">{isBn ? 'রুটিন সেশন' : 'Routine Session'}</span>
          </div>

          {routines.length === 0 && institution.sessions.filter((s) => s !== institution.currentSession).length > 0 && (
            <div className="flex items-center gap-3 mb-3 py-3 px-4 rounded-xl bg-[var(--purple-light)] border border-[var(--purple)] border-dashed">
              <div className="w-9 h-9 rounded-lg bg-[var(--purple)] flex items-center justify-center shrink-0">
                <Download size={16} className="text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[0.8125rem] font-semibold text-[var(--purple)]">
                  {isBn ? 'আগের সেশন থেকে রুটিন আমদানি করুন' : 'Import Routines from Previous Session'}
                </div>
                <div className="text-[0.6875rem] text-[var(--text-muted)]">
                  {isBn
                    ? 'এই সেশনে কোনো রুটিন নেই। আগের সেশন থেকে রুটিন আমদানি করুন।'
                    : 'No routines in this session. Import routines from a previous session.'}
                </div>
              </div>
              <div className="flex gap-1.5 shrink-0">
                {institution.sessions
                  .filter((s) => s !== institution.currentSession)
                  .map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        if (window.confirm(isBn ? `"${s}" থেকে সব শ্রেণি ও রুটিন আমদানি করবেন?` : `Import all classes and routines from "${s}"?`)) {
                          importFromSession(s)
                        }
                      }}
                      className="flex items-center gap-[0.25rem] py-[0.375rem] px-3 rounded-lg bg-[var(--purple)] border-none text-white text-[0.6875rem] font-medium cursor-pointer font-[inherit] hover:opacity-90 transition-all"
                    >
                      <Download size={11} />
                      {isBn ? `${s} থেকে আমদানি` : `Import from ${s}`}
                    </button>
                  ))}
              </div>
            </div>
          )}

          <RoutineTab
            classes={classes}
            routines={routines}
            teachers={teachers}
            subjects={subjects}
            institution={institution}
            updateRoutine={updateRoutine}
            setRoutineSlot={setRoutineSlot}
            clearRoutineSlot={clearRoutineSlot}
            isBn={isBn}
            isMobile={isMobile}
          />
        </>
      )}

    </div>
  )
}
