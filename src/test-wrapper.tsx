import { type ReactNode } from 'react'
import { BrowserRouter } from '@/lib/router'
import { AuthProvider } from '@/contexts/AuthContext'

export function TestWrapper({ children }: { children: ReactNode }) {
  return (
    <BrowserRouter>
      <AuthProvider>{children}</AuthProvider>
    </BrowserRouter>
  )
}
