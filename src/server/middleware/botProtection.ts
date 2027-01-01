import type { AppRequest, AppResponse, NextFunction, RouteHandler } from '../webRouter'
import { CircuitOpenError, getCircuitBreaker } from '../lib/circuitBreaker'

const SCANNER_UA_RE = /\b(sqlmap|nikto|nessus|masscan|acunetix|zgrab|dirbuster|gobuster|wpscan|nuclei)\b/i

/**
 * Blocks known automated vulnerability scanners and empty-UA POST bots in production
 * while allowing Vitest / automated tests cleanly.
 */
export function blockAutomatedBots(): RouteHandler {
  return (req: AppRequest, res: AppResponse, next: NextFunction) => {
    const ua = String(req.headers['user-agent'] || '').trim()
    if (SCANNER_UA_RE.test(ua)) {
      return res.status(403).json({ error: 'Automated scanner traffic blocked' })
    }
    if (!ua && process.env.VITEST !== 'true' && process.env.NODE_ENV === 'production') {
      return res.status(403).json({ error: 'Missing User-Agent header' })
    }
    next()
  }
}

/**
 * Verifies Cloudflare Turnstile token when `TURNSTILE_SECRET_KEY` is configured.
 * Passes through seamlessly when unconfigured (local dev / test environments).
 */
export function verifyTurnstileIfConfigured(): RouteHandler {
  return async (req: AppRequest, res: AppResponse, next: NextFunction) => {
    const secret = process.env.TURNSTILE_SECRET_KEY?.trim()
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
    if (!secret || !siteKey || process.env.VITEST === 'true') {
      return next()
    }

    const body = (req.body || {}) as Record<string, unknown>
    const token =
      (typeof body.turnstileToken === 'string' && body.turnstileToken.trim()) ||
      (typeof body['cf-turnstile-response'] === 'string' && body['cf-turnstile-response'].trim()) ||
      (typeof req.headers['x-turnstile-token'] === 'string' && req.headers['x-turnstile-token'].trim()) ||
      ''

    if (!token) {
      return res.status(400).json({
        error: 'Bot verification challenge is required',
        code: 'TURNSTILE_REQUIRED',
      })
    }

    const breaker = getCircuitBreaker('cloudflare-turnstile', { failureThreshold: 3, resetTimeoutMs: 30_000 })
    try {
      const outcome = await breaker.execute(async () => {
        const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            secret,
            response: token,
            ...(req.ip && req.ip !== 'unknown' ? { remoteip: req.ip } : {}),
          }).toString(),
          signal: AbortSignal.timeout(5000),
        })
        if (!verifyRes.ok) {
          throw new Error(`Turnstile siteverify HTTP ${verifyRes.status}`)
        }
        return (await verifyRes.json()) as { success?: boolean }
      })

      if (!outcome?.success) {
        return res.status(403).json({
          error: 'Bot verification failed. Please retry.',
          code: 'TURNSTILE_FAILED',
        })
      }
      next()
    } catch (err) {
      if (err instanceof CircuitOpenError) {
        // Fail open only if Turnstile upstream is experiencing an outage so schools are not locked out
        return next()
      }
      return res.status(503).json({ error: 'Unable to complete bot verification right now' })
    }
  }
}
