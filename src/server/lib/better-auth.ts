import { betterAuth, type Auth, type BetterAuthOptions } from 'better-auth'
import { emailOTP, organization } from 'better-auth/plugins'
import { PostgresDialect } from 'kysely'
import type pg from 'pg'
import { hashPassword, verifyPassword } from './password'
import { sendOtpEmailDetailed, type OtpEmailPurpose } from './mailer'
import { authPoolProxy, getActiveAuthPool } from './dbContext'

export function getAuthPool(): pg.Pool {
  return getActiveAuthPool()
}

export const authPool: pg.Pool = authPoolProxy

export const BETTER_AUTH_SESSION_COOKIES = [
  'better-auth.session_token',
  '__Secure-better-auth.session_token',
] as const

let cachedAuth: Auth<BetterAuthOptions> | null = null
let cachedAuthSignature = ''

function buildAuthOptions(): BetterAuthOptions {
  const isCookieSecure = process.env.COOKIE_SECURE !== 'false'
  const authSecret = process.env.BETTER_AUTH_SECRET?.trim() || process.env.JWT_SECRET?.trim()

  return {
    ...(authSecret ? { secret: authSecret } : {}),
    baseURL:
      process.env.BETTER_AUTH_URL ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      (process.env.CF_PAGES_URL ? `https://${process.env.CF_PAGES_URL.replace(/^https?:\/\//, '')}` : undefined) ||
      `http://localhost:${process.env.PORT || 3000}`,
    basePath: '/api/auth',
    database: {
      dialect: new PostgresDialect({ pool: authPoolProxy }),
      type: 'postgres',
      schemaName: 'neon_auth',
    },
    advanced: {
      useSecureCookies: isCookieSecure,
      defaultCookieAttributes: {
        httpOnly: true,
        secure: isCookieSecure,
        sameSite:
          isCookieSecure && process.env.COOKIE_SAMESITE?.trim().toLowerCase() === 'none'
            ? 'none'
            : 'lax',
        path: '/',
      },
      database: {
        generateId: 'uuid',
      },
    },
    emailAndPassword: {
      enabled: true,
      password: {
        hash: async (password: string) => hashPassword(password),
        verify: async ({ hash: hashVal, password }: { hash: string; password: string }) => {
          try {
            if (hashVal && (hashVal.startsWith('$argon2') || hashVal.startsWith('$pbkdf2-sha256$'))) {
              return await verifyPassword(hashVal, password)
            }
            const { verifyPassword: verifyBaPassword } = await import('@better-auth/utils/password')
            return await verifyBaPassword(hashVal, password)
          } catch {
            return false
          }
        },
      },
    },
    plugins: [
      organization({
        allowUserToCreateOrganization: false,
      }),
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        changeEmail: {
          enabled: true,
        },
        async sendVerificationOTP({ email, otp, type }) {
          const purposeMap: Record<string, OtpEmailPurpose> = {
            'sign-in': 'login',
            'email-verification': 'registration',
            'forget-password': 'reset',
            'change-email': 'email_change',
          }
          const purpose = purposeMap[type] || 'login'
          const result = await sendOtpEmailDetailed(email, otp, purpose)
          if (!result.sent && process.env.VITEST !== 'true') {
            throw new Error(result.error || 'Failed to send verification email')
          }
        },
      }),
    ],
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    trustedOrigins: [
      'http://localhost:5173',
      'http://localhost:3000',
      'http://localhost:8787',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:3000',
      'http://127.0.0.1:8787',
      'http://localhost',
      'https://localhost',
      ...(process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) : []),
      ...(process.env.NEXT_PUBLIC_SITE_URL ? [process.env.NEXT_PUBLIC_SITE_URL.trim()] : []),
      ...(process.env.CF_PAGES_URL ? [process.env.CF_PAGES_URL.trim()] : []),
      ...(process.env.PUBLIC_API_URL ? [process.env.PUBLIC_API_URL.trim()] : []),
      ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL.trim()] : []),
    ],
  }
}

export function getAuth(): Auth<BetterAuthOptions> {
  const sig = `${process.env.COOKIE_SECURE ?? ''}|${process.env.BETTER_AUTH_URL ?? ''}|${process.env.NEXT_PUBLIC_SITE_URL ?? ''}|${process.env.CORS_ORIGIN ?? ''}|${process.env.BETTER_AUTH_SECRET ?? process.env.JWT_SECRET ?? ''}`
  if (!cachedAuth || cachedAuthSignature !== sig) {
    cachedAuth = betterAuth(buildAuthOptions())
    cachedAuthSignature = sig
  }
  return cachedAuth
}

export const auth: Auth<BetterAuthOptions> = new Proxy({} as Auth<BetterAuthOptions>, {
  get(_target, prop) {
    const instance = getAuth()
    const value = Reflect.get(instance, prop, instance)
    return typeof value === 'function' ? value.bind(instance) : value
  },
})
