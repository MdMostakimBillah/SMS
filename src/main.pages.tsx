import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/index.css'
import '@/styles/premium-theme.css'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { TopLoadingBar } from '@/components/ui/TopLoadingBar'
import { BrowserRouter } from '@/lib/router'
import { initClientServices } from '@/lib/clientBoot'
import App from '@/App'

initClientServices()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <TopLoadingBar />
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>
)
