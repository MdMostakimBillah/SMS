import React, { useState, useRef, useCallback } from 'react'
import { compressImageWithinLimit, imageTooLargeMessage } from '@/lib/imageUpload'
import {
  Building2,
  Phone,
  Globe,
  MapPin,
  Edit2,
  X,
  Save,
  Check,
  Clock,
  Plus,
  CalendarDays,
  Camera,
  Move,
  Image,
  HardDrive,
  Cloud,
  Laptop,
  Server,
  Send,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Lock,
} from 'lucide-react'
import { isSuperAdminAccount, canSwitchToCloud, canSwitchToLocalPc } from '@/lib/storageMode'
import { sendTelegramBackupNow, downloadLocalBackup, readAndValidateBackupFile, restoreLocalStores } from '@/lib/backup'
import { usePermission } from '@/hooks/usePermission'
import ColorSettings from '@/components/shared/ColorSettings'
import { defaultThemeColors, defaultThemeColorsDark, useClassStore } from '@/store/classStore'
import { useAppStore } from '@/store/appStore'
import { applyThemeColors } from '@/hooks/useThemeColors'
import { useMediaSrc } from '@/hooks/useMediaSrc'
import { CloudPermissionModal } from '@/components/shared/CloudPermissionModal'

interface InstitutionTabProps {
  institution: any
  instForm: any
  setInstForm: (fn: (p: any) => any) => void
  editingInst: boolean
  setEditingInst: (v: boolean) => void
  saved: boolean
  expandedMode: 'light' | 'dark' | null
  setExpandedMode: (v: 'light' | 'dark' | null) => void
  newSessionInput: string
  setNewSessionInput: (v: string) => void
  handleSaveInstitution: () => void
  saveError?: string | null
  loadingFromDb?: boolean
  isBn: boolean
}

interface BannerPositionEditorProps {
  banner: string
  slug?: string
  position: { x: number; y: number }
  onPositionChange: (pos: { x: number; y: number }) => void
  onUpload: (dataUrl: string) => void
  onRemove: () => void
  isBn: boolean
}

function BannerPositionEditor({ banner, slug, position, onPositionChange, onUpload, onRemove, isBn }: BannerPositionEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
  const [posStart, setPosStart] = useState({ x: 0, y: 0 })
  const { displaySrc: bannerSrc, hasImage: hasValidBanner, loaded: bannerLoaded, onLoad: onBannerLoad, onError: onBannerError, imgRef: bannerImgRef } = useMediaSrc(banner, 'banner', slug)

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!banner) return
    e.preventDefault()
    setIsDragging(true)
    setDragStart({ x: e.clientX, y: e.clientY })
    setPosStart({ ...position })
  }, [banner, position])

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDragging || !containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const deltaX = ((e.clientX - dragStart.x) / rect.width) * 100
    const deltaY = ((e.clientY - dragStart.y) / rect.height) * 100
    const newX = Math.max(-50, Math.min(50, posStart.x + deltaX))
    const newY = Math.max(-50, Math.min(50, posStart.y + deltaY))
    onPositionChange({ x: Math.round(newX), y: Math.round(newY) })
  }, [isDragging, dragStart, posStart, onPositionChange])

  const handleMouseUp = useCallback(() => {
    setIsDragging(false)
  }, [])

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (!banner) return
    const touch = e.touches[0]
    setIsDragging(true)
    setDragStart({ x: touch.clientX, y: touch.clientY })
    setPosStart({ ...position })
  }, [banner, position])

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!isDragging || !containerRef.current) return
    const touch = e.touches[0]
    const rect = containerRef.current.getBoundingClientRect()
    const deltaX = ((touch.clientX - dragStart.x) / rect.width) * 100
    const deltaY = ((touch.clientY - dragStart.y) / rect.height) * 100
    const newX = Math.max(-50, Math.min(50, posStart.x + deltaX))
    const newY = Math.max(-50, Math.min(50, posStart.y + deltaY))
    onPositionChange({ x: Math.round(newX), y: Math.round(newY) })
  }, [isDragging, dragStart, posStart, onPositionChange])

  return (
    <div className="relative">
      <div 
        ref={containerRef}
        className="relative h-40 bg-gradient-to-r from-[var(--brand)] to-[var(--brand-2)] overflow-hidden"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleMouseUp}
        style={{ cursor: hasValidBanner ? (isDragging ? 'grabbing' : 'grab') : 'default' }}
      >
        {hasValidBanner && !bannerLoaded && (
          <div className="skeleton absolute inset-0 !rounded-none" aria-hidden="true" />
        )}
        {hasValidBanner && (
          <img
            ref={bannerImgRef}
            src={bannerSrc}
            alt="Banner"
            referrerPolicy="no-referrer"
            onLoad={onBannerLoad}
            onError={onBannerError}
            className={`w-full h-full object-cover pointer-events-none select-none transition-opacity duration-200 ${bannerLoaded ? 'opacity-100' : 'opacity-0'}`}
            style={{
              objectPosition: `${50 + position.x}% ${50 + position.y}%`,
              transform: isDragging ? 'scale(1.02)' : 'scale(1)',
              transition: isDragging ? 'none' : 'transform 0.2s ease-out'
            }}
            draggable={false}
          />
        )}
        
        {/* Upload button overlay */}
        {!hasValidBanner && (
          <div className="absolute inset-0 flex items-center justify-center">
            <label className="flex items-center gap-2 py-2 px-4 rounded-lg bg-black/40 text-white text-sm cursor-pointer hover:bg-black/60 transition-colors">
              <Camera size={16} />
              {isBn ? 'ব্যানার আপলোড করুন' : 'Upload Banner'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  const result = await compressImageWithinLimit(file, { maxDim: 1280 })
                  if (!result.ok) {
                    alert(result.reason === 'too-large' ? imageTooLargeMessage(isBn) : (isBn ? 'ছবি লোড করতে সমস্যা' : 'Error loading image'))
                    return
                  }
                  onUpload(result.dataUrl)
                }}
              />
            </label>
          </div>
        )}

        {/* Drag indicator */}
        {hasValidBanner && !isDragging && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-1 rounded-md bg-black/50 text-white text-[0.625rem] pointer-events-none">
            <Move size={10} />
            {isBn ? 'টেনে সরান' : 'Drag to reposition'}
          </div>
        )}

        {/* Position indicator */}
        {hasValidBanner && (
          <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/50 text-white text-[0.5625rem] pointer-events-none">
            {position.x}, {position.y}
          </div>
        )}
      </div>

      {/* Banner controls */}
      {hasValidBanner && (
        <div className="absolute top-2 right-2 flex gap-1.5">
          <label className="p-1.5 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors cursor-pointer">
            <Camera size={12} />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                const result = await compressImageWithinLimit(file, { maxDim: 1280 })
                if (!result.ok) {
                  alert(result.reason === 'too-large' ? imageTooLargeMessage(isBn) : (isBn ? 'ছবি লোড করতে সমস্যা' : 'Error loading image'))
                  return
                }
                onUpload(result.dataUrl)
              }}
            />
          </label>
          <button
            type="button"
            onClick={onRemove}
            className="p-1.5 rounded-full bg-black/50 text-white hover:bg-red-500 transition-colors"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Position reset button */}
      {hasValidBanner && (position.x !== 0 || position.y !== 0) && (
        <button
          type="button"
          onClick={() => onPositionChange({ x: 0, y: 0 })}
          className="absolute bottom-2 right-2 px-2 py-0.5 rounded text-[0.5625rem] bg-black/50 text-white hover:bg-black/70 transition-colors"
        >
          {isBn ? 'রিসেট' : 'Reset'}
        </button>
      )}
    </div>
  )
}

