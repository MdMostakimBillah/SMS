import { useEffect, useMemo, useState } from 'react'
import { Cloud, HardDrive, Search, Star, Trash2, X } from 'lucide-react'
import { SettingsPanel } from '../components/SettingsPanel'
import { useAppStore } from '@/store/appStore'
import { useAuth } from '@/contexts/AuthContext'
import { usePermission } from '@/hooks/usePermission'
import { useSubdomain } from '@/hooks/useSubdomain'
import { getNavBase, getSuperAdminViewNavBase } from '@/lib/navUtils'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { useLocation } from 'react-router-dom'
import {
  ALL_INSTITUTION_PAGES,
  SUPER_ADMIN_CATALOG_PAGES,
  resolveCatalogPath,
} from '@/lib/navCatalog'
import {
  getBookmarkSyncStatus,
  subscribeBookmarkSyncStatus,
  syncBookmarksWithServerAndLocal,
  type BookmarkSyncState,
} from '@/lib/bookmarkSync'
import {
  LayoutDashboard, School, GraduationCap, Users, Briefcase,
  CalendarCheck, ClipboardList, BookOpen, FileText, Video,
  Landmark, Wallet, ShoppingBag, Receipt,
  Library, Bus, Building2,
  MessageCircle, Megaphone, Bell,
  Home, User,
  BarChart2, FileBarChart,
  Settings, Crown,
  UserPlus, UserPen, TableProperties, IdCard, ArrowUpCircle,
  Layers, Zap, TrendingUp, Gift, Award, Calculator, HandCoins,
  Fingerprint, Radio, PlayCircle,
  Edit2, Calendar, Lock, KeyRound, MessageSquare, Database, Globe, CreditCard,
  type LucideIcon,
} from 'lucide-react'

interface Props {
  isBn: boolean
  onBack: () => void
}

const iconMap: Record<string, LucideIcon> = {
  'layout-dashboard': LayoutDashboard,
  school: School,
  'graduation-cap': GraduationCap,
  users: Users,
  briefcase: Briefcase,
  'calendar-check': CalendarCheck,
  'clipboard-list': ClipboardList,
  'book-open': BookOpen,
  'file-text': FileText,
  video: Video,
  landmark: Landmark,
  wallet: Wallet,
  'shopping-bag': ShoppingBag,
  receipt: Receipt,
  library: Library,
  bus: Bus,
  'building-2': Building2,
  'message-circle': MessageCircle,
  megaphone: Megaphone,
  bell: Bell,
  home: Home,
  user: User,
  'bar-chart-2': BarChart2,
  'file-bar-chart': FileBarChart,
  settings: Settings,
  crown: Crown,
  'user-plus': UserPlus,
  'user-pen': UserPen,
  'table-properties': TableProperties,
  'id-card': IdCard,
  'arrow-up-circle': ArrowUpCircle,
  layers: Layers,
  zap: Zap,
  'trending-up': TrendingUp,
  gift: Gift,
  award: Award,
  calculator: Calculator,
  'hand-coins': HandCoins,
  fingerprint: Fingerprint,
  radio: Radio,
  'play-circle': PlayCircle,
  edit: Edit2,
  calendar: Calendar,
  star: Star,
  lock: Lock,
  'key-round': KeyRound,
  'message-square': MessageSquare,
  database: Database,
  globe: Globe,
  'credit-card': CreditCard,
}

