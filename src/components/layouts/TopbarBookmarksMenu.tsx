import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { useAuth } from '@/contexts/AuthContext'
import { useSubdomain } from '@/hooks/useSubdomain'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { getNavBase, getSuperAdminViewNavBase } from '@/lib/navUtils'
import {
  normalizeBookmarkPath,
  resolveBookmarkDisplayMeta,
} from '@/lib/navCatalog'
import '@/lib/bookmarkSync'

interface TopbarBookmarksMenuProps {
  isBn: boolean
  isMobile: boolean
  isOpen: boolean
  onToggleOpen: () => void
  onClose: () => void
}

/**
 * Top navigation bar bookmark toggle (any active page or subpage) and
 * clean account-scoped saved bookmarks menu without sync status or directory clutter.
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
  const { resolved } = useSubdomain()
  const viewingInstitutionId = useSuperAdminStore((s) => s.viewingInstitutionId)

  const bookmarks = useAppStore((s) => s.bookmarks)
  const toggleBookmark = useAppStore((s) => s.toggleBookmark)
  const removeBookmark = useAppStore((s) => s.removeBookmark)
  const reorderBookmarks = useAppStore((s) => s.reorderBookmarks)
  const clearBookmarks = useAppStore((s) => s.clearBookmarks)

  const [search, setSearch] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)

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

      {/* Clean account bookmarks menu trigger (no status/count badges) */}
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        aria-label={isBn ? 'সংরক্ষিত বুকমার্ক' : 'Saved bookmarks'}
        title={isBn ? 'সংরক্ষিত বুকমার্ক' : 'Saved bookmarks'}
        className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors ${
          isOpen
            ? 'bg-[var(--brand-light)] border-[var(--brand)] text-[var(--brand)]'
            : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Bookmark size={14} />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label={isBn ? 'সংরক্ষিত বুকমার্ক' : 'Saved bookmarks'}
          className="absolute top-10 right-0 z-[320] rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] shadow-lg overflow-hidden"
          style={{
            width: isMobile ? 'min(20rem, calc(100vw - 1rem))' : '21rem',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div className="p-3 border-b border-[var(--border)] space-y-2 bg-[var(--bg-secondary)]/50">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Star size={14} className="text-amber-500 fill-amber-500 shrink-0" />
                <span className="text-[0.8125rem] font-semibold text-[var(--text-primary)] truncate">
                  {isBn ? 'সংরক্ষিত বুকমার্ক' : 'Saved Bookmarks'}
                </span>
              </div>
              {bookmarks.length > 0 && (
                <button
                  type="button"
                  onClick={() => clearBookmarks()}
                  className="border-none bg-transparent p-0 text-[0.6875rem] text-[var(--text-muted)] hover:text-red-500 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Trash2 size={11} />
                  {isBn ? 'সব মুছুন' : 'Clear'}
                </button>
              )}
            </div>

            {bookmarks.length > 4 && (
              <div className="relative">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isBn ? 'বুকমার্ক খুঁজুন...' : 'Search saved bookmarks...'}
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
            )}
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border)]">
            {filteredSaved.length === 0 ? (
              <div className="py-7 px-4 text-center">
                <p className="text-[0.75rem] text-[var(--text-secondary)] m-0">
                  {search
                    ? isBn ? 'কোনো বুকমার্ক মেলেনি' : 'No matching bookmarks found'
                    : isBn
                      ? 'এখনও কোনো বুকমার্ক নেই। যেকোনো পৃষ্ঠা সংরক্ষণ করতে উপরের তারা বাটনে ক্লিক করুন।'
                      : 'No bookmarks yet. Click the Star button on any page to save it to your account.'}
                </p>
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
            )}
          </div>

          <div className="px-3 py-2 border-t border-[var(--border)] bg-[var(--bg-secondary)]/40 flex items-center justify-between text-[0.6875rem]">
            <button
              type="button"
              onClick={() => {
                navigate(`${navBase}/settings?panel=bookmarks`)
                onClose()
              }}
              className="border-none bg-transparent p-0 text-[var(--brand)] font-medium cursor-pointer hover:underline"
            >
              {isBn ? 'বুকমার্ক সেটিংস →' : 'Bookmark Settings →'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
})
