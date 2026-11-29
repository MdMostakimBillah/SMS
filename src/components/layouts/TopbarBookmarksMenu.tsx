import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  CheckCircle2,
  Cloud,
  HardDrive,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { useAuth } from '@/contexts/AuthContext'
import { usePermission } from '@/hooks/usePermission'
import { useSubdomain } from '@/hooks/useSubdomain'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { getNavBase, getSuperAdminViewNavBase } from '@/lib/navUtils'
import {
  ALL_INSTITUTION_PAGES,
  SUPER_ADMIN_CATALOG_PAGES,
  normalizeBookmarkPath,
  resolveBookmarkDisplayMeta,
  resolveCatalogPath,
} from '@/lib/navCatalog'
import {
  getBookmarkSyncStatus,
  subscribeBookmarkSyncStatus,
  type BookmarkSyncState,
} from '@/lib/bookmarkSync'

interface TopbarBookmarksMenuProps {
  isBn: boolean
  isMobile: boolean
  isOpen: boolean
  onToggleOpen: () => void
  onClose: () => void
}

/**
 * Top navigation bar bookmark toggle (current page) and full-catalog quick bookmark drawer.
 * Persists changes across both the Institution Database and Local PC Storage.
 */
export const TopbarBookmarksMenu = React.memo(function TopbarBookmarksMenu({
  isBn,
  isMobile,
  isOpen,
  onToggleOpen,
  onClose,
}: TopbarBookmarksMenuProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { canRead } = usePermission()
  const { resolved } = useSubdomain()
  const viewingInstitutionId = useSuperAdminStore((s) => s.viewingInstitutionId)

  const bookmarks = useAppStore((s) => s.bookmarks)
  const toggleBookmark = useAppStore((s) => s.toggleBookmark)
  const removeBookmark = useAppStore((s) => s.removeBookmark)
  const reorderBookmarks = useAppStore((s) => s.reorderBookmarks)
  const clearBookmarks = useAppStore((s) => s.clearBookmarks)

  const [tab, setTab] = useState<'saved' | 'all'>('saved')
  const [search, setSearch] = useState('')
  const [syncStatus, setSyncStatus] = useState<BookmarkSyncState>(() => getBookmarkSyncStatus())
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => subscribeBookmarkSyncStatus(setSyncStatus), [])

  useEffect(() => {
    if (!isOpen) return
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [isOpen, onClose])

  const isSuperAdmin = user?.role === 'super_admin'
  const isViewing = isSuperAdmin && !!viewingInstitutionId
  const viewingRole = isViewing ? (location.pathname.split('/')[3] || 'admin') : undefined
  const navBase = isViewing
    ? getSuperAdminViewNavBase(user, viewingRole)
    : isSuperAdmin
      ? '/super-admin/admin'
      : getNavBase(user, resolved)

  const currentFullPath = normalizeBookmarkPath(`${location.pathname}${location.search || ''}`)
  const isCurrentBookmarked = bookmarks.includes(currentFullPath)
  const currentMeta = useMemo(
    () => resolveBookmarkDisplayMeta(currentFullPath, navBase, isBn),
    [currentFullPath, navBase, isBn]
  )

  const catalogEntries = useMemo(() => {
    const allowedInst = ALL_INSTITUTION_PAGES.filter((item) => {
      if (!item.permKey || isSuperAdmin) return true
      return canRead(item.permKey)
    }).map((item) => ({
      item,
      fullPath: resolveCatalogPath(navBase, item),
    }))

    const saEntries = isSuperAdmin && !isViewing
      ? SUPER_ADMIN_CATALOG_PAGES.map((item) => ({
          item,
          fullPath: resolveCatalogPath(navBase, item),
        }))
      : []

    return [...saEntries, ...allowedInst]
  }, [canRead, isSuperAdmin, isViewing, navBase])

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return catalogEntries
    return catalogEntries.filter(
      ({ item, fullPath }) =>
        item.title.toLowerCase().includes(q) ||
        item.titleBn.toLowerCase().includes(q) ||
        fullPath.toLowerCase().includes(q)
    )
  }, [catalogEntries, search])

  const filteredSaved = useMemo(() => {
    const q = search.trim().toLowerCase()
    return bookmarks
      .map((path, index) => ({
        path,
        index,
        meta: resolveBookmarkDisplayMeta(path, navBase, isBn),
      }))
      .filter(({ path, meta }) => {
        if (!q) return true
        return meta.label.toLowerCase().includes(q) || path.toLowerCase().includes(q)
      })
  }, [bookmarks, navBase, isBn, search])

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5 shrink-0">
      {/* Direct 1-click bookmark toggle for ANY currently active page/subpage */}
      <button
        type="button"
        onClick={() => toggleBookmark(currentFullPath)}
        aria-pressed={isCurrentBookmarked}
        aria-label={
          isCurrentBookmarked
            ? isBn ? 'এই পৃষ্ঠার বুকমার্ক সরান' : 'Remove current page bookmark'
            : isBn ? 'এই পৃষ্ঠা বুকমার্ক করুন' : 'Bookmark current page'
        }
        title={
          isCurrentBookmarked
            ? `${currentMeta.label} — ${isBn ? 'বুকমার্ক করা আছে (সরাতে ক্লিক করুন)' : 'Bookmarked (click to remove)'}`
            : `${isBn ? 'বুকমার্ক করুন:' : 'Bookmark page:'} ${currentMeta.label}`
        }
        className={`h-8 px-2 rounded-lg border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
          isCurrentBookmarked
            ? 'bg-amber-500/12 border-amber-500/40 text-amber-500'
            : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Star
          size={14}
          className={isCurrentBookmarked ? 'text-amber-500 fill-amber-500' : ''}
        />
        {!isMobile && (
          <span className="text-[0.75rem] font-medium whitespace-nowrap">
            {isCurrentBookmarked ? (isBn ? 'বুকমার্কড' : 'Bookmarked') : (isBn ? 'বুকমার্ক' : 'Bookmark')}
          </span>
        )}
      </button>

      {/* Bookmarks + All-Pages Directory Popover Trigger */}
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        aria-label={isBn ? 'বুকমার্ক তালিকা খুলুন' : 'Open bookmarks directory'}
        title={isBn ? 'সংরক্ষিত বুকমার্ক ও সকল পৃষ্ঠা' : 'Saved bookmarks & all pages'}
        className={`h-8 px-2 rounded-lg border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
          isOpen
            ? 'bg-[var(--brand-light)] border-[var(--brand)] text-[var(--brand)]'
            : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Bookmark size={14} />
        <span className="text-[0.6875rem] font-semibold tabular-nums px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-primary)]">
          {bookmarks.length}
        </span>
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label={isBn ? 'নেভিগেশন বুকমার্ক' : 'Navigation bookmarks'}
          className="absolute top-10 right-0 z-[320] rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] shadow-lg overflow-hidden"
          style={{
            width: isMobile ? 'min(21rem, calc(100vw - 1rem))' : '22.5rem',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          {/* Header + Tab Switch */}
          <div className="p-3 border-b border-[var(--border)] space-y-2.5 bg-[var(--bg-secondary)]/50">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Star size={14} className="text-amber-500 fill-amber-500 shrink-0" />
                <span className="text-[0.8125rem] font-semibold text-[var(--text-primary)] truncate">
                  {isBn ? 'পৃষ্ঠা বুকমার্ক' : 'Page Bookmarks'}
                </span>
              </div>
              <div className="inline-flex items-center gap-1 text-[0.625rem] px-2 py-0.5 rounded-full bg-[var(--bg-primary)] border border-[var(--border)] text-[var(--text-secondary)] shrink-0">
                {syncStatus === 'local_only' ? (
                  <>
                    <HardDrive size={10} className="text-amber-500" />
                    <span>{isBn ? 'লোকাল পিসি' : 'Local PC'}</span>
                  </>
                ) : (
                  <>
                    <Cloud size={10} className="text-emerald-500" />
                    <CheckCircle2 size={10} className="text-emerald-500" />
                    <span>{isBn ? 'DB ও পিসি সিঙ্ক' : 'DB + Local PC'}</span>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)]">
              <button
                type="button"
                onClick={() => setTab('saved')}
                className={`py-1 px-2 rounded-md text-[0.75rem] font-medium border-none cursor-pointer transition-colors ${
                  tab === 'saved'
                    ? 'bg-[var(--brand)] text-white'
                    : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isBn ? `সংরক্ষিত (${bookmarks.length})` : `Saved (${bookmarks.length})`}
              </button>
              <button
                type="button"
                onClick={() => setTab('all')}
                className={`py-1 px-2 rounded-md text-[0.75rem] font-medium border-none cursor-pointer transition-colors ${
                  tab === 'all'
                    ? 'bg-[var(--brand)] text-white'
                    : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isBn ? `সব পৃষ্ঠা (${catalogEntries.length})` : `All Pages (${catalogEntries.length})`}
              </button>
            </div>

            {/* Search Filter */}
            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isBn ? 'যেকোনো পৃষ্ঠা খুঁজুন...' : 'Search any page or subpage...'}
                className="w-full h-8 pl-8 pr-7 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.75rem] outline-none focus:border-[var(--brand)]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear bookmark search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 border-none bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-0.5"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {/* List Body */}
          <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border)]">
            {tab === 'saved' ? (
              filteredSaved.length === 0 ? (
                <div className="py-8 px-4 text-center space-y-2">
                  <p className="text-[0.75rem] text-[var(--text-secondary)] m-0">
                    {search
                      ? isBn ? 'কোনো বুকমার্ক মেলেনি' : 'No matching bookmarks found'
                      : isBn
                        ? 'কোনো পৃষ্ঠা এখনও বুকমার্ক করা হয়নি। উপরের তারা বা সব পৃষ্ঠা থেকে যোগ করুন।'
                        : 'No pages bookmarked yet. Click the Star above or pick from All Pages.'}
                  </p>
                  {!search && (
                    <button
                      type="button"
                      onClick={() => setTab('all')}
                      className="px-3 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.75rem] font-medium text-[var(--brand)] cursor-pointer"
                    >
                      {isBn ? 'সব পৃষ্ঠা দেখুন' : 'Browse all pages'}
                    </button>
                  )}
                </div>
              ) : (
                filteredSaved.map(({ path, index, meta }) => (
                  <div
                    key={path}
                    className="px-3 py-2 flex items-center gap-2 hover:bg-[var(--bg-secondary)]/60 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        navigate(path)
                        onClose()
                      }}
                      className="flex-1 min-w-0 text-left border-none bg-transparent p-0 cursor-pointer"
                    >
                      <div className="text-[0.75rem] font-medium text-[var(--text-primary)] truncate">
                        {meta.label}
                      </div>
                      <div className="text-[0.625rem] font-mono text-[var(--text-muted)] truncate">
                        {path}
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {!search && bookmarks.length > 1 && (
                        <>
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => reorderBookmarks(index, index - 1)}
                            aria-label="Move bookmark up"
                            className="p-1 rounded border-none bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-30"
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            disabled={index === bookmarks.length - 1}
                            onClick={() => reorderBookmarks(index, index + 1)}
                            aria-label="Move bookmark down"
                            className="p-1 rounded border-none bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-30"
                          >
                            <ArrowDown size={12} />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => removeBookmark(path)}
                        aria-label={isBn ? 'বুকমার্ক সরান' : 'Remove bookmark'}
                        className="p-1 rounded border-none bg-transparent text-amber-500 hover:bg-[var(--bg-primary)] cursor-pointer"
                      >
                        <Star size={13} className="fill-amber-500" />
                      </button>
                    </div>
                  </div>
                ))
              )
            ) : (
              filteredCatalog.map(({ item, fullPath }) => {
                const isBookmarked = bookmarks.includes(fullPath)
                return (
                  <div
                    key={item.key}
                    className={`px-3 py-2 flex items-center gap-2 hover:bg-[var(--bg-secondary)]/60 transition-colors ${
                      item.isSub ? 'pl-6' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        navigate(fullPath)
                        onClose()
                      }}
                      className="flex-1 min-w-0 text-left border-none bg-transparent p-0 cursor-pointer"
                    >
                      <div className="text-[0.75rem] font-medium text-[var(--text-primary)] truncate">
                        {isBn ? item.titleBn : item.title}
                      </div>
                      <div className="text-[0.625rem] font-mono text-[var(--text-muted)] truncate">
                        {fullPath}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleBookmark(fullPath)}
                      aria-label={
                        isBookmarked
                          ? isBn ? `${item.titleBn} সরান` : `Remove ${item.title} bookmark`
                          : isBn ? `${item.titleBn} বুকমার্ক করুন` : `Bookmark ${item.title}`
                      }
                      className="p-1.5 rounded-lg border-none bg-transparent hover:bg-[var(--bg-primary)] cursor-pointer shrink-0"
                    >
                      <Star
                        size={14}
                        className={isBookmarked ? 'text-amber-500 fill-amber-500' : 'text-[var(--text-muted)]'}
                      />
                    </button>
                  </div>
                )
              })
            )}
          </div>

          {/* Footer */}
          <div className="px-3 py-2 border-t border-[var(--border)] bg-[var(--bg-secondary)]/40 flex items-center justify-between gap-2 text-[0.6875rem]">
            <button
              type="button"
              onClick={() => {
                navigate(`${navBase}/settings?panel=bookmarks`)
                onClose()
              }}
              className="border-none bg-transparent p-0 text-[var(--brand)] font-medium cursor-pointer hover:underline"
            >
              {isBn ? 'সব বুকমার্ক ম্যানেজ করুন →' : 'Manage in Settings →'}
            </button>
            {bookmarks.length > 0 && (
              <button
                type="button"
                onClick={() => clearBookmarks()}
                className="border-none bg-transparent p-0 text-[var(--text-muted)] hover:text-red-500 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 size={11} />
                {isBn ? 'সব মুছুন' : 'Clear'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
})
