import type { PrismaClient } from '@prisma/client'
import type { Pool } from 'pg'
import type { Request, Response, NextFunction } from 'express'

export type DbKeepAliveMode = 'off' | 'always' | 'office_hours'

export interface DbKeepAliveOptions {
  prisma?: PrismaClient
  pool?: Pool
  /**
   * Interval between heartbeat checks in milliseconds.
   * Default: 210,000 ms (3.5 minutes, safely below Neon's 5-minute auto-suspend window).
   */
  intervalMs?: number
  /**
   * Maximum idle time before triggering a keep-alive query.
   * Default: 180,000 ms (3 minutes). If real traffic was handled within this window,
   * the keepalive query is skipped.
   */
  idleThresholdMs?: number
  /**
   * Timeout for the keepalive query in milliseconds.
   * Default: 10,000 ms.
   */
  timeoutMs?: number
  /**
   * Legacy boolean toggle: `true` enables `'always'` mode unless `mode` is provided; `false` forces `'off'`.
   */
  enabled?: boolean
  /**
   * Keep-alive schedule mode:
   * - `'office_hours'` (default outside test): pings only during `[scheduleStartHour, scheduleEndHour)` in `timeZone`
   * - `'always'`: pings 24/7
   * - `'off'`: disabled (Neon sleeps after 5 minutes of inactivity)
   */
  mode?: DbKeepAliveMode
  /** Inclusive start hour (0-23) for `'office_hours'` mode. Default: 8 (8:00 AM). */
  scheduleStartHour?: number
  /** Exclusive end hour (0-23) for `'office_hours'` mode. Default: 16 (4:00 PM — 8h active window). */
  scheduleEndHour?: number
  /** IANA timezone for `'office_hours'` mode. Default: `'Asia/Dhaka'`. */
  timeZone?: string
  /**
   * Whether to log every heartbeat ping (default: false, logs only state changes & errors).
   */
  logVerbose?: boolean
}

export interface PingResult {
  ok: boolean
  latencyMs: number
  error?: string
}

function parseHour(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 0 || n > 23) return fallback
  return n
}

function resolveMode(options: DbKeepAliveOptions): DbKeepAliveMode {
  if (options.mode) return options.mode
  if (options.enabled === false) return 'off'
  if (options.enabled === true) return 'always'
  if (process.env.NODE_ENV === 'test') return 'off'

  const raw = (process.env.DB_KEEP_ALIVE || '').trim().toLowerCase()
  if (raw === 'false' || raw === 'off' || raw === '0') return 'off'
  if (raw === 'true' || raw === 'always' || raw === '1') return 'always'
  return 'office_hours'
}

export function getHourInTimeZone(date: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      hourCycle: 'h23',
    }).formatToParts(date)
    const hourVal = Number(parts.find((p) => p.type === 'hour')?.value)
    if (Number.isFinite(hourVal)) {
      return hourVal === 24 ? 0 : hourVal
    }
  } catch {
    // Fallback to UTC hour if an invalid IANA timezone was configured
  }
  return date.getUTCHours()
}

export class DbKeepAlive {
  private timer: NodeJS.Timeout | null = null
  private lastActivityTimestamp = Date.now()
  private isPinging = false
  private consecutiveFailures = 0
  private readonly intervalMs: number
  private readonly idleThresholdMs: number
  private readonly timeoutMs: number
  private readonly mode: DbKeepAliveMode
  private readonly enabled: boolean
  private readonly scheduleStartHour: number
  private readonly scheduleEndHour: number
  private readonly timeZone: string
  private readonly logVerbose: boolean
  private readonly prisma?: PrismaClient
  private readonly pool?: Pool

  constructor(options: DbKeepAliveOptions = {}) {
    this.prisma = options.prisma
    this.pool = options.pool

    const envInterval = Number(process.env.DB_KEEP_ALIVE_INTERVAL_MS)
    this.intervalMs = options.intervalMs ?? (Number.isFinite(envInterval) && envInterval > 0 ? envInterval : 210_000)

    const envIdle = Number(process.env.DB_KEEP_ALIVE_IDLE_THRESHOLD_MS)
    this.idleThresholdMs = options.idleThresholdMs ?? (Number.isFinite(envIdle) && envIdle > 0 ? envIdle : 180_000)

    this.timeoutMs = options.timeoutMs ?? 10_000

    this.mode = resolveMode(options)
    this.enabled = this.mode !== 'off'

    this.scheduleStartHour =
      options.scheduleStartHour ?? parseHour(process.env.DB_KEEP_ALIVE_START_HOUR, 8)
    this.scheduleEndHour =
      options.scheduleEndHour ?? parseHour(process.env.DB_KEEP_ALIVE_END_HOUR, 16)
    this.timeZone = (options.timeZone || process.env.DB_KEEP_ALIVE_TZ || 'Asia/Dhaka').trim() || 'Asia/Dhaka'

    this.logVerbose =
      options.logVerbose ?? (process.env.DB_KEEP_ALIVE_VERBOSE === 'true')
  }

