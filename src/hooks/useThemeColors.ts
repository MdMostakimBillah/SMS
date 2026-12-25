import { useEffect } from 'react'
import { useClassStore } from '@/store/classStore'
import type { ThemeColors } from '@/store/classStore'
import { useAppStore, applyDocumentTheme } from '@/store/appStore'
import { useSuperAdminStore } from '@/store/superAdminStore'

const cssVarMap: Record<keyof import('@/store/classStore').ThemeColors, string> = {
  brand: '--brand',
  brand2: '--brand-2',
  brandLight: '--brand-light',
  teal: '--teal',
  tealLight: '--teal-light',
  green: '--green',
  greenLight: '--green-light',
  red: '--red',
  redLight: '--red-light',
  amber: '--amber',
  amberLight: '--amber-light',
  purple: '--purple',
  purpleLight: '--purple-light',
  bgPrimary: '--bg-primary',
  bgSecondary: '--bg-secondary',
  bgTertiary: '--bg-tertiary',
  surface: '--surface',
  surface2: '--surface-2',
  textPrimary: '--text-primary',
  textSecondary: '--text-secondary',
  textMuted: '--text-muted',
  border: '--border',
  border2: '--border-2',
  cardBlue: '--card-blue',
  cardYellow: '--card-yellow',
  cardGreen: '--card-green',
  cardPurple: '--card-purple',
}

const STYLE_ID = 'edutech-custom-colors'
let lastAppliedColor = ''

export function applyThemeColors(colors: ThemeColors) {
  let styleEl = document.getElementById(STYLE_ID) as HTMLStyleElement
  if (!styleEl) {
    styleEl = document.createElement('style')
    styleEl.id = STYLE_ID
    document.head.appendChild(styleEl)
  }

  const docTheme =
    typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') : null
  const theme = useAppStore.getState().theme
  const isDark = docTheme
    ? docTheme === 'dark'
    : theme === 'dark' ||
      (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)

  const selector = isDark ? "[data-theme='dark']" : ":root, [data-theme='light']"

  const cssVars = Object.entries(colors)
    .map(([key, value]) => {
      const cssVar = cssVarMap[key as keyof typeof cssVarMap]
      if (cssVar && value) {
        return `${cssVar}: ${value} !important`
      }
      return null
    })
    .filter(Boolean)
    .join('; ')

  styleEl.textContent = `${selector} { ${cssVars} }`

  // Update <meta name="theme-color"> dynamically
  const brandColor = colors.brand
  if (brandColor && brandColor !== lastAppliedColor) {
    lastAppliedColor = brandColor
    let metaThemeColor = document.querySelector('meta[name="theme-color"]')
    if (!metaThemeColor) {
      metaThemeColor = document.createElement('meta')
      metaThemeColor.setAttribute('name', 'theme-color')
      document.head.appendChild(metaThemeColor)
    }
    metaThemeColor.setAttribute('content', brandColor)

    // Notify service worker of brand color change (sw.js serves dynamic /manifest.json on same origin)
    sendBrandColorToSW(brandColor)
  }
}

function sendBrandColorToSW(color: string) {
  if (!navigator.serviceWorker) return
  navigator.serviceWorker.ready.then((reg) => {
    const slug = sessionStorage.getItem('edutech_inst_slug')
    const institutions = useSuperAdminStore.getState().institutions ?? []
    const inst = slug ? institutions.find((i) => i.slug === slug) : null
    const { institution: classInst } = useClassStore.getState()
    reg.active?.postMessage({
      type: 'SET_INSTITUTION',
      name: inst?.name || classInst.name || null,
      brandName: inst?.brandName || classInst.brandName || null,
      slug: inst?.slug || slug || null,
      logo: inst?.logo || classInst.logo || null,
      brandColor: color,
    })
  })
}

export function clearThemeColors() {
  lastAppliedColor = ''
  const styleEl = document.getElementById(STYLE_ID)
  if (styleEl) {
    styleEl.remove()
  }
  const metaThemeColor = document.querySelector('meta[name="theme-color"]')
  if (metaThemeColor) {
    metaThemeColor.setAttribute('content', '#6366f1')
  }
}

export function useThemeColors() {
  const theme = useAppStore((s) => s.theme)
  const lightColors = useClassStore((s) => s.institution.lightColors)
  const darkColors = useClassStore((s) => s.institution.darkColors)

  const lightColorsKey = JSON.stringify(lightColors)
  const darkColorsKey = JSON.stringify(darkColors)

  useEffect(() => {
    const isDark =
      theme === 'dark' ||
      (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)

    const colors = isDark ? darkColors : lightColors
    if (colors) {
      applyThemeColors(colors)
    }

    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      const handler = (e: MediaQueryListEvent) => {
        applyDocumentTheme('system')
        const c = e.matches ? darkColors : lightColors
        if (c) applyThemeColors(c)
      }
      mq.addEventListener('change', handler)
      return () => mq.removeEventListener('change', handler)
    }
  }, [theme, lightColorsKey, darkColorsKey])
}
