import { proxyToApi, type PagesEnv } from './functions/_shared/proxy'

export interface WorkerEnv extends PagesEnv {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>
  }
}

/**
 * Cloudflare Worker entry for `somonnoy` (Workers + Static Assets):
 * - `/api/*` and `/health*` are proxied same-origin to `env.API_ORIGIN`
 * - All other routes fall through to Cloudflare's Static Assets / SPA handler
 */
export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (
      pathname.startsWith('/api/') ||
      pathname === '/health' ||
      pathname.startsWith('/health/')
    ) {
      return proxyToApi({ request, env })
    }
    return env.ASSETS.fetch(request)
  },
}