export function BookmarkSettingsPanel({ isBn, onBack }: Props) {
  const { user } = useAuth()
  const { canRead } = usePermission()
  const { resolved } = useSubdomain()
  const viewingInstitutionId = useSuperAdminStore((s) => s.viewingInstitutionId)
  const location = useLocation()
  const bookmarks = useAppStore((s) => s.bookmarks)
  const toggleBookmark = useAppStore((s) => s.toggleBookmark)
  const clearBookmarks = useAppStore((s) => s.clearBookmarks)

  const [search, setSearch] = useState('')
  const [syncStatus, setSyncStatus] = useState<BookmarkSyncState>(() => getBookmarkSyncStatus())

  useEffect(() => subscribeBookmarkSyncStatus(setSyncStatus), [])

  useEffect(() => {
    void syncBookmarksWithServerAndLocal()
  }, [])

  const isSuperAdmin = user?.role === 'super_admin'
  const isViewing = isSuperAdmin && !!viewingInstitutionId
  const viewingRole = isViewing ? (location.pathname.split('/')[3] || 'admin') : undefined

  const navBase = isViewing
    ? getSuperAdminViewNavBase(user, viewingRole)
    : isSuperAdmin
      ? '/super-admin/admin'
      : getNavBase(user, resolved)

  const catalogPages = useMemo(() => {
    const instPages = ALL_INSTITUTION_PAGES.filter((p) => {
      if (!p.permKey || isSuperAdmin) return true
      return canRead(p.permKey)
    })
    const saPages = isSuperAdmin && !isViewing ? SUPER_ADMIN_CATALOG_PAGES : []
    return [...saPages, ...instPages]
  }, [canRead, isSuperAdmin, isViewing])

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return catalogPages
    return catalogPages.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.titleBn.toLowerCase().includes(q) ||
        p.path.toLowerCase().includes(q)
    )
  }, [catalogPages, search])

  const bookmarkCount = bookmarks.length

  return (
    <SettingsPanel title="Bookmarks" titleBn="বুকমার্ক" isBn={isBn} onBack={onBack}>
      <div className="space-y-4">
        <p className="text-[0.8125rem] text-[var(--text-secondary)]">
          {isBn
            ? 'যেকোনো পৃষ্ঠা বা উপ-পৃষ্ঠা বুকমার্ক করুন। সব বুকমার্ক স্বয়ংক্রিয়ভাবে প্রতিষ্ঠানের ডাটাবেজ এবং লোকাল পিসি স্টোরেজে সংরক্ষিত হয়।'
            : 'Bookmark any page or subpage without limits. Bookmarks automatically sync to both your Institution Database and Local PC Storage.'}
        </p>

        {/* Counter + Storage Status + Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)]">
          <div className="flex items-center gap-2.5">
            <span className="text-[0.8125rem] font-medium text-[var(--text-primary)]">
              {isBn ? 'সংরক্ষিত বুকমার্ক' : 'Saved Bookmarks'}
            </span>
            <span className="text-[0.8125rem] font-semibold text-[var(--brand)] tabular-nums">
              {bookmarkCount} / {catalogPages.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-[var(--bg-primary)] border border-[var(--border)] text-[var(--text-secondary)]">
              {syncStatus === 'local_only' ? (
                <>
                  <HardDrive size={12} className="text-amber-500" />
                  <span>{isBn ? 'লোকাল পিসি সংরক্ষিত' : 'Saved in Local PC'}</span>
                </>
              ) : (
                <>
                  <Cloud size={12} className="text-emerald-500" />
                  <span>{isBn ? 'প্রতিষ্ঠান DB ও লোকাল পিসি সিঙ্কড' : 'Institution DB + Local PC Synced'}</span>
                </>
              )}
            </span>

            {bookmarkCount > 0 && (
              <button
                type="button"
                onClick={() => clearBookmarks()}
                className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] hover:border-red-500/40 text-[0.75rem] text-[var(--text-secondary)] hover:text-red-500 inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Trash2 size={12} />
                {isBn ? 'সব মুছুন' : 'Clear all'}
              </button>
            )}
          </div>
        </div>

        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isBn ? 'পৃষ্ঠার নাম বা পথ দিয়ে খুঁজুন...' : 'Filter pages by name or URL...'}
            className="w-full h-9 pl-9 pr-8 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear filter"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 border-none bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-0.5"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* All Pages */}
        <div className="bg-[var(--bg-secondary)] rounded-xl border border-[var(--border)] overflow-hidden">
          {filteredPages.map((page, idx) => {
            const fullPath = resolveCatalogPath(navBase, page)
            const isBookmarked = bookmarks.includes(fullPath)
            const Icon = iconMap[page.icon] || LayoutDashboard
            const isSub = page.isSub

            return (
              <div
                key={page.key}
                className={`flex items-center gap-3 ${
                  isSub ? 'pl-11 pr-3.5 py-2.5' : 'px-3.5 py-3'
                } ${idx < filteredPages.length - 1 ? 'border-b border-[var(--border)]' : ''}`}
              >
                {isSub ? (
                  <div className="w-7 h-7 rounded-lg bg-[var(--bg-primary)]/70 flex items-center justify-center shrink-0">
                    <Icon size={13} className="text-[var(--text-muted)]" />
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-lg bg-[var(--bg-primary)] flex items-center justify-center shrink-0">
                    <Icon size={15} className="text-[var(--text-muted)]" />
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className={`truncate ${isSub ? 'text-[0.75rem] font-medium text-[var(--text-secondary)]' : 'text-[0.8125rem] font-medium text-[var(--text-primary)]'}`}>
                    {isBn ? page.titleBn : page.title}
                  </div>
                  <div className={`truncate font-mono ${isSub ? 'text-[0.625rem] text-[var(--text-muted)]' : 'text-[0.6875rem] text-[var(--text-muted)]'}`}>
                    {fullPath}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => toggleBookmark(fullPath)}
                  className={`${isSub ? 'w-7 h-7' : 'w-8 h-8'} rounded-lg flex items-center justify-center cursor-pointer border-none bg-transparent transition-all hover:bg-[var(--bg-primary)]`}
                  title={isBookmarked
                    ? (isBn ? 'বুকমার্ক সরান' : 'Remove bookmark')
                    : (isBn ? 'বুকমার্ক যোগ করুন' : 'Add bookmark')
                  }
                  aria-label={isBookmarked ? 'Remove bookmark' : 'Add bookmark'}
                >
                  <Star
                    size={isSub ? 14 : 16}
                    className={isBookmarked
                      ? 'text-[var(--amber)] fill-[var(--amber)]'
                      : 'text-[var(--text-muted)]'
                    }
                  />
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </SettingsPanel>
  )
}
