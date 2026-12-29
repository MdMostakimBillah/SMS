# Cloudflare Deployment Guide (Workers + Static Assets / Pages + Node.js API)

This guide covers switching **Vercel** to **Cloudflare** (on a free `*.workers.dev` or `*.pages.dev` domain now, or a custom domain later) while keeping **Neon PostgreSQL** and **Cloudflare R2** unchanged.

## Architecture

1. **Frontend (Cloudflare Workers Static Assets / Pages):** Built via `npm run build:pages` into `dist/` using `vite.pages.config.ts`, `index.html`, and `src/main.pages.tsx`.
2. **Same-Origin API Proxy:**
   - **Workers + Static Assets (`wrangler.toml` + `worker.ts`)**: Serves `dist/` at the edge (`not_found_handling = "single-page-application"`) and routes `/api/*` and `/health*` through `worker.ts` → `functions/_shared/proxy.ts` to `API_ORIGIN`.
   - **Pages Functions (`functions/api/[[path]].ts`, `functions/health.ts`)**: Same proxy logic if deploying to Cloudflare Pages.
   - `public/_headers` applies CSP, HSTS, `X-Frame-Options`, `X-Content-Type-Options`, and asset caching rules.
3. **Backend (`apps/api`):** Runs in Node.js (e.g., Render, VPS, or Docker via `apps/api/Dockerfile`) so `@node-rs/argon2`, Prisma, `DbKeepAlive`, `nodemailer`, Neon PostgreSQL, and Cloudflare R2 continue working without changes.

---

## Step 1: Deploy Standalone Backend (`apps/api`)

Deploy `apps/api` (Docker using `apps/api/Dockerfile`, or Render/VPS running `npm ci && npm run db:generate && npm run build && npm start` inside `apps/api`) with your existing Neon & R2 environment variables:

```env
DATABASE_URL=...
DIRECT_URL=...
JWT_SECRET=...
COOKIE_SECURE=true
PORT=3001
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_MEDIA_BUCKET=...
SMTP_HOST=...
SMTP_PORT=465
SMTP_USER=...
SMTP_PASS=...
SMTP_FROM=...
CORS_ORIGIN=https://<your-project>.pages.dev
PUBLIC_FRONTEND_URL=https://<your-project>.pages.dev
BETTER_AUTH_URL=https://<your-project>.pages.dev
```

---

## Step 2: Deploy Frontend on Cloudflare (`somonnoy` Worker + Static Assets)

1. Go to **Cloudflare Dashboard → Compute → Workers & Pages → `somonnoy`** (or **Create → Import a repository** → `MdMostakimBillah/SMS`).
2. Under **Settings → Build**, set:
   - **Build command:** `npm run build:pages`
   - **Deploy command:** `npx wrangler deploy`
   - **Root directory:** `/`
3. Under **Settings → Variables and Secrets**, add:
   - `API_ORIGIN` = `https://<your-api-host>` (e.g. `https://edutech-api-86tl.onrender.com`, no trailing slash)
   - `VITE_LOGIN_PATH` = `/<your-secret-login-path>`
   - `VITE_SUPER_ADMIN_EMAIL` = `<your-super-admin-email>`
   - `VITE_BASE_DOMAIN` = *(leave unset on `*.workers.dev` / `*.pages.dev`; set to your custom domain like `edutech.pro.bd` when attached)*
4. Trigger **Retry deployment** / deploy. Your app will be live on `https://somonnoy.<your-subdomain>.workers.dev`.

---

## Step 3: GitHub Keep-Alive Workflow (Optional)

In GitHub **Repository Settings → Secrets and variables → Actions → Variables**, set:
- `APP_URL` = `https://<your-project>.pages.dev` (or your custom domain once added)

So `.github/workflows/neon-office-hours-keepalive.yml` pings `${APP_URL}/health?check=office_hours`.

---

## Step 4: What Works Now vs. When You Add a Custom Domain

### Free `*.pages.dev` domain (Active Immediately)
- **SSL:** Automatic HTTPS edge certificate on `*.pages.dev`.
- **CDN:** Global Cloudflare edge caching on `/assets/*`, `/models/*`, and static files via `public/_headers`.
- **DDoS:** Cloudflare's automatic L3/L4/L7 edge DDoS mitigation.

### Custom Domain (DNS, WAF, Full SSL) — When Ready
1. In **Cloudflare Dashboard**, add your domain (or subdomain zone) and point its registrar nameservers to Cloudflare.
2. In **Workers & Pages → `<your-project>` → Custom domains**, add your domain (e.g. `edutech.pro.bd`). Cloudflare creates the proxied (Orange Cloud) DNS CNAME record automatically.
3. Configure **SSL/TLS → Overview**: set to **Full (Strict)**.
4. Configure **Security → WAF / Custom Rules** & **DDoS**:
   - Rate-limit `/api/auth/*` (e.g., burst protection on login/OTP endpoints).
   - Enable **Cloudflare Managed Ruleset** / **Bot Fight Mode**.
5. Set `VITE_BASE_DOMAIN=<your-domain>` in Cloudflare Pages and add `https://<your-domain>` to `CORS_ORIGIN`, `PUBLIC_FRONTEND_URL`, and `BETTER_AUTH_URL` on `apps/api`.