export default React.memo(function InstitutionTab({
  institution,
  instForm,
  setInstForm,
  editingInst,
  setEditingInst,
  saved,
  expandedMode,
  setExpandedMode,
  newSessionInput,
  setNewSessionInput,
  handleSaveInstitution,
  saveError,
  loadingFromDb = false,
  isBn,
}: InstitutionTabProps) {
  const { canEdit } = usePermission()
  const switchSession = useClassStore((s) => s.switchSession)
  const addSession = useClassStore((s) => s.addSession)
  const removeSession = useClassStore((s) => s.removeSession)
  const [backupLoading, setBackupLoading] = useState(false)
  const [backupNotice, setBackupNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [showCloudPermissionModal, setShowCloudPermissionModal] = useState(false)
  const [switchModalDirection, setSwitchModalDirection] = useState<'to_cloud' | 'to_local'>('to_cloud')
  const [quickSessionInput, setQuickSessionInput] = useState('')
  const [showQuickAdd, setShowQuickAdd] = useState(false)
  const restoreFileRef = useRef<HTMLInputElement>(null)
  const instSlug = institution?.slug || institution?.domain
  const viewBanner = useMediaSrc(institution?.banner, 'banner', instSlug)
  const viewLogo = useMediaSrc(institution?.logo, 'logo', instSlug)
  const editLogo = useMediaSrc(instForm?.logo, 'logo', instSlug)

  const handleQuickTelegramBackup = async () => {
    setBackupLoading(true)
    setBackupNotice(null)
    try {
      // In local computer mode, send local files directly from browser as ZIP archive
      const viaMode = institution.storageMode === 'local_computer' ? 'browser' : 'server'
      const res = await sendTelegramBackupNow({
        schoolName: institution.name,
        via: viaMode,
      })
      if (res && (res as any).success) {
        setBackupNotice({
          type: 'success',
          text: isBn ? 'টেলিগ্রামে জিপ ব্যাকআপ সফলভাবে পাঠানো হয়েছে!' : 'ZIP backup successfully sent to Telegram!',
        })
      } else {
        const browserRes = await sendTelegramBackupNow({
          schoolName: institution.name,
          via: 'browser',
        })
        if (browserRes && (browserRes as any).success) {
          setBackupNotice({
            type: 'success',
            text: isBn ? 'ব্রাউজার থেকে সরাসরি টেলিগ্রামে জিপ ব্যাকআপ পাঠানো হয়েছে!' : 'ZIP backup sent to Telegram via browser!',
          })
        } else {
          setBackupNotice({
            type: 'error',
            text:
              (res as any)?.error ||
              (browserRes as any)?.error ||
              (isBn
                ? 'টেলিগ্রাম ব্যাকআপ ব্যর্থ হয়েছে। অনুগ্রহ করে বটের ক্রেডেনশিয়াল পরীক্ষা করুন।'
                : 'Telegram backup failed. Please check bot credentials.'),
          })
        }
      }
    } catch (err: any) {
      setBackupNotice({
        type: 'error',
        text: err?.message || (isBn ? 'ব্যাকআপ পাঠাতে সমস্যা হয়েছে' : 'Failed to send backup'),
      })
    } finally {
      setBackupLoading(false)
    }
  }

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const parsed = await readAndValidateBackupFile(file)
      if (!parsed.valid || !parsed.bundle) {
        alert(parsed.error || (isBn ? 'অকার্যকর ব্যাকআপ ফাইল' : 'Invalid backup file'))
        return
      }
      const confirmMsg = isBn
        ? `এই ব্যাকআপ ফাইলে ${parsed.summary?.students || 0} জন শিক্ষার্থী ও ${parsed.summary?.teachers || 0} জন শিক্ষকের তথ্য রয়েছে। রিস্টোর করতে চান?`
        : `This backup contains ${parsed.summary?.students || 0} students and ${parsed.summary?.teachers || 0} teachers. Restore now?`
      if (window.confirm(confirmMsg)) {
        restoreLocalStores(parsed.bundle)
        alert(isBn ? 'ডেটা সফলভাবে রিস্টোর হয়েছে! পেজ রিলোড করা হচ্ছে...' : 'Data successfully restored! Reloading...')
        window.location.reload()
      }
    } catch (err: any) {
      alert(err?.message || (isBn ? 'রিস্টোর করতে ত্রুটি ঘটেছে' : 'Restore failed'))
    } finally {
      e.target.value = ''
    }
  }

  const inputClass =
    'w-full py-[0.5625rem] px-[0.6875rem] rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-[inherit] outline-none'
  const labelClass = 'text-[0.6875rem] font-medium text-[var(--text-secondary)] mb-[0.3125rem] block'

  return (
    <div className="bg-[var(--bg-primary)] border border-[var(--border)] rounded-xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
        <div className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <Building2 size={18} className="text-[var(--brand)]" />
          {isBn ? 'প্রতিষ্ঠানের তথ্য' : 'Institution Information'}
          {loadingFromDb && (
            <span
              data-testid="institution-db-syncing"
              className="skeleton inline-block h-4 w-20 rounded-full"
              title={isBn ? 'ডাটাবেজ থেকে লোড হচ্ছে...' : 'Loading from database...'}
            />
          )}
        </div>
        {!editingInst ? (
          canEdit('classes.institution') && (
            <button
              onClick={() => {
                setInstForm(() => ({
                  ...institution,
                  breaks: institution.breaks || [],
                  sessions: institution.sessions?.length ? institution.sessions : ['2025-26'],
                }))
                setEditingInst(true)
              }}
              className="flex items-center gap-[0.3125rem] py-[0.375rem] px-3 rounded-[0.4375rem] bg-[var(--brand-light)] border border-[var(--brand)] text-[var(--brand)] text-xs cursor-pointer font-[inherit]"
            >
              <Edit2 size={13} />
              {isBn ? 'এডিট' : 'Edit'}
            </button>
          )
        ) : (
          <div className="flex gap-[0.375rem]">
            <button
              onClick={() => {
                setEditingInst(false)
                const currentTheme = useAppStore.getState().theme
                const isDark = currentTheme === 'dark' || (currentTheme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
                applyThemeColors(isDark ? institution.darkColors : institution.lightColors)
              }}
              className="py-[0.375rem] px-3 rounded-[0.4375rem] bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] text-xs cursor-pointer font-[inherit]"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            {canEdit('classes.institution') && (
              <button
                onClick={handleSaveInstitution}
                className="flex items-center gap-[0.3125rem] py-[0.375rem] px-3 rounded-[0.4375rem] bg-[var(--brand)] border-none text-white text-xs font-medium cursor-pointer font-[inherit]"
              >
                {saved ? <Check size={13} /> : <Save size={13} />}
                {saved ? (isBn ? 'সেভ হয়েছে' : 'Saved') : isBn ? 'সেভ' : 'Save'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Cloud sync error banner */}
      {saveError && (
        <div className="mx-4 mt-3 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-xs flex items-center gap-2">
          <AlertCircle size={14} className="shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* View Mode - Landing Page Style */}
      {!editingInst && (
        <div>
          {/* Banner */}
          <div className="relative h-48 bg-gradient-to-r from-[var(--brand)] to-[var(--brand-2)] overflow-hidden">
            {viewBanner.hasImage && !viewBanner.loaded && (
              <div className="skeleton absolute inset-0 !rounded-none" aria-hidden="true" />
            )}
            {viewBanner.hasImage && (
              <img
                ref={viewBanner.imgRef}
                src={viewBanner.displaySrc}
                alt="Banner"
                referrerPolicy="no-referrer"
                onLoad={viewBanner.onLoad}
                onError={viewBanner.onError}
                className={`w-full h-full object-cover transition-opacity duration-200 ${viewBanner.loaded ? 'opacity-100' : 'opacity-0'}`}
                style={{
                  objectPosition: `${50 + (institution.bannerPosition?.x || 0)}% ${50 + (institution.bannerPosition?.y || 0)}%`
                }}
              />
            )}
            {!viewBanner.hasImage && (
              <div className="absolute inset-0 flex items-center justify-center opacity-20">
                <Image size={80} className="text-white" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
          </div>

          {/* Profile Section */}
          <div className="relative px-5 pb-6">
            {/* Logo */}
            <div className="absolute -top-14 left-5">
              <div className="relative w-28 h-28 rounded-2xl border-4 border-[var(--bg-primary)] bg-[var(--bg-secondary)] shadow-xl overflow-hidden">
                {viewLogo.hasImage && !viewLogo.loaded && (
                  <div className="skeleton absolute inset-0 !rounded-xl" aria-hidden="true" />
                )}
                {viewLogo.hasImage ? (
                  <img
                    ref={viewLogo.imgRef}
                    src={viewLogo.displaySrc}
                    alt="Logo"
                    referrerPolicy="no-referrer"
                    onLoad={viewLogo.onLoad}
                    onError={viewLogo.onError}
                    className={`w-full h-full object-cover block transition-opacity duration-200 ${viewLogo.loaded ? 'opacity-100' : 'opacity-0'}`}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[var(--brand-light)]">
                    <Building2 size={36} className="text-[var(--brand)]" />
                  </div>
                )}
              </div>
            </div>

            {/* Institution Info */}
            <div className="pt-16">
              <h2 className="text-base font-bold text-[var(--text-primary)] m-0 leading-tight">{institution.name}</h2>
              <p className="text-[0.6875rem] text-[var(--text-muted)] m-0 mt-0.5">{institution.nameBn}</p>
              
              {institution.brandName && (
                <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--brand-light)]">
                  <span className="text-[0.6875rem] font-semibold text-[var(--brand)]">{isBn ? 'ব্র্যান্ড' : 'Brand'}: {institution.brandName}</span>
                </div>
              )}
              
              {institution.motto && (
                <p className="text-[0.6875rem] text-[var(--text-muted)] italic m-0 mt-1.5">
                  "{institution.motto}"{institution.mottoBn ? ` / "${institution.mottoBn}"` : ''}
                </p>
              )}

              {/* Contact Info - Full Width */}
              <div className="mt-4 p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)]">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {institution.phone && (
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-[var(--brand-light)] flex items-center justify-center shrink-0">
                        <Phone size={14} className="text-[var(--brand)]" />
                      </div>
                      <div>
                        <div className="text-[0.625rem] text-[var(--text-muted)]">{isBn ? 'ফোন' : 'Phone'}</div>
                        <div className="text-xs font-semibold text-[var(--text-primary)]">{institution.phone}</div>
                        {institution.eiin && <div className="text-[0.625rem] text-[var(--text-muted)]">EIIN: {institution.eiin}</div>}
                      </div>
                    </div>
                  )}
                  {institution.email && (
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-[var(--brand-light)] flex items-center justify-center shrink-0">
                        <Globe size={14} className="text-[var(--brand)]" />
                      </div>
                      <div>
                        <div className="text-[0.625rem] text-[var(--text-muted)]">{isBn ? 'ইমেইল / ওয়েবসাইট' : 'Email / Website'}</div>
                        <div className="text-xs font-semibold text-[var(--text-primary)]">{institution.email}</div>
                        {institution.website && <div className="text-[0.625rem] text-[var(--text-muted)]">{institution.website}</div>}
                      </div>
                    </div>
                  )}
                  {(institution.address || institution.addressBn) && (
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-[var(--brand-light)] flex items-center justify-center shrink-0">
                        <MapPin size={14} className="text-[var(--brand)]" />
                      </div>
                      <div>
                        <div className="text-[0.625rem] text-[var(--text-muted)]">{isBn ? 'ঠিকানা' : 'Address'}</div>
                        <div className="text-xs font-semibold text-[var(--text-primary)]">
                          {isBn ? (institution.addressBn || institution.address) : (institution.address || institution.addressBn)}
                        </div>
                        {institution.address && institution.addressBn && (
                          <div className="text-[0.625rem] text-[var(--text-muted)]">
                            {isBn ? institution.address : institution.addressBn}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Cards - Full Width */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                {/* Schedule Card */}
                <div className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)]">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-7 h-7 rounded-lg bg-[var(--brand-light)] flex items-center justify-center">
                      <Clock size={12} className="text-[var(--brand)]" />
                    </div>
                    <span className="text-xs font-semibold text-[var(--text-primary)]">{isBn ? 'সময়সূচি' : 'Schedule'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2 rounded-lg bg-[var(--bg-primary)]">
                      <div className="text-[0.625rem] text-[var(--text-muted)] mb-0.5">{isBn ? 'শুরু' : 'Start'}</div>
                      <div className="text-sm font-bold text-[var(--brand)]">{institution.startTime}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[var(--bg-primary)]">
                      <div className="text-[0.625rem] text-[var(--text-muted)] mb-0.5">{isBn ? 'শেষ' : 'End'}</div>
                      <div className="text-sm font-bold text-[var(--brand)]">{institution.endTime}</div>
                    </div>
                    {(institution.breaks || []).map((brk: any) => (
                      <div key={brk.id} className="p-2 rounded-lg bg-[var(--bg-primary)]">
                        <div className="text-[0.625rem] text-[var(--text-muted)] mb-0.5">{brk.label}</div>
                        <div className="text-xs font-bold text-[var(--amber)]">{brk.start} - {brk.end}</div>
                      </div>
                    ))}
                    {(institution.breaks || []).length === 0 && (
                      <div className="col-span-2 text-[0.625rem] text-[var(--text-muted)] italic">{isBn ? 'কোনো বিরতি নেই' : 'No breaks'}</div>
                    )}
                  </div>
                </div>

                {/* Session & Subjects Card */}
                <div className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)]">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-7 h-7 rounded-lg bg-[var(--brand-light)] flex items-center justify-center">
                      <CalendarDays size={12} className="text-[var(--brand)]" />
                    </div>
                    <span className="text-xs font-semibold text-[var(--text-primary)]">{isBn ? 'একাডেমিক সেশন' : 'Academic Session'}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--bg-primary)] mb-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-base font-bold text-[var(--brand)]">{institution.currentSession}</span>
                        <span className="text-[0.625rem] text-[var(--text-muted)]">({isBn ? 'বর্তমান' : 'Current'})</span>
                      </div>
                      <div className="text-[0.625rem] text-[var(--text-muted)]">
                        {institution.sessions.length} {isBn ? 'টি সেশন সংরক্ষিত' : 'sessions saved'}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-[var(--border)]">
                      {institution.sessions.map((s: string) => (
                        <span
                          key={s}
                          className={`inline-flex items-center gap-1 text-[0.625rem] py-0.5 px-2 rounded font-[inherit] transition-all ${
                            s === institution.currentSession
                              ? 'bg-[var(--brand)] text-white font-semibold shadow-xs'
                              : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border)] hover:border-[var(--brand)] hover:text-[var(--brand)]'
                          }`}
                        >
                          <span
                            onClick={() => {
                              switchSession(s)
                              setInstForm((p: any) => ({ ...p, currentSession: s }))
                            }}
                            className="cursor-pointer"
                          >
                            {s}
                          </span>
                          {canEdit('classes.institution') && institution.sessions.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                if (
                                  confirm(
                                    isBn
                                      ? `"${s}" সেশন মুছে ফেলতে চান? এই সেশনের সব ক্লাস ও রুটিন মুছে যাবে।`
                                      : `Delete session "${s}"? All classes and routines for this session will be removed.`
                                  )
                                ) {
                                  removeSession(s)
                                  setInstForm((p: any) => {
                                    const newSessions = (p.sessions || []).filter((x: string) => x !== s)
                                    const newCurrent = p.currentSession === s ? newSessions[0] || '' : p.currentSession
                                    return { ...p, sessions: newSessions, currentSession: newCurrent }
                                  })
                                }
                              }}
                              className={`p-0 rounded-full border-none cursor-pointer flex items-center justify-center w-[0.75rem] h-[0.75rem] transition-all ${
                                s === institution.currentSession ? 'bg-white/30 text-white hover:bg-white/50' : 'text-[var(--text-muted)] hover:text-[var(--red)]'
                              }`}
                              title={isBn ? 'সেশন মুছুন' : 'Delete session'}
                            >
                              <X size={8} />
                            </button>
                          )}
                        </span>
                      ))}

                      {canEdit('classes.institution') && (
                        !showQuickAdd ? (
                          <button
                            type="button"
                            onClick={() => setShowQuickAdd(true)}
                            className="text-[0.625rem] py-0.5 px-2 rounded cursor-pointer font-[inherit] transition-all bg-[var(--surface)] text-[var(--brand)] border border-dashed border-[var(--brand)] hover:bg-[var(--brand)] hover:text-white flex items-center gap-1"
                            title={isBn ? 'নতুন সেশন যোগ করুন' : 'Add New Session'}
                          >
                            <Plus size={10} />
                            {isBn ? 'নতুন সেশন' : 'New Session'}
                          </button>
                        ) : (
                          <div className="flex items-center gap-1 w-full mt-1.5 bg-[var(--bg-secondary)] p-1.5 rounded-lg border border-[var(--border)]">
                            <input
                              value={quickSessionInput}
                              onChange={(e) => setQuickSessionInput(e.target.value)}
                              placeholder="e.g. 2026-27"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  const val = quickSessionInput.trim()
                                  if (val && !institution.sessions.includes(val)) {
                                    addSession(val)
                                    switchSession(val)
                                    setInstForm((p: any) => ({
                                      ...p,
                                      sessions: Array.from(new Set([...(p.sessions || []), val])),
                                      currentSession: val,
                                    }))
                                    setQuickSessionInput('')
                                    setShowQuickAdd(false)
                                  }
                                }
                              }}
                              className="flex-1 min-w-[7rem] px-2 py-1 rounded border border-[var(--border)] bg-[var(--bg-primary)] text-[0.6875rem] text-[var(--text-primary)] outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const val = quickSessionInput.trim()
                                if (val && !institution.sessions.includes(val)) {
                                  addSession(val)
                                  switchSession(val)
                                  setInstForm((p: any) => ({
                                    ...p,
                                    sessions: Array.from(new Set([...(p.sessions || []), val])),
                                    currentSession: val,
                                  }))
                                  setQuickSessionInput('')
                                  setShowQuickAdd(false)
                                }
                              }}
                              disabled={!quickSessionInput.trim() || institution.sessions.includes(quickSessionInput.trim())}
                              className="px-2.5 py-1 rounded bg-[var(--brand)] text-white text-[0.625rem] font-semibold border-none cursor-pointer disabled:opacity-50"
                            >
                              {isBn ? 'যোগ ও পরিবর্তন' : 'Add & Switch'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowQuickAdd(false)}
                              className="px-2 py-1 rounded bg-[var(--bg-primary)] text-[var(--text-muted)] text-[0.625rem] border border-[var(--border)] cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                  {(institution.subjects || []).length > 0 && (
                    <div>
                      <div className="text-[0.625rem] text-[var(--text-muted)] mb-1.5">{isBn ? 'প্রধান বিষয়' : 'Main Subjects'}</div>
                      <div className="flex flex-wrap gap-1">
                        {institution.subjects.map((s: string, i: number) => (
                          <span key={i} className="text-[0.625rem] px-2 py-0.5 rounded-full bg-[var(--brand-light)] text-[var(--brand)] font-medium">{s}</span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Storage Architecture & Data Backup Card */}
              <div className="mt-3 p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[var(--brand-light)] flex items-center justify-center shrink-0">
                      <HardDrive size={16} className="text-[var(--brand)]" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {isBn ? 'স্টোরেজ ও ব্যাকআপ আর্কিটেকচার' : 'Storage & Backup Architecture'}
                      </div>
                      <div className="text-[0.6875rem] text-[var(--text-muted)]">
                        {isBn ? 'ডেটা সংরক্ষণ ও সুরক্ষার বর্তমান অবস্থা' : 'Current data storage and safety state'}
                      </div>
                    </div>
                  </div>

                  {/* Mode Badge */}
                  <div>
                    {institution.storageMode === 'local_computer' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-500 border border-amber-500/30">
                        <Laptop size={13} />
                        {isBn ? 'লোকাল কম্পিউটার (অফলাইন)' : 'Local Computer (Offline)'}
                      </span>
                    ) : institution.storageMode === 'local_server' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-indigo-500/10 text-indigo-400 border border-indigo-500/30">
                        <Server size={13} />
                        {isBn ? 'কাস্টম সার্ভার' : 'Custom Server'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        <Cloud size={13} />
                        {isBn ? 'সমন্বয় ক্লাউড প্রোভাইডার' : 'SOMONNOY Cloud Provider'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Local Computer Notice */}
                {institution.storageMode === 'local_computer' && (
                  <div className="mt-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs flex items-start gap-2">
                    <AlertCircle size={16} className="shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">{isBn ? 'ক্লাউড ডাটাবেজ স্টপ মোড সক্রিয়:' : 'Cloud Database Stop Active:'}</span>{' '}
                      {isBn
                        ? 'আপনার প্রতিষ্ঠানের সমস্ত তথ্য (শিক্ষক, শিক্ষার্থী, ফিস ইত্যাদি) শুধুমাত্র এই ডিভাইসে সংরক্ষিত। ক্লাউড ডাটাবেজ সংযোগ সম্পূর্ণ বন্ধ রয়েছে। কোনো কারণে ব্রাউজার ডেটা মুছে গেলে যেন ডেটা উদ্ধার করা যায়, সেজন্য নিয়মিত টেলিগ্রামে ব্যাকআপ পাঠিয়ে রাখুন।'
                        : 'All institution data is stored exclusively on this local device. Cloud database mutations are halted. To prevent loss if browser cache is cleared, send frequent Telegram backups.'}
                    </div>
                  </div>
                )}

                {/* Backup Actions */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={backupLoading}
                    onClick={handleQuickTelegramBackup}
                    className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg bg-[var(--brand)] text-white text-xs font-medium cursor-pointer hover:opacity-90 disabled:opacity-50 transition-all"
                  >
                    {backupLoading ? <RefreshCw size={13} className="animate-spin" /> : <Send size={13} />}
                    {isBn ? 'টেলিগ্রামে ব্যাকআপ পাঠান' : 'Send Telegram Backup'}
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadLocalBackup(undefined, institution.name)}
                    className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)] text-[var(--text-primary)] text-xs font-medium cursor-pointer hover:bg-[var(--bg-secondary)] transition-all"
                  >
                    <Download size={13} />
                    {isBn ? 'লোকাল ব্যাকআপ ডাউনলোড' : 'Download Local Backup'}
                  </button>

                  <button
                    type="button"
                    onClick={() => restoreFileRef.current?.click()}
                    className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)] text-[var(--text-primary)] text-xs font-medium cursor-pointer hover:bg-[var(--bg-secondary)] transition-all"
                  >
                    <Upload size={13} />
                    {isBn ? 'ব্যাকআপ থেকে রিস্টোর' : 'Restore from Backup'}
                  </button>
                  <input
                    ref={restoreFileRef}
                    type="file"
                    accept=".zip,.json"
                    className="hidden"
                    onChange={handleRestoreFile}
                  />
                </div>

                {/* Status Notice */}
                {backupNotice && (
                  <div
                    className={`mt-2.5 p-2 rounded-lg text-xs flex items-center gap-2 ${
                      backupNotice.type === 'success'
                        ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                        : 'bg-red-500/10 text-red-500 border border-red-500/20'
                    }`}
                  >
                    {backupNotice.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                    <span>{backupNotice.text}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Mode */}
      {editingInst && (
        <>
          {/* Banner Upload with Drag Positioning */}
          <BannerPositionEditor
            banner={instForm.banner}
            slug={instSlug}
            position={instForm.bannerPosition || { x: 0, y: 0 }}
            onPositionChange={(pos) => setInstForm((p: any) => ({ ...p, bannerPosition: pos }))}
            onUpload={(dataUrl) => setInstForm((p: any) => ({ ...p, banner: dataUrl, bannerPosition: { x: 0, y: 0 } }))}
            onRemove={() => setInstForm((p: any) => ({ ...p, banner: '', bannerPosition: { x: 0, y: 0 } }))}
            isBn={isBn}
          />

          {/* Logo Upload */}
          <div className="relative px-4">
            <div className="absolute -top-10 left-4">
              <div className="relative">
                <div className="relative w-20 h-20 rounded-xl border-4 border-[var(--bg-primary)] bg-[var(--bg-secondary)] shadow-lg overflow-hidden">
                  {editLogo.hasImage && !editLogo.loaded && (
                    <div className="skeleton absolute inset-0 !rounded-lg" aria-hidden="true" />
                  )}
                  {editLogo.hasImage ? (
                    <img
                      ref={editLogo.imgRef}
                      src={editLogo.displaySrc}
                      alt="Logo"
                      referrerPolicy="no-referrer"
                      onLoad={editLogo.onLoad}
                      onError={editLogo.onError}
                      className={`w-full h-full object-cover block transition-opacity duration-200 ${editLogo.loaded ? 'opacity-100' : 'opacity-0'}`}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-[var(--brand-light)]">
                      <Building2 size={28} className="text-[var(--brand)]" />
                    </div>
                  )}
                </div>
                <div className="absolute -bottom-1 -right-1 flex items-center gap-1">
                  <label className="p-1.5 rounded-full bg-[var(--brand)] text-white cursor-pointer hover:scale-110 transition-transform">
                    <Camera size={12} />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        e.target.value = ''
                        if (!file) return
                        const result = await compressImageWithinLimit(file, { maxDim: 512 })
                        if (!result.ok) {
                          alert(result.reason === 'too-large' ? imageTooLargeMessage(isBn) : (isBn ? 'ছবি লোড করতে সমস্যা' : 'Error loading image'))
                          return
                        }
                        setInstForm((p: any) => ({ ...p, logo: result.dataUrl }))
                      }}
                    />
                  </label>
                  {instForm.logo && (
                    <button
                      type="button"
                      onClick={() => setInstForm((p: any) => ({ ...p, logo: '' }))}
                      className="p-1.5 rounded-full bg-red-500 text-white cursor-pointer hover:scale-110 transition-transform"
                      title={isBn ? 'লোগো মুছুন' : 'Remove logo'}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Form Fields */}
          <div className="px-4 pt-14 pb-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>{isBn ? 'প্রতিষ্ঠানের নাম (ইং)' : 'Name (EN)'}</label>
                <input
                  value={instForm.name}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, name: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'প্রতিষ্ঠানের নাম (বাং)' : 'Name (BN)'}</label>
                <input
                  value={instForm.nameBn}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, nameBn: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'ব্র্যান্ড নাম' : 'Brand Name'}</label>
                <input
                  value={instForm.brandName || ''}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, brandName: e.target.value }))}
                  className={inputClass}
                  placeholder="SOMONNOY"
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'ফোন' : 'Phone'}</label>
                <input
                  value={instForm.phone}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, phone: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Email</label>
                <input
                  value={instForm.email}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, email: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'ওয়েবসাইট' : 'Website'}</label>
                <input
                  value={instForm.website}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, website: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'মোটো' : 'Motto'}</label>
                <input
                  value={instForm.motto}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, motto: e.target.value }))}
                  className={inputClass}
                  placeholder={isBn ? 'শিক্ষার আলো ছড়িয়ে দিন' : 'Light of Knowledge'}
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'মোটো (বাং)' : 'Motto (BN)'}</label>
                <input
                  value={instForm.mottoBn}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, mottoBn: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>EIIN</label>
                <input
                  value={instForm.eiin}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, eiin: e.target.value }))}
                  className={inputClass}
                  placeholder="123456"
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'প্রধান বিষয়সমূহ (কমা দিয়ে আলাদা করুন)' : 'Main Subjects (comma separated)'}</label>
                <input
                  value={(instForm.subjects || []).join(', ')}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, subjects: e.target.value.split(',').map((s: string) => s.trim()).filter(Boolean) }))}
                  className={inputClass}
                  placeholder={isBn ? 'বাংলা, ইংরেজি, গণিত' : 'Bangla, English, Mathematics'}
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'ঠিকানা (ইং)' : 'Address (EN)'}</label>
                <input
                  value={instForm.address || ''}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, address: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'ঠিকানা (বাং)' : 'Address (BN)'}</label>
                <input
                  value={instForm.addressBn || ''}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, addressBn: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'ক্লাস শুরুর সময়' : 'Class Start Time'}</label>
                <input
                  type="time"
                  value={instForm.startTime}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, startTime: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{isBn ? 'ক্লাস শেষের সময়' : 'Class End Time'}</label>
                <input
                  type="time"
                  value={instForm.endTime}
                  onChange={(e) => setInstForm((p: any) => ({ ...p, endTime: e.target.value }))}
                  className={inputClass}
                />
              </div>
            </div>

            {/* Session/Year */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-[0.6875rem] font-medium text-[var(--text-secondary)] m-0">
                  {isBn ? 'একাডেমিক সেশন' : 'Academic Session'}
                </label>
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <select
                    value={instForm.currentSession}
                    onChange={(e) => {
                      const val = e.target.value
                      setInstForm((p: any) => ({ ...p, currentSession: val }))
                      switchSession(val)
                    }}
                    className="flex-1 py-[0.5625rem] px-[0.6875rem] rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-[inherit] outline-none"
                  >
                    {instForm.sessions.map((s: string) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    value={newSessionInput}
                    onChange={(e) => setNewSessionInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        const val = newSessionInput.trim()
                        if (val && !instForm.sessions.includes(val)) {
                          setInstForm((p: any) => ({ ...p, sessions: [...p.sessions, val].sort(), currentSession: val }))
                          setNewSessionInput('')
                          addSession(val)
                          switchSession(val)
                        }
                      }
                    }}
                    className="flex-1 py-[0.5625rem] px-[0.6875rem] rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.8125rem] font-[inherit] outline-none focus:border-[var(--brand)]"
                    placeholder={isBn ? 'নতুন সেশন যোগ করুন (Enter চাপুন)' : 'Add new session (press Enter)'}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = newSessionInput.trim()
                      if (val && !instForm.sessions.includes(val)) {
                        setInstForm((p: any) => ({ ...p, sessions: [...p.sessions, val].sort(), currentSession: val }))
                        setNewSessionInput('')
                        addSession(val)
                        switchSession(val)
                      }
                    }}
                    disabled={!newSessionInput.trim() || instForm.sessions.includes(newSessionInput.trim())}
                    className="py-[0.5625rem] px-3 rounded-lg bg-[var(--brand)] border-none text-white text-[0.75rem] font-medium cursor-pointer font-[inherit] shrink-0 disabled:opacity-50"
                  >
                    <Plus size={14} />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {instForm.sessions.map((s: string) => (
                    <span
                      key={s}
                      className={`inline-flex items-center gap-1 text-[0.6875rem] py-1 px-2.5 rounded-md font-medium transition-all ${instForm.currentSession === s ? 'bg-[var(--brand)] text-white' : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border)]'}`}
                    >
                      <span
                        className="cursor-pointer"
                        onClick={() => {
                          setInstForm((p: any) => ({ ...p, currentSession: s }))
                          switchSession(s)
                        }}
                      >
                        {s}
                      </span>
                      {instForm.sessions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              confirm(
                                isBn
                                  ? `"${s}" সেশন মুছে ফেলতে চান? এই সেশনের সব ক্লাস ও রুটিন মুছে যাবে।`
                                  : `Delete session "${s}"? All classes and routines for this session will be removed.`
                              )
                            ) {
                              removeSession(s)
                              setInstForm((p: any) => {
                                const newSessions = p.sessions.filter((x: string) => x !== s)
                                const newCurrent = p.currentSession === s ? newSessions[0] || '' : p.currentSession
                                return { ...p, sessions: newSessions, currentSession: newCurrent }
                              })
                            }
                          }}
                          className={`p-0 rounded-full border-none cursor-pointer flex items-center justify-center w-[0.875rem] h-[0.875rem] transition-all ${instForm.currentSession === s ? 'bg-white/30 text-white hover:bg-white/50' : 'bg-[var(--red-light)] text-[var(--red)] hover:bg-[var(--red)] hover:text-white'}`}
                        >
                          <X size={9} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Break Times */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-[1.75rem] h-[1.75rem] rounded-[0.4375rem] bg-[var(--amber-light)] flex items-center justify-center">
                    <Clock size={14} className="text-[var(--amber)]" />
                  </div>
                  <div>
                    <div className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                      {isBn ? 'বিরতির সময়' : 'Break Times'}
                    </div>
                    <div className="text-[0.625rem] text-[var(--text-muted)]">
                      {instForm.breaks.length} {isBn ? 'টি বিরতি সেট করা আছে' : 'breaks configured'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setInstForm((p: any) => ({
                      ...p,
                      breaks: [
                        ...p.breaks,
                        {
                          id: `BRK-${Date.now()}`,
                          label: `${isBn ? 'বিরতি' : 'Break'} ${p.breaks.length + 1}`,
                          start: '12:00',
                          end: '12:30',
                        },
                      ],
                    }))
                  }
                  className="flex items-center gap-[0.3125rem] py-[0.375rem] px-3 rounded-[0.4375rem] bg-[var(--green-light)] border border-[var(--green)] text-[var(--green)] text-[0.6875rem] font-medium cursor-pointer font-[inherit]"
                >
                  <Plus size={12} />
                  {isBn ? 'বিরতি যোগ' : 'Add Break'}
                </button>
              </div>

              {instForm.breaks.length === 0 ? (
                <div className="p-4 text-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg-secondary)]">
                  <Clock size={24} className="mx-auto mb-2 text-[var(--text-muted)] opacity-40" />
                  <p className="text-[0.75rem] text-[var(--text-muted)] m-0">
                    {isBn ? 'কোনো বিরতি সেট করা হয়নি।' : 'No breaks configured.'}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {instForm.breaks.map((brk: any, i: number) => (
                    <div
                      key={brk.id}
                      className="flex items-center gap-2 p-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)]"
                    >
                      <div className="w-6 h-6 rounded bg-[var(--amber-light)] flex items-center justify-center shrink-0">
                        <span className="text-[0.625rem] font-bold text-[var(--amber)]">B{i + 1}</span>
                      </div>
                      <input
                        value={brk.label}
                        onChange={(e) => {
                          const breaks = [...instForm.breaks]
                          breaks[i] = { ...brk, label: e.target.value }
                          setInstForm((p: any) => ({ ...p, breaks }))
                        }}
                        className="w-20 py-1 px-2 rounded border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.75rem] font-medium outline-none"
                        placeholder={isBn ? 'নাম' : 'Label'}
                      />
                      <input
                        type="time"
                        value={brk.start}
                        onChange={(e) => {
                          const breaks = [...instForm.breaks]
                          breaks[i] = { ...brk, start: e.target.value }
                          setInstForm((p: any) => ({ ...p, breaks }))
                        }}
                        className="py-1 px-2 rounded border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.75rem] outline-none"
                      />
                      <span className="text-xs text-[var(--text-muted)]">→</span>
                      <input
                        type="time"
                        value={brk.end}
                        onChange={(e) => {
                          const breaks = [...instForm.breaks]
                          breaks[i] = { ...brk, end: e.target.value }
                          setInstForm((p: any) => ({ ...p, breaks }))
                        }}
                        className="py-1 px-2 rounded border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.75rem] outline-none"
                      />
                      <span className="text-[0.625rem] text-[var(--amber)] font-medium bg-[var(--amber-light)] py-0.5 px-1.5 rounded ml-auto">
                        {(() => {
                          const [sh, sm] = brk.start.split(':').map(Number)
                          const [eh, em] = brk.end.split(':').map(Number)
                          return eh * 60 + em - (sh * 60 + sm)
                        })()} {isBn ? 'মিনিট' : 'min'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInstForm((p: any) => ({ ...p, breaks: p.breaks.filter((b: any) => b.id !== brk.id) }))}
                        className="p-1 rounded bg-[var(--red-light)] border border-[var(--red)] cursor-pointer text-[var(--red)]"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Storage Architecture Settings */}
            <div className="border border-[var(--border)] rounded-lg overflow-hidden p-3 bg-[var(--bg-secondary)]">
              <div className="flex items-center gap-2 mb-2">
                <HardDrive size={15} className="text-[var(--brand)]" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {isBn ? 'স্টোরেজ আর্কিটেকচার নির্বাচন' : 'Storage Architecture Selection'}
                </span>
              </div>
              <p className="text-[0.6875rem] text-[var(--text-muted)] mb-3">
                {isBn
                  ? 'আপনার প্রতিষ্ঠান কোন সার্ভার বা ডিভাইসে ডেটা জমা রাখবে তা নির্ধারণ করুন।'
                  : 'Select where your institution records and media should be stored.'}
              </p>

              {isSuperAdminAccount() && (
                <div className="mb-3 p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[0.6875rem] flex items-center gap-2">
                  <Lock size={13} className="shrink-0" />
                  <span>
                    {isBn
                      ? 'সুপার অ্যাডমিন অ্যাকাউন্ট প্রোভাইডার ক্লাউড ইনফ্রাস্ট্রাকচারে স্থায়ীভাবে লক করা।'
                      : 'Super Admin account is permanently locked to Provider Cloud.'}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Option 1: Cloud */}
                {(() => {
                  const isCloudLocked =
                    (instForm.storageMode && instForm.storageMode !== 'cloud' && !canSwitchToCloud(instForm.storageMode)) ||
                    (!instForm.storageMode && institution?.storageMode && institution.storageMode !== 'cloud' && !canSwitchToCloud(institution.storageMode))

                  return (
                    <div
                      onClick={() => {
                        if (isCloudLocked) {
                          setSwitchModalDirection('to_cloud')
                          setShowCloudPermissionModal(true)
                          return
                        }
                        setInstForm((p: any) => ({ ...p, storageMode: 'cloud' }))
                      }}
                      className={`p-3 rounded-lg border cursor-pointer transition-all ${
                        (!instForm.storageMode || instForm.storageMode === 'cloud')
                          ? 'border-[var(--brand)] bg-[var(--brand-light)]'
                          : 'border-[var(--border)] bg-[var(--bg-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2">
                          <Cloud size={16} className={(!instForm.storageMode || instForm.storageMode === 'cloud') ? 'text-[var(--brand)]' : 'text-[var(--text-secondary)]'} />
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {isBn ? 'সমন্বয় ক্লাউড' : 'SOMONNOY Cloud'}
                          </span>
                        </div>
                        {isCloudLocked && (
                          <span className="text-[0.625rem] text-amber-500 flex items-center gap-1 font-semibold">
                            <Lock size={10} /> {isBn ? 'অনুমতি প্রয়োজন' : 'Permission Required'}
                          </span>
                        )}
                      </div>
                      <p className="text-[0.625rem] text-[var(--text-muted)] m-0">
                        {isBn ? 'প্রোভাইডার ক্লাউড ডাটাবেজ ও ক্লাউডফ্লেয়ার R2 স্টোরেজ (ডিফল্ট)' : 'Provider managed PostgreSQL + Cloudflare R2'}
                      </p>
                    </div>
                  )
                })()}

                {/* Option 2: Local Computer */}
                {(() => {
                  const activeMode = instForm.storageMode || institution?.storageMode || 'cloud'
                  const isLocalLocked = activeMode !== 'local_computer' && !canSwitchToLocalPc(activeMode)
                  return (
                    <div
                      onClick={() => {
                        if (isSuperAdminAccount()) return
                        if (isLocalLocked) {
                          setSwitchModalDirection('to_local')
                          setShowCloudPermissionModal(true)
                          return
                        }
                        setInstForm((p: any) => ({ ...p, storageMode: 'local_computer' }))
                      }}
                      className={`p-3 rounded-lg border transition-all ${
                        isSuperAdminAccount()
                          ? 'border-[var(--border)] bg-[var(--bg-primary)] opacity-50 cursor-not-allowed'
                          : instForm.storageMode === 'local_computer'
                            ? 'border-amber-500 bg-amber-500/10 cursor-pointer'
                            : 'border-[var(--border)] bg-[var(--bg-primary)] hover:border-[var(--border-strong)] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2">
                          <Laptop size={16} className={instForm.storageMode === 'local_computer' ? 'text-amber-500' : 'text-[var(--text-secondary)]'} />
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {isBn ? 'লোকাল কম্পিউটার' : 'Local Computer'}
                          </span>
                        </div>
                        {isSuperAdminAccount() ? (
                          <span className="text-[0.625rem] text-amber-500 flex items-center gap-1 font-semibold">
                            <Lock size={10} /> {isBn ? 'লকড' : 'Locked'}
                          </span>
                        ) : isLocalLocked ? (
                          <span className="text-[0.625rem] text-amber-500 flex items-center gap-1 font-semibold">
                            <Lock size={10} /> {isBn ? 'অনুমতি প্রয়োজন' : 'Permission Required'}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[0.625rem] text-[var(--text-muted)] m-0">
                        {isBn ? 'সব ডেটা কেবল এই কম্পিউটারে জমা হবে, ক্লাউড ডাটাবেজ বন্ধ থাকবে।' : 'Store all data locally on PC; stop cloud DB mutations.'}
                      </p>
                    </div>
                  )
                })()}

                {/* Option 3: Custom Server */}
                <div
                  onClick={() => {
                    if (!isSuperAdminAccount()) {
                      setInstForm((p: any) => ({ ...p, storageMode: 'local_server' }))
                    }
                  }}
                  className={`p-3 rounded-lg border transition-all ${
                    isSuperAdminAccount()
                      ? 'border-[var(--border)] bg-[var(--bg-primary)] opacity-50 cursor-not-allowed'
                      : instForm.storageMode === 'local_server'
                      ? 'border-indigo-500 bg-indigo-500/10 cursor-pointer'
                      : 'border-[var(--border)] bg-[var(--bg-primary)] hover:border-[var(--border-strong)] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      <Server size={16} className={instForm.storageMode === 'local_server' ? 'text-indigo-500' : 'text-[var(--text-secondary)]'} />
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {isBn ? 'কাস্টম সার্ভার' : 'Custom Server'}
                      </span>
                    </div>
                    {isSuperAdminAccount() && (
                      <span className="text-[0.625rem] text-amber-500 flex items-center gap-1 font-semibold">
                        <Lock size={10} /> {isBn ? 'লকড' : 'Locked'}
                      </span>
                    )}
                  </div>
                  <p className="text-[0.625rem] text-[var(--text-muted)] m-0">
                    {isBn ? 'আপনার নিজস্ব VPS বা সেলফ-হোস্টেড API সার্ভার' : 'Self-hosted VPS API endpoint'}
                  </p>
                </div>
              </div>

              {instForm.storageMode === 'local_computer' && (
                <div className="mt-3 p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-[0.6875rem] flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <div>
                    <strong>{isBn ? 'মনোযোগ দিন:' : 'Important:'}</strong>{' '}
                    {isBn
                      ? 'লোকাল কম্পিউটার নির্বাচন করলে প্রোভাইডার ক্লাউড ডাটাবেজে কোনো ডেটা সিঙ্ক হবে না। ডেটা সুরক্ষিত রাখতে নিয়মিত টেলিগ্রাম ব্যাকআপ নিন।'
                      : 'In Local Computer mode, cloud database writes are completely stopped. Make sure to take regular Telegram backups to recover if local files are lost.'}
                  </div>
                </div>
              )}

              {instForm.storageMode === 'local_server' && (
                <div className="mt-3">
                  <label className={labelClass}>{isBn ? 'সার্ভার URL' : 'Server API URL'}</label>
                  <input
                    value={instForm.serverUrl || ''}
                    onChange={(e) => setInstForm((p: any) => ({ ...p, serverUrl: e.target.value }))}
                    className={inputClass}
                    placeholder="https://api.myschool.edu.bd"
                  />
                </div>
              )}
            </div>

            {/* Color Settings */}
            <div className="border border-[var(--border)] rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-[var(--bg-secondary)] border-b border-[var(--border)]">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {isBn ? 'থিম রঙ' : 'Theme Colors'}
                </div>
                <div className="text-[0.625rem] text-[var(--text-muted)] mt-0.5">
                  {isBn ? 'লাইট ও ডার্ক মোডের জন্য আলাদাভাবে রঙ সেট করুন' : 'Set colors separately for Light and Dark mode'}
                </div>
              </div>
              <div className="divide-y divide-[var(--border)]">
                <div>
                  <button
                    onClick={() => setExpandedMode(expandedMode === 'light' ? null : 'light')}
                    className="w-full flex items-center justify-between px-4 py-3 hover:bg-[var(--bg-secondary)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-3 h-3 rounded-full bg-yellow-400 border border-yellow-500"></span>
                      <span className="text-sm font-medium text-[var(--text-primary)]">
                        {isBn ? 'লাইট মোড' : 'Light Mode'}
                      </span>
                    </div>
                    <span className="text-[var(--text-muted)] text-xs">
                      {expandedMode === 'light' ? '▾' : '▸'}
                    </span>
                  </button>
                  {expandedMode === 'light' && (
                    <div className="px-3 pb-3">
                      <ColorSettings
                        colors={instForm.lightColors || defaultThemeColors}
                        onChange={(c) => setInstForm((p: any) => ({ ...p, lightColors: c }))}
                        isBn={isBn}
                      />
                    </div>
                  )}
                </div>
                <div>
                  <button
                    onClick={() => setExpandedMode(expandedMode === 'dark' ? null : 'dark')}
                    className="w-full flex items-center justify-between px-4 py-3 hover:bg-[var(--bg-secondary)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-3 h-3 rounded-full bg-gray-800 border border-gray-600"></span>
                      <span className="text-sm font-medium text-[var(--text-primary)]">
                        {isBn ? 'ডার্ক মোড' : 'Dark Mode'}
                      </span>
                    </div>
                    <span className="text-[var(--text-muted)] text-xs">
                      {expandedMode === 'dark' ? '▾' : '▸'}
                    </span>
                  </button>
                  {expandedMode === 'dark' && (
                    <div className="px-3 pb-3">
                      <ColorSettings
                        colors={instForm.darkColors || defaultThemeColorsDark}
                        onChange={(c) => setInstForm((p: any) => ({ ...p, darkColors: c }))}
                        isBn={isBn}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      <CloudPermissionModal
        isOpen={showCloudPermissionModal}
        onClose={() => setShowCloudPermissionModal(false)}
        isBn={isBn}
        schoolName={instForm?.name || institution?.name}
        direction={switchModalDirection}
      />
    </div>
  )
})