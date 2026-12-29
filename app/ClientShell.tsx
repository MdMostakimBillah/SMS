'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { TopLoadingBar } from '@/components/ui/TopLoadingBar'
import { BrowserRouter } from '@/lib/router'
import { initClientServices } from '@/lib/clientBoot'
import App from '@/App'

const emptySubscribe = () => () => {}

export default function ClientShell() {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )

  useEffect(() => {
    initClientServices()
  }, [])

  if (!mounted) {
    return (
      <div
        id="splash"
        style={{
          position: 'fixed',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-primary, #fff)',
          zIndex: 99999,
        }}
      >
        <div
          style={{
            marginTop: '16px',
            fontFamily: "'Inter', system-ui, sans-serif",
            fontSize: '13px',
            letterSpacing: '0.5px',
            color: '#94a3b8',
          }}
        >
          Loading…
        </div>
      </div>
    )
  }

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <TopLoadingBar />
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  )
}
