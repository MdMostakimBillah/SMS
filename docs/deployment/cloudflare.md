# Cloudflare Workers & Pages Deployment (100% Next.js via OpenNext)

SOMONNOY runs entirely as a unified Next.js App Router application deployed to **Cloudflare Workers & Static Assets** via `@opennextjs/cloudflare` — with no separate Node.js/Express server, no Render service, and no Vercel deployment.

## Architecture

- **Frontend & SSR:** Next.js App Router (`app/`) + React 19 + Tailwind CSS, served from `.open-next/assets` via Cloudflare Static Assets (`ASSETS` binding).
- **Backend API (`/api/*`, `/health*`):** Native Next.js Route Handlers (`app/api/[[...slug]]/route.ts`, `app/health/[[...slug]]/route.ts`) backed by `src/server/` (pure Web-Standard `Request`/`Response` router, Better Auth Web handler, WASM Argon2id via `hash-wasm`, and Prisma ORM with `@prisma/adapter-pg`).
- **Database:** PostgreSQL / Neon (`DATABASE_URL`).
- **Object Storage:** Cloudflare R2 via S3-compatible API (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_MEDIA_BUCKET`).
- **Email (OTP / Security):** HTTPS port-443 email providers (`BREVO_API_KEY`, `RESEND_API_KEY`, or `EMAIL_WEBHOOK_URL`).

## Build & Local Cloudflare Preview

```bash
# Build Next.js + OpenNext Cloudflare bundle (.open-next/worker.js + .open-next/assets)
npm run build:cf

# Run locally inside Cloudflare workerd runtime
npm run preview
```

## Deploy to Cloudflare Workers

```bash
# Authenticate Wrangler once
npx wrangler login

# Set runtime secrets on the Worker
npx wrangler secret put DATABASE_URL
npx wrangler secret put JWT_SECRET
npx wrangler secret put SUPER_ADMIN_EMAIL
npx wrangler secret put SUPER_ADMIN_PASSWORD
npx wrangler secret put SUPER_ADMIN_SECURITY_PIN

# Build & deploy
npm run deploy
```

For Cloudflare Workers Builds (Git integration):
- **Build command:** `npm run build:cf`
- **Deploy command:** `npx wrangler deploy`
