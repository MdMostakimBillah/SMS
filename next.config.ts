import type { NextConfig } from 'next'
import fs from 'node:fs'
import path from 'node:path'
import { brandLogoAnimatedSVG } from './src/lib/brandLogo'

// Keep public/favicon.svg synchronized with the shared BrandLogo artwork.
try {
  const faviconPath = path.resolve(process.cwd(), 'public/favicon.svg')
  const faviconSVG = brandLogoAnimatedSVG()
  if (!fs.existsSync(faviconPath) || fs.readFileSync(faviconPath, 'utf8') !== faviconSVG) {
    fs.writeFileSync(faviconPath, faviconSVG)
  }
} catch {
  // Ignore when filesystem is read-only at runtime
}

const versionPath = path.resolve(process.cwd(), 'public/version.txt')
const appVersion = fs.existsSync(versionPath) ? fs.readFileSync(versionPath, 'utf8').trim() : ''

const nextConfig: NextConfig = {
  poweredByHeader: false,
  compress: true,
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts', 'date-fns'],
  },
  serverExternalPackages: ['@node-rs/argon2', '@prisma/client', 'prisma', 'nodemailer', 'multer'],
  outputFileTracingIncludes: {
    '/api/**': ['./apps/api/dist/**/*', './apps/api/node_modules/**/*', './apps/api/prisma/**/*'],
    '/health/**': ['./apps/api/dist/**/*', './apps/api/node_modules/**/*', './apps/api/prisma/**/*'],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        ],
      },
      {
        source: '/models/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/(favicon.svg|icons.svg)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      },
    ]
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion,
    NEXT_PUBLIC_LOGIN_PATH: process.env.NEXT_PUBLIC_LOGIN_PATH || process.env.VITE_LOGIN_PATH || '',
    NEXT_PUBLIC_SUPER_ADMIN_EMAIL:
      process.env.NEXT_PUBLIC_SUPER_ADMIN_EMAIL || process.env.VITE_SUPER_ADMIN_EMAIL || process.env.SUPER_ADMIN_EMAIL || '',
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || process.env.VITE_API_URL || '',
    NEXT_PUBLIC_EMAILJS_SERVICE_ID:
      process.env.NEXT_PUBLIC_EMAILJS_SERVICE_ID || process.env.VITE_EMAILJS_SERVICE_ID || '',
    NEXT_PUBLIC_EMAILJS_TEMPLATE_ID:
      process.env.NEXT_PUBLIC_EMAILJS_TEMPLATE_ID || process.env.VITE_EMAILJS_TEMPLATE_ID || '',
    NEXT_PUBLIC_EMAILJS_PUBLIC_KEY:
      process.env.NEXT_PUBLIC_EMAILJS_PUBLIC_KEY || process.env.VITE_EMAILJS_PUBLIC_KEY || '',
    NEXT_PUBLIC_LICENSE_SECRET:
      process.env.NEXT_PUBLIC_LICENSE_SECRET || process.env.VITE_LICENSE_SECRET || '',
    NEXT_PUBLIC_LICENSE_HEARTBEAT_URL:
      process.env.NEXT_PUBLIC_LICENSE_HEARTBEAT_URL || process.env.VITE_LICENSE_HEARTBEAT_URL || '',
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.VITE_SENTRY_DSN || '',
  },
  turbopack: {},
}

export default nextConfig
