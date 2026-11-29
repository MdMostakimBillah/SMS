/**
 * Zero-import hook bridge connecting appStore bookmark mutations with
 * bookmarkSync dual persistence (Local PC Storage + Institution Database).
 */

export type BookmarkPersistHook = (
  bookmarks: string[],
  updatedAt: number,
  options?: { skipServer?: boolean; slug?: string | null }
) => void

let persistHook: BookmarkPersistHook | null = null

export function registerBookmarkPersistHook(fn: BookmarkPersistHook): void {
  persistHook = fn
}

export function notifyBookmarksChanged(
  bookmarks: string[],
  updatedAt: number,
  options?: { skipServer?: boolean; slug?: string | null }
): void {
  if (persistHook) {
    persistHook(bookmarks, updatedAt, options)
    return
  }
  void import('./bookmarkSync').then(({ persistBookmarksDual }) => {
    persistBookmarksDual(bookmarks, updatedAt, options)
  }).catch(() => { /* ignore */ })
}
