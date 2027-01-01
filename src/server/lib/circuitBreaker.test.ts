import { describe, it, expect, beforeEach, vi } from 'vitest'
import { CircuitBreaker, CircuitOpenError, getCircuitBreaker, resetAllCircuitBreakers } from './circuitBreaker'

describe('CircuitBreaker', () => {
  beforeEach(() => {
    resetAllCircuitBreakers()
    vi.useRealTimers()
  })

  it('opens after hitting failureThreshold and fails fast until resetTimeout', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T00:00:00Z'))

    const cb = new CircuitBreaker('brevo', { failureThreshold: 2, resetTimeoutMs: 5000 })
    await expect(cb.execute(async () => { throw new Error('down') })).rejects.toThrow('down')
    expect(cb.getState()).toBe('closed')

    await expect(cb.execute(async () => { throw new Error('still down') })).rejects.toThrow('still down')
    expect(cb.getState()).toBe('open')

    await expect(cb.execute(async () => 'should-not-run')).rejects.toThrow(CircuitOpenError)

    vi.advanceTimersByTime(5000)
    expect(cb.getState()).toBe('half_open')

    await expect(cb.execute(async () => 'recovered')).resolves.toBe('recovered')
    expect(cb.getState()).toBe('closed')
  })

  it('supports soft failure predicates without throwing', async () => {
    const cb = getCircuitBreaker('sms:test', { failureThreshold: 2, resetTimeoutMs: 5000 })
    await cb.execute(async () => ({ ok: false }), { isFailureResult: (r) => !r.ok })
    await cb.execute(async () => ({ ok: false }), { isFailureResult: (r) => !r.ok })
    expect(cb.getState()).toBe('open')
  })
})
