import { getEnvMode, getEnvSentryDsn } from '@/lib/env'

let initialized = false

/**
 * Initializes client-only background services once per browser session:
 * deferred storage cleanup, permanent config, offline vault, auto-backup,
 * license heartbeat, optional Sentry monitoring, and PWA service worker.
 */
export function initClientServices(): void {
  if (initialized || typeof window === 'undefined') return
  initialized = true

  // Defer storage, vault, backup scheduler, and license heartbeat so first paint
  // downloads only the route UI instead of JSZip + full Vault machinery.
  const bootDeferredServices = () => {
    void import('@/lib/storage')
      .then(({ cleanupOrphanedBaseKeys }) => cleanupOrphanedBaseKeys())
      .catch(() => {})
    void import('@/lib/permanentConfig')
      .then(({ initPermanentConfig }) => initPermanentConfig())
      .catch(() => {})
    void import('@/lib/vault/vault')
      .then(({ vaultInit }) => vaultInit())
      .catch(() => {})
    void import('@/lib/vault/autoBackup')
      .then(({ startAutoBackupScheduler }) => startAutoBackupScheduler())
      .catch(() => {})
    void import('@/lib/licenseHeartbeat')
      .then(({ startLicenseHeartbeat }) => startLicenseHeartbeat())
      .catch(() => {})
  }

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(bootDeferredServices, { timeout: 1500 })
  } else {
    setTimeout(bootDeferredServices, 50)
  }

  const sentryDsn = getEnvSentryDsn()
  if (sentryDsn) {
    void import('@sentry/react')
      .then((Sentry) => {
        Sentry.init({
          dsn: sentryDsn,
          environment: getEnvMode(),
          integrations: [
            Sentry.browserTracingIntegration(),
            Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true }),
          ],
          tracesSampleRate: 0.1,
          replaysSessionSampleRate: 0,
          replaysOnErrorSampleRate: 1.0,
        })
      })
      .catch(() => {
        // Ignore Sentry dynamic load failure
      })
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          const onSWReady = () => {
            import('@/store/classStore').then(({ useClassStore }) => {
              const { institution } = useClassStore.getState()
              const brandColor = institution.lightColors?.brand || '#6366f1'
              import('@/store/superAdminStore')
                .then(({ useSuperAdminStore }) => {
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
                })
                .catch(() => {
                  reg.active?.postMessage({ type: 'SET_BRAND_COLOR', color: brandColor })
                })

              try {
                const assetElements = Array.from(
                  document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>(
                    'script[src], link[rel="stylesheet"]'
                  )
                )
                const assetUrls = assetElements
                  .map((el) => ('src' in el && el.src ? el.src : 'href' in el && el.href ? el.href : ''))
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
        })
        .catch((err) => {
          console.warn('ServiceWorker registration deferred (local dev SSL):', err)
        })
    })
  }
}