  /**
   * Returns true if keep-alive is permitted to keep the database warm at `now`.
   */
  public isWithinActiveWindow(now: Date = new Date()): boolean {
    if (this.mode === 'off') return false
    if (this.mode === 'always') return true

    const hour = getHourInTimeZone(now, this.timeZone)
    if (this.scheduleStartHour === this.scheduleEndHour) return true
    if (this.scheduleStartHour < this.scheduleEndHour) {
      return hour >= this.scheduleStartHour && hour < this.scheduleEndHour
    }
    return hour >= this.scheduleStartHour || hour < this.scheduleEndHour
  }

  /**
   * Record database or API activity so keepalive skips when active traffic is present.
   */
  public recordActivity(): void {
    this.lastActivityTimestamp = Date.now()
  }

  public getLastActivity(): number {
    return this.lastActivityTimestamp
  }

  public getMode(): DbKeepAliveMode {
    return this.mode
  }

  public isRunning(): boolean {
    return this.timer !== null
  }

  /**
   * Start the background heartbeat keepalive loop.
   */
  public start(): void {
    if (!this.enabled || this.timer) return

    const scheduleDesc =
      this.mode === 'office_hours'
        ? `, officeHours: ${String(this.scheduleStartHour).padStart(2, '0')}:00-${String(this.scheduleEndHour).padStart(2, '0')}:00 ${this.timeZone}`
        : ', mode: always'

    console.log(
      `[db-keepalive] Started Neon database keepalive (interval: ${Math.round(this.intervalMs / 1000)}s, idleThreshold: ${Math.round(this.idleThresholdMs / 1000)}s${scheduleDesc})`
    )

    this.timer = setInterval(() => {
      void this.tick()
    }, this.intervalMs)

    this.timer.unref()
  }

  /**
   * Stop the background keepalive loop (for graceful shutdown or test teardown).
   */
  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  /**
   * Periodic tick: outside office hours lets Neon scale to zero after 5 min;
   * inside office hours, pings if idle longer than `idleThresholdMs`.
   */
  public async tick(now: Date = new Date()): Promise<void> {
    if (!this.isWithinActiveWindow(now)) {
      if (this.logVerbose) {
        console.log('[db-keepalive] Outside office hours — allowing Neon to auto-suspend.')
      }
      return
    }

    const idleMs = now.getTime() - this.lastActivityTimestamp
    if (idleMs < this.idleThresholdMs) {
      if (this.logVerbose) {
        console.log(`[db-keepalive] Skipping ping: active query handled ${Math.round(idleMs / 1000)}s ago.`)
      }
      return
    }

    await this.ping()
  }

  /**
   * Run a lightweight scalar query (SELECT 1) against Prisma and/or pg Pool.
   */
  public async ping(): Promise<PingResult> {
    if (this.isPinging) {
      return { ok: true, latencyMs: 0 }
    }

    this.isPinging = true
    const start = performance.now()

    try {
      const pingPromise = (async () => {
        if (this.prisma) {
          await this.prisma.$queryRawUnsafe('SELECT 1')
        } else if (this.pool) {
          await this.pool.query('SELECT 1')
        }
      })()

      const timeoutPromise = new Promise<never>((_, reject) => {
        const id = setTimeout(() => {
          clearTimeout(id)
          reject(new Error(`Database keepalive timed out after ${this.timeoutMs}ms`))
        }, this.timeoutMs)
        id.unref?.()
      })

      await Promise.race([pingPromise, timeoutPromise])

      const latencyMs = Math.round((performance.now() - start) * 100) / 100
      this.lastActivityTimestamp = Date.now()

      if (this.consecutiveFailures > 0) {
        console.log(
          `[db-keepalive] Database connection restored after ${this.consecutiveFailures} failure(s) (latency: ${latencyMs}ms)`
        )
        this.consecutiveFailures = 0
      } else if (this.logVerbose) {
        console.log(`[db-keepalive] Heartbeat successful (latency: ${latencyMs}ms)`)
      }

      return { ok: true, latencyMs }
    } catch (err) {
      this.consecutiveFailures++
      const latencyMs = Math.round((performance.now() - start) * 100) / 100
      const message = err instanceof Error ? err.message : String(err)

      console.warn(
        `[db-keepalive] Heartbeat ping failed (attempt #${this.consecutiveFailures}): ${message}`
      )

      return { ok: false, latencyMs, error: message }
    } finally {
      this.isPinging = false
    }
  }

  /**
   * Express middleware to automatically track database-backed API traffic
   * (ignores lightweight `/health` pings that do not query PostgreSQL).
   */
  public createActivityMiddleware() {
    return (req: Request, _res: Response, next: NextFunction): void => {
      const reqPath = req.path || ''
      const isHealthOnly = reqPath === '/health' && req.query?.check !== 'db'
      if (!isHealthOnly) {
        this.recordActivity()
      }
      next()
    }
  }
}
