import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { DbKeepAlive } from './db-keepalive.js'
import express from 'express'
import request from 'supertest'
import { createApp } from '../app.js'

describe('DbKeepAlive', () => {
  let mockPrisma: any
  let mockPool: any

  beforeEach(() => {
    vi.useFakeTimers()
    mockPrisma = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    }
    mockPool = {
      query: vi.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }),
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('defaults to office_hours mode outside test env and respects DB_KEEP_ALIVE overrides', () => {
    const prevNodeEnv = process.env.NODE_ENV
    const prevKeepAlive = process.env.DB_KEEP_ALIVE
    try {
      process.env.NODE_ENV = 'production'
      delete process.env.DB_KEEP_ALIVE
      const defaultKA = new DbKeepAlive({ prisma: mockPrisma })
      expect(defaultKA.getMode()).toBe('office_hours')
      defaultKA.start()
      expect(defaultKA.isRunning()).toBe(true)
      defaultKA.stop()

      process.env.DB_KEEP_ALIVE = 'false'
      const offKA = new DbKeepAlive({ prisma: mockPrisma })
      expect(offKA.getMode()).toBe('off')
      offKA.start()
      expect(offKA.isRunning()).toBe(false)

      process.env.DB_KEEP_ALIVE = 'true'
      const alwaysKA = new DbKeepAlive({ prisma: mockPrisma })
      expect(alwaysKA.getMode()).toBe('always')
      alwaysKA.start()
      expect(alwaysKA.isRunning()).toBe(true)
      alwaysKA.stop()
    } finally {
      process.env.NODE_ENV = prevNodeEnv
      if (prevKeepAlive === undefined) delete process.env.DB_KEEP_ALIVE
      else process.env.DB_KEEP_ALIVE = prevKeepAlive
    }
  })

  it('office_hours mode pings only during 08:00-16:00 Asia/Dhaka (8h) and allows default sleep outside office hours', async () => {
    const keepAlive = new DbKeepAlive({
      prisma: mockPrisma,
      mode: 'office_hours',
      timeZone: 'Asia/Dhaka',
      idleThresholdMs: 5_000,
    })

    // 08:05 Asia/Dhaka = 02:05 UTC (inside 8h office hours)
    const morningDhaka = new Date('2026-12-20T02:05:00.000Z')
    vi.setSystemTime(morningDhaka)
    keepAlive.recordActivity()
    const afterIdleMorning = new Date(morningDhaka.getTime() + 6_000)
    vi.setSystemTime(afterIdleMorning)
    await keepAlive.tick(afterIdleMorning)
    expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledTimes(1)

    // 15:59 Asia/Dhaka = 09:59 UTC (last minute of 8h office hours -> pings)
    const lateAfternoonDhaka = new Date('2026-12-20T09:59:00.000Z')
    vi.setSystemTime(lateAfternoonDhaka)
    await keepAlive.tick(lateAfternoonDhaka)
    expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledTimes(2)

    // 16:01 Asia/Dhaka = 10:01 UTC (outside 8h office hours -> no ping, Neon sleeps after 5m)
    const eveningDhaka = new Date('2026-12-20T10:01:00.000Z')
    vi.setSystemTime(eveningDhaka)
    await keepAlive.tick(eveningDhaka)
    expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledTimes(2)

    // 07:55 Asia/Dhaka = 01:55 UTC (before 8 AM -> no ping)
    const preOpenDhaka = new Date('2026-12-21T01:55:00.000Z')
    vi.setSystemTime(preOpenDhaka)
    await keepAlive.tick(preOpenDhaka)
    expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledTimes(2)
  })

  it('initializes with default options and starts/stops cleanly', () => {
    const keepAlive = new DbKeepAlive({
      prisma: mockPrisma,
      enabled: true,
      intervalMs: 10_000,
      idleThresholdMs: 5_000,
    })

    expect(keepAlive.isRunning()).toBe(false)
    keepAlive.start()
    expect(keepAlive.isRunning()).toBe(true)

    keepAlive.stop()
    expect(keepAlive.isRunning()).toBe(false)
  })

  it('skips ping during tick if activity occurred recently', async () => {
    const keepAlive = new DbKeepAlive({
      prisma: mockPrisma,
      enabled: true,
      intervalMs: 10_000,
      idleThresholdMs: 5_000,
    })

    keepAlive.recordActivity()
    // Advance time by 2 seconds (less than idleThreshold of 5s)
    vi.advanceTimersByTime(2000)

    await keepAlive.tick()
    expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled()
  })

  it('triggers ping during tick if idle beyond threshold', async () => {
    const keepAlive = new DbKeepAlive({
      prisma: mockPrisma,
      enabled: true,
      intervalMs: 10_000,
      idleThresholdMs: 5_000,
    })

    // Advance time past the 5s idle threshold
    vi.advanceTimersByTime(6000)

    await keepAlive.tick()
    expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith('SELECT 1')
  })

  it('measures latency and returns ok result on successful ping', async () => {
    const keepAlive = new DbKeepAlive({
      prisma: mockPrisma,
      enabled: true,
    })

    const result = await keepAlive.ping()
    expect(result.ok).toBe(true)
    expect(typeof result.latencyMs).toBe('number')
    expect(result.latencyMs).toBeGreaterThanOrEqual(0)
    expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith('SELECT 1')
  })

  it('falls back to pool.query if prisma is not provided', async () => {
    const keepAlive = new DbKeepAlive({
      pool: mockPool,
      enabled: true,
    })

    const result = await keepAlive.ping()
    expect(result.ok).toBe(true)
    expect(mockPool.query).toHaveBeenCalledWith('SELECT 1')
  })

  it('catches and reports database query failures without throwing', async () => {
    const failingPrisma = {
      $queryRawUnsafe: vi.fn().mockRejectedValue(new Error('Connection reset by peer')),
    }
    const keepAlive = new DbKeepAlive({
      prisma: failingPrisma as any,
      enabled: true,
    })

    const result = await keepAlive.ping()
    expect(result.ok).toBe(false)
    expect(result.error).toContain('Connection reset by peer')
  })

  it('middleware records API activity but ignores plain /health pings', () => {
    const keepAlive = new DbKeepAlive({ enabled: true })
    const initialTime = keepAlive.getLastActivity()

    vi.advanceTimersByTime(1000)
    const middleware = keepAlive.createActivityMiddleware()
    const next = vi.fn()

    // Plain /health ping must NOT reset idle timer
    middleware({ path: '/health', query: {} } as any, {} as any, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(keepAlive.getLastActivity()).toBe(initialTime)

    // Real DB-backed routes & /health?check=db DO reset idle timer
    middleware({ path: '/api/students', query: {} } as any, {} as any, next)
    expect(next).toHaveBeenCalledTimes(2)
    expect(keepAlive.getLastActivity()).toBeGreaterThan(initialTime)
  })
})

describe('Health and DB Watchdog Endpoints', () => {
  let mockPrisma: any
  let keepAlive: DbKeepAlive
  let app: express.Express

  beforeEach(() => {
    mockPrisma = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    }
    keepAlive = new DbKeepAlive({
      prisma: mockPrisma,
      enabled: false,
    })
    app = createApp({
      prisma: mockPrisma,
      jwtSecret: '01234567890123456789012345678901',
      corsOrigin: 'http://localhost:5173',
      dbKeepAlive: keepAlive,
    })
  })

  it('GET /health returns basic ok without touching database', async () => {
    const res = await request(app).get('/health')
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ok')
    expect(res.body.timestamp).toBeDefined()
    expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled()
  })

  it('GET /health?check=db queries database and returns latency', async () => {
    const res = await request(app).get('/health?check=db')
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ok')
    expect(res.body.database).toBe('connected')
    expect(typeof res.body.latencyMs).toBe('number')
    expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith('SELECT 1')
  })

  it('GET /health/db queries database and returns 200 connected', async () => {
    const res = await request(app).get('/health/db')
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ok')
    expect(res.body.database).toBe('connected')
    expect(typeof res.body.latencyMs).toBe('number')
    expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith('SELECT 1')
  })

  it('GET /health/db returns 503 degraded when database fails', async () => {
    mockPrisma.$queryRawUnsafe.mockRejectedValueOnce(new Error('Neon database unreachable'))

    const res = await request(app).get('/health/db')
    expect(res.status).toBe(503)
    expect(res.body.status).toBe('degraded')
    expect(res.body.database).toBe('disconnected')
    expect(res.body.error).toBe('Database ping failed')
  })

  it('GET /health?check=office_hours pings DB inside 8h window and skips DB outside', async () => {
    vi.useFakeTimers()
    try {
      const officeKeepAlive = new DbKeepAlive({
        prisma: mockPrisma,
        mode: 'office_hours',
        timeZone: 'Asia/Dhaka',
      })
      const officeApp = createApp({
        prisma: mockPrisma,
        jwtSecret: '01234567890123456789012345678901',
        corsOrigin: 'http://localhost:3000',
        dbKeepAlive: officeKeepAlive,
      })

      // Inside 8h office hours (10:00 Asia/Dhaka = 04:00 UTC)
      vi.setSystemTime(new Date('2026-12-20T04:00:00.000Z'))
      const activeRes = await request(officeApp).get('/health?check=office_hours')
      expect(activeRes.status).toBe(200)
      expect(activeRes.body.activeWindow).toBe(true)
      expect(activeRes.body.database).toBe('connected')
      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledTimes(1)

      // Outside 8h office hours (17:00 Asia/Dhaka = 11:00 UTC) -> DB not queried
      vi.setSystemTime(new Date('2026-12-20T11:00:00.000Z'))
      const offRes = await request(officeApp).get('/health?check=office_hours')
      expect(offRes.status).toBe(200)
      expect(offRes.body.activeWindow).toBe(false)
      expect(offRes.body.database).toBe('default_auto_suspend')
      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})
