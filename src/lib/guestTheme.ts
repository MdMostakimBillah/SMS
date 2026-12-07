/**
 * Guest theme helpers for pre-login / registration / landing pages.
 * Stored separately from account-scoped `edutech-settings_{slug}_{userId}`
 * so toggling theme on a login page never leaks into or overwrites a user account.
 */
export function getGuestTheme(): 'light' | 'dark' {
  try {
    const guest = localStorage.getItem('edutech_guest_theme')
    if (guest === 'light') return 'light'
    if (guest === 'dark') return 'dark'
  } catch { /* ignore */ }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

export function setGuestTheme(next: 'light' | 'dark'): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', next)
    document.documentElement.classList.toggle('dark', next === 'dark')
  }
  try {
    localStorage.setItem('edutech_guest_theme', next)
  } catch { /* ignore */ }
}
