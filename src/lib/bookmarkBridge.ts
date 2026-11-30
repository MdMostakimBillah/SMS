/**
 * Zero-import hook bridge connecting appStore bookmark mutations and lifecycle
 * events with bookmarkSync dual persistence (Local PC Storage + Provider Cloud).
 */

export type BookmarkPersistHook = (
  bookmarks: string[],
  updatedAt: number,
  options?: { skipServer?: boolean; slug?: string | null }
) => void

export type BookmarkLifecycleHook = () => void

let persistHook: BookmarkPersistHook | null = null
let resetHook: BookmarkLifecycleHook | null = null
let loadHook: BookmarkLifecycleHook | null = null

export function registerBookmarkPersistHook(fn: BookmarkPersistHook): void {
  persistHook = fn
}

export function registerBookmarkLifecycleHooks(hooks: {
  onReset?: BookmarkLifecycleHook
  onLoad?: BookmarkLifecycleHook
}): void {
  resetHook = hooks.onReset ?? null
  loadHook = hooks.onLoad ?? null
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

export function notifyBookmarkContextReset(): void {
  resetHook?.()
}

export function notifyBookmarkContextLoaded(): void {
  loadHook?.()
}
