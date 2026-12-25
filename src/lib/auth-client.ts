import { createAuthClient } from 'better-auth/react'
import { organizationClient } from 'better-auth/client/plugins'
import { getEnvApiUrl } from './env'

const configuredApiUrl = getEnvApiUrl()
const apiBase =
  (typeof window !== 'undefined' && configuredApiUrl)
    ? configuredApiUrl
    : (typeof window !== 'undefined' ? window.location.origin : '')

export const authClient = createAuthClient({
  baseURL: apiBase,
  basePath: '/api/auth',
  plugins: [
    organizationClient(),
  ],
})

export const {
  signIn,
  signOut,
  signUp,
  useSession,
} = authClient
