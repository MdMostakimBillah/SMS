import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'
import { betterAuth, type Auth, type BetterAuthOptions } from 'better-auth'
import { emailOTP, organization } from 'better-auth/plugins'
import { PostgresDialect } from 'kysely'
import pg from 'pg'
import { hash, verify } from '@node-rs/argon2'
import { sendOtpEmailDetailed, type OtpEmailPurpose } from './mailer.js'

for (const envFile of [path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), 'apps/api/.env')]) {
  if (fs.existsSync(envFile)) {
    dotenv.config({ path: envFile, override: false })
  }
}

const { Pool } = pg

const connectionString = process.env.DATABASE_URL || ''

export const authPool = new Pool({
  connectionString,
  max: 10,
  idleTimeoutMillis: 30_000, // Evict idle connections before Neon severs them
  connectionTimeoutMillis: 15_000, // Allow 15s for Neon serverless wake-up
})

// Prevent unhandled error events from crashing Node when Neon drops idle connections during suspend
authPool.on('error', (err) => {
  console.warn('[auth-pool] Idle connection error (safe to ignore on serverless):', err instanceof Error ? err.message : err)
})

const ARGON2_OPTIONS = {
  algorithm: 2, // Argon2id
  memoryCost: 64 * 1024,
  timeCost: 3,
  parallelism: 1,
} as const

const isCookieSecure = process.env.COOKIE_SECURE !== 'false'
const authSecret = process.env.BETTER_AUTH_SECRET?.trim() || process.env.JWT_SECRET?.trim()

export const BETTER_AUTH_SESSION_COOKIES = [
  'better-auth.session_token',
  '__Secure-better-auth.session_token',
] as const

const authOptions: BetterAuthOptions = {
  ...(authSecret ? { secret: authSecret } : {}),
  baseURL:
    process.env.BETTER_AUTH_URL ||
    (process.env.PUBLIC_API_URL ? process.env.PUBLIC_API_URL.trim() : undefined) ||
    (process.env.CF_PAGES_URL ? process.env.CF_PAGES_URL.trim() : undefined) ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined) ||
    (process.env.RENDER_EXTERNAL_URL ? `${process.env.RENDER_EXTERNAL_URL}` : undefined) ||
    `http://localhost:${process.env.PORT || 3000}`,
  basePath: '/api/auth',
  database: {
    dialect: new PostgresDialect({ pool: authPool }),
    type: 'postgres',
    schemaName: 'neon_auth',
  },
  advanced: {
    useSecureCookies: isCookieSecure,
    defaultCookieAttributes: {
      httpOnly: true,
      secure: isCookieSecure,
      sameSite: isCookieSecure ? 'none' : 'lax',
      path: '/',
    },
    database: {
      generateId: 'uuid',
    },
  },
  emailAndPassword: {
    enabled: true,
    password: {
      hash: async (password: string) => hash(password, ARGON2_OPTIONS),
      verify: async ({ hash: hashVal, password }: { hash: string; password: string }) => {
        try {
          if (hashVal && hashVal.startsWith('$argon2')) {
            return await verify(hashVal, password)
          }
          const { verifyPassword } = await import('@better-auth/utils/password')
          return await verifyPassword(hashVal, password)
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
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // 1 day
  },
  trustedOrigins: [
    'http://localhost:5173',
    'http://localhost:3000',
    'http://localhost:3001',
    'http://127.0.0.1:5173',
    'http://localhost',
    'https://localhost',
    'https://smsappbd.vercel.app',
    ...(process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) : []),
    ...(process.env.PUBLIC_FRONTEND_URL ? [process.env.PUBLIC_FRONTEND_URL.trim()] : []),
    ...(process.env.CF_PAGES_URL ? [process.env.CF_PAGES_URL.trim()] : []),
    ...(process.env.BASE_DOMAIN ? [`https://${process.env.BASE_DOMAIN.trim().replace(/^https?:\/\//i, '')}`] : []),
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL.trim()}`] : []),
    ...(process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`]
      : []),
    ...(process.env.PUBLIC_API_URL ? [process.env.PUBLIC_API_URL.trim()] : []),
    ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL.trim()] : []),
  ],
}

export const auth: Auth<BetterAuthOptions> = betterAuth(authOptions)
