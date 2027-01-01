import type { PrismaClient } from '@prisma/client'
import type { Pool } from 'pg'
import type { AppRequest, AppResponse, NextFunction } from '../webRouter'

export type DbKeepAliveMode = 'off' | 'always' | 'office_hours'

export interface DbKeepAliveOptions {
  prisma?: PrismaClient
  pool?: Pool
  intervalMs?: number
  idleThresholdMs?: number
  timeoutMs?: number
  enabled?: boolean
  mode?: DbKeepAliveMode
  scheduleStartHour?: number
  scheduleEndHour?: number
  timeZone?: string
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

import { CircuitBreaker } from './circuitBreaker'

export class DbKeepAlive {
  private timer: ReturnType<typeof setInterval> | null = null
  private lastActivityTimestamp = Date.now()
  private isPinging = false
  private consecutiveFailures = 0
  private readonly breaker = new CircuitBreaker('db-keepalive', { failureThreshold: 3, resetTimeoutMs: 60_000 })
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

    this.scheduleStartHour = options.scheduleStartHour ?? parseHour(process.env.DB_KEEP_ALIVE_START_HOUR, 8)
    this.scheduleEndHour = options.scheduleEndHour ?? parseHour(process.env.DB_KEEP_ALIVE_END_HOUR, 16)
    this.timeZone = (options.timeZone || process.env.DB_KEEP_ALIVE_TZ || 'Asia/Dhaka').trim() || 'Asia/Dhaka'

    this.logVerbose = options.logVerbose ?? process.env.DB_KEEP_ALIVE_VERBOSE === 'true'
  }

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

  public start(): void {
    if (!this.enabled || this.timer) return
    this.timer = setInterval(() => {
      void this.tick()
    }, this.intervalMs)
    if (typeof (this.timer as { unref?: () => void }).unref === 'function') {
      ;(this.timer as { unref: () => void }).unref()
    }
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  public async tick(now: Date = new Date()): Promise<void> {
    if (!this.isWithinActiveWindow(now)) return
    if (this.breaker.getState(now.getTime()) === 'open') return
    const idleMs = now.getTime() - this.lastActivityTimestamp
    if (idleMs < this.idleThresholdMs) return
    const res = await this.ping()
    if (res.ok) this.breaker.recordSuccess()
    else this.breaker.recordFailure(now.getTime())
  }

  public async ping(): Promise<PingResult> {
    if (this.isPinging) return { ok: true, latencyMs: 0 }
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
        if (typeof (id as { unref?: () => void }).unref === 'function') {
          ;(id as { unref: () => void }).unref()
        }
      })

      await Promise.race([pingPromise, timeoutPromise])
      const latencyMs = Math.round((performance.now() - start) * 100) / 100
      this.lastActivityTimestamp = Date.now()
      this.consecutiveFailures = 0
      return { ok: true, latencyMs }
    } catch (err) {
      this.consecutiveFailures++
      const latencyMs = Math.round((performance.now() - start) * 100) / 100
      const message = err instanceof Error ? err.message : String(err)
      return { ok: false, latencyMs, error: message }
    } finally {
      this.isPinging = false
    }
  }

  public createActivityMiddleware() {
    return (req: AppRequest, _res: AppResponse, next: NextFunction): void => {
      const reqPath = req.path || ''
      const isHealthOnly = reqPath === '/health' && req.query?.check !== 'db'
      if (!isHealthOnly) {
        this.recordActivity()
      }
      next()
    }
  }
}
