import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import * as Sentry from '@sentry/react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { TopLoadingBar } from './components/ui/TopLoadingBar'
import './index.css'
import './styles/premium-theme.css'
import { cleanupOrphanedBaseKeys } from '@/lib/storage'
import { initPermanentConfig } from '@/lib/permanentConfig'
import { vaultInit } from '@/lib/vault/vault'
import { startAutoBackupScheduler } from '@/lib/vault/autoBackup'
import { startLicenseHeartbeat } from '@/lib/licenseHeartbeat'
import App from './App'

cleanupOrphanedBaseKeys()
// Restore permanent storageMode and telegram credentials across refreshes / resets
void initPermanentConfig()
// Reconnect the Local Data Vault (JSON folder) without blocking first render.
void vaultInit()
startAutoBackupScheduler()
// Online license heartbeat (only when VITE_LICENSE_HEARTBEAT_URL is set).
void startLicenseHeartbeat()

const sentryDsn = import.meta.env.VITE_SENTRY_DSN
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    environment: import.meta.env.MODE,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true }),
    ],
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1.0,
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Sentry.ErrorBoundary fallback={<div />}>
      <ErrorBoundary>
        <BrowserRouter>
          <TopLoadingBar />
          <App />
        </BrowserRouter>
      </ErrorBoundary>
    </Sentry.ErrorBoundary>
  </StrictMode>
)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      const onSWReady = () => {
        import('./store/classStore').then(({ useClassStore }) => {
          const { institution } = useClassStore.getState()
          const brandColor = institution.lightColors?.brand || '#6366f1'
          // Try to get institution details from superAdminStore for PWA identity
          import('./store/superAdminStore').then(({ useSuperAdminStore }) => {
            const slug = sessionStorage.getItem('edutech_inst_slug')
            const institutions = useSuperAdminStore.getState().institutions
            const inst = slug ? institutions.find((i) => i.slug === slug) : null
            reg.active?.postMessage({
              type: 'SET_INSTITUTION',
              name: inst?.name || institution.name || null,
              brandName: inst?.brandName || institution.brandName || null,
              slug: inst?.slug || slug || null,
              logo: inst?.logo || institution.logo || null,
              brandColor,
            })
          }).catch(() => {
            reg.active?.postMessage({ type: 'SET_BRAND_COLOR', color: brandColor })
          })

          // Warm Service Worker cache with same-origin loaded page bundles for offline execution
          try {
            const assetElements = Array.from(document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src], link[rel="stylesheet"]'))
            const assetUrls = assetElements
              .map((el) => ('src' in el && el.src ? el.src : ('href' in el && el.href ? el.href : '')))
              .filter((raw) => {
                if (!raw) return false
                try {
                  const u = new URL(raw, window.location.origin)
                  return (u.protocol === 'http:' || u.protocol === 'https:') && u.origin === window.location.origin
                } catch {
                  return false
                }
              })
            if (assetUrls.length > 0) {
              reg.active?.postMessage({ type: 'CACHE_ASSETS', urls: assetUrls })
            }
          } catch {
            // Ignore asset discovery failures
          }
        })
      }
      if (reg.active) {
        onSWReady()
      } else {
        reg.installing?.addEventListener('statechange', (e) => {
          if ((e.target as ServiceWorker).state === 'activated') onSWReady()
        })
      }
    }).catch((err) => {
      console.warn('ServiceWorker registration deferred (local dev SSL):', err)
    })
  })
}
