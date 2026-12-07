import type { Theme } from '@/types'

/**
 * Zero-import hook bridge connecting appStore theme mutations with
 * per-account cross-device backend sync (`themeSync.ts`).
 */

export type ThemePersistHook = (
  theme: Theme,
  updatedAt: number,
  options?: { skipServer?: boolean }
) => void

let themePersistHook: ThemePersistHook | null = null

export function registerThemePersistHook(fn: ThemePersistHook): void {
  themePersistHook = fn
}

export function notifyThemeChanged(
  theme: Theme,
  updatedAt: number,
  options?: { skipServer?: boolean }
): void {
  if (themePersistHook) {
    themePersistHook(theme, updatedAt, options)
    return
  }
  void import('./themeSync')
    .then(({ persistThemeToServer }) => {
      persistThemeToServer(theme, updatedAt, options)
    })
    .catch(() => {
      /* ignore */
    })
}
