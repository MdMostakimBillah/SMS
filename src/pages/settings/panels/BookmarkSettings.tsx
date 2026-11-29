import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Search, Star, Trash2, X } from 'lucide-react'
import { SettingsPanel } from '../components/SettingsPanel'
import { useAppStore } from '@/store/appStore'
import { useAuth } from '@/contexts/AuthContext'
import { usePermission } from '@/hooks/usePermission'
import { useSubdomain } from '@/hooks/useSubdomain'
import { getNavBase, getSuperAdminViewNavBase } from '@/lib/navUtils'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ALL_INSTITUTION_PAGES,
  SUPER_ADMIN_CATALOG_PAGES,
  resolveBookmarkDisplayMeta,
  resolveCatalogPath,
} from '@/lib/navCatalog'
import { syncBookmarksWithServerAndLocal } from '@/lib/bookmarkSync'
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
  const navigate = useNavigate()
  const bookmarks = useAppStore((s) => s.bookmarks)
  const toggleBookmark = useAppStore((s) => s.toggleBookmark)
  const clearBookmarks = useAppStore((s) => s.clearBookmarks)

  const [search, setSearch] = useState('')
  const [filterMode, setFilterMode] = useState<'all' | 'saved'>('all')

  useEffect(() => {
    void syncBookmarksWithServerAndLocal()
  }, [])

  const isSuperAdmin = user?.role === 'super_admin'
  const isInstAdmin = user?.role === 'admin' || user?.role === 'school_admin'
  const isViewing = isSuperAdmin && !!viewingInstitutionId
  const viewingRole = isViewing ? (location.pathname.split('/')[3] || 'admin') : undefined

  const navBase = isViewing
    ? getSuperAdminViewNavBase(user, viewingRole)
    : isSuperAdmin
      ? '/super-admin/admin'
      : getNavBase(user, resolved)

  const catalogEntries = useMemo(() => {
    const instPages = ALL_INSTITUTION_PAGES.filter((p) => {
      if (p.adminOnly && !isInstAdmin && !isSuperAdmin) return false
      if (!p.permKey || isSuperAdmin) return true
      return canRead(p.permKey, p.tabPerm)
    })
    const saPages = isSuperAdmin && !isViewing ? SUPER_ADMIN_CATALOG_PAGES : []
    const combined = [...saPages, ...instPages]
    const knownPaths = new Set<string>()
    const resolvedEntries = combined.map((page) => {
      const fullPath = resolveCatalogPath(navBase, page)
      knownPaths.add(fullPath)
      return { page, fullPath }
    })

    // Include any account-saved custom/subpage URLs not covered by the static catalog.
    for (const savedPath of bookmarks) {
      if (knownPaths.has(savedPath)) continue
      const meta = resolveBookmarkDisplayMeta(savedPath, navBase, isBn)
      resolvedEntries.push({
        page: {
          key: `custom-${savedPath}`,
          path: savedPath,
          icon: meta.icon,
          title: meta.label,
          titleBn: meta.label,
          isSub: true,
          absolute: true,
        },
        fullPath: savedPath,
      })
    }

    return resolvedEntries
  }, [bookmarks, canRead, isBn, isInstAdmin, isSuperAdmin, isViewing, navBase])

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase()
    return catalogEntries.filter(({ page, fullPath }) => {
      if (filterMode === 'saved' && !bookmarks.includes(fullPath)) return false
      if (!q) return true
      return (
        page.title.toLowerCase().includes(q) ||
        page.titleBn.toLowerCase().includes(q) ||
        page.path.toLowerCase().includes(q) ||
        fullPath.toLowerCase().includes(q)
      )
    })
  }, [bookmarks, catalogEntries, filterMode, search])

  const bookmarkCount = bookmarks.length

  return (
    <SettingsPanel title="Bookmarks" titleBn="বুকমার্ক" isBn={isBn} onBack={onBack}>
      <div className="space-y-4">
        <p className="text-[0.8125rem] text-[var(--text-secondary)]">
          {isBn
            ? 'আপনার অ্যাকাউন্টের জন্য যেকোনো পৃষ্ঠা বা নির্দিষ্ট উপ-পৃষ্ঠা বুকমার্ক করুন। খুলতে নামের উপর ক্লিক করুন অথবা সাইডবার ও টপবারে যোগ করতে তারায় ক্লিক করুন।'
            : 'Bookmark any page or specific subpage for your account. Click a page to open it directly, or toggle the star to pin it to your sidebar and top bar.'}
        </p>

        {/* Filter & Counter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`h-7 px-2.5 rounded-lg border text-[0.75rem] font-medium cursor-pointer transition-colors ${
                filterMode === 'all'
                  ? 'bg-[var(--brand)] border-[var(--brand)] text-white'
                  : 'bg-[var(--bg-primary)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isBn ? 'সকল পৃষ্ঠা' : 'All Pages'}
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('saved')}
              className={`h-7 px-2.5 rounded-lg border text-[0.75rem] font-medium cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                filterMode === 'saved'
                  ? 'bg-[var(--brand)] border-[var(--brand)] text-white'
                  : 'bg-[var(--bg-primary)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>{isBn ? 'সংরক্ষিত' : 'Saved'}</span>
              <span className="tabular-nums opacity-85">{bookmarkCount}</span>
            </button>
          </div>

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

        {/* Specific Pages & Subpages List */}
        <div className="bg-[var(--bg-secondary)] rounded-xl border border-[var(--border)] overflow-hidden">
          {filteredEntries.length === 0 ? (
            <div className="py-10 px-4 text-center text-[0.8125rem] text-[var(--text-muted)]">
              {filterMode === 'saved' && !search
                ? (isBn ? 'আপনার অ্যাকাউন্টে এখনো কোনো বুকমার্ক সংরক্ষিত নেই।' : 'No bookmarks saved for your account yet.')
                : (isBn ? 'মিলে যাওয়া কোনো পৃষ্ঠা পাওয়া যায়নি।' : 'No matching pages found.')}
            </div>
          ) : (
            filteredEntries.map(({ page, fullPath }, idx) => {
              const isBookmarked = bookmarks.includes(fullPath)
              const Icon = iconMap[page.icon] || LayoutDashboard
              const isSub = page.isSub

              return (
                <div
                  key={page.key}
                  className={`flex items-center gap-2.5 ${
                    isSub ? 'pl-10 pr-3 py-2' : 'px-3.5 py-2.5'
                  } ${idx < filteredEntries.length - 1 ? 'border-b border-[var(--border)]' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => navigate(fullPath)}
                    title={isBn ? `খুলুন: ${page.titleBn}` : `Open ${page.title}`}
                    className="group flex-1 min-w-0 flex items-center gap-3 text-left border-none bg-transparent p-1 -m-1 rounded-lg hover:bg-[var(--bg-primary)]/70 cursor-pointer transition-colors"
                  >
                    {isSub ? (
                      <div className="w-7 h-7 rounded-lg bg-[var(--bg-primary)]/70 flex items-center justify-center shrink-0">
                        <Icon size={13} className="text-[var(--text-muted)] group-hover:text-[var(--brand)] transition-colors" />
                      </div>
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-[var(--bg-primary)] flex items-center justify-center shrink-0">
                        <Icon size={15} className="text-[var(--text-muted)] group-hover:text-[var(--brand)] transition-colors" />
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className={`truncate flex items-center gap-1.5 ${isSub ? 'text-[0.75rem] font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]' : 'text-[0.8125rem] font-medium text-[var(--text-primary)]'}`}>
                        <span className="truncate">{isBn ? page.titleBn : page.title}</span>
                        <ArrowUpRight size={12} className="opacity-0 group-hover:opacity-70 shrink-0 transition-opacity" />
                      </div>
                      <div className={`truncate font-mono ${isSub ? 'text-[0.625rem] text-[var(--text-muted)]' : 'text-[0.6875rem] text-[var(--text-muted)]'}`}>
                        {fullPath}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleBookmark(fullPath)}
                    className={`${isSub ? 'w-7 h-7' : 'w-8 h-8'} shrink-0 rounded-lg flex items-center justify-center cursor-pointer border-none bg-transparent transition-all hover:bg-[var(--bg-primary)]`}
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
            })
          )}
        </div>
      </div>
    </SettingsPanel>
  )
}
