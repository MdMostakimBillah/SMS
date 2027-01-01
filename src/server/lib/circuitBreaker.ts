export type CircuitState = 'closed' | 'open' | 'half_open'

export interface CircuitBreakerOptions {
  /** Number of consecutive failures before opening the circuit (default: 3). */
  failureThreshold?: number
  /** Cooldown window in ms before allowing a half-open probe (default: 30_000). */
  resetTimeoutMs?: number
}

export class CircuitOpenError extends Error {
  public readonly retryAfterMs: number

  constructor(name: string, retryAfterMs: number) {
    super(`Circuit "${name}" is open; retry in ${Math.ceil(retryAfterMs / 1000)}s`)
    this.name = 'CircuitOpenError'
    this.retryAfterMs = retryAfterMs
  }
}

/**
 * Lightweight per-service circuit breaker that fails fast when an external
 * provider (email, SMS gateway, database keepalive) repeatedly fails.
 */
export class CircuitBreaker {
  public readonly name: string
  private readonly failureThreshold: number
  private readonly resetTimeoutMs: number
  private state: CircuitState = 'closed'
  private failures = 0
  private openUntil = 0
  private halfOpenProbeInFlight = false

  constructor(name: string, opts: CircuitBreakerOptions = {}) {
    this.name = name
    this.failureThreshold = Math.max(1, opts.failureThreshold ?? 3)
    this.resetTimeoutMs = Math.max(1000, opts.resetTimeoutMs ?? 30_000)
  }

  public getState(now = Date.now()): CircuitState {
    if (this.state === 'open' && now >= this.openUntil) {
      return 'half_open'
    }
    return this.state
  }

  public recordSuccess(): void {
    this.failures = 0
    this.openUntil = 0
    this.state = 'closed'
    this.halfOpenProbeInFlight = false
  }

  public recordFailure(now = Date.now()): void {
    this.halfOpenProbeInFlight = false
    this.failures += 1
    if (this.state === 'half_open' || this.failures >= this.failureThreshold) {
      this.state = 'open'
      this.openUntil = now + this.resetTimeoutMs
    }
  }

  public reset(): void {
    this.recordSuccess()
  }

  /**
   * Execute an async operation guarded by the circuit breaker.
   * Throws `CircuitOpenError` immediately when the circuit is open.
   */
  public async execute<T>(
    fn: () => Promise<T>,
    opts?: { isFailureResult?: (result: T) => boolean }
  ): Promise<T> {
    const now = Date.now()
    const current = this.getState(now)

    if (current === 'open') {
      throw new CircuitOpenError(this.name, Math.max(0, this.openUntil - now))
    }

    if (current === 'half_open') {
      if (this.halfOpenProbeInFlight) {
        throw new CircuitOpenError(this.name, 1000)
      }
      this.state = 'half_open'
      this.halfOpenProbeInFlight = true
    }

    try {
      const result = await fn()
      if (opts?.isFailureResult?.(result)) {
        this.recordFailure()
      } else {
        this.recordSuccess()
      }
      return result
    } catch (err) {
      this.recordFailure()
      throw err
    }
  }
}

const MAX_BREAKERS = 200
const registry = new Map<string, CircuitBreaker>()

export function getCircuitBreaker(name: string, opts?: CircuitBreakerOptions): CircuitBreaker {
  let breaker = registry.get(name)
  if (!breaker) {
    if (registry.size >= MAX_BREAKERS) {
      const oldest = registry.keys().next().value
      if (oldest !== undefined) registry.delete(oldest)
    }
    breaker = new CircuitBreaker(name, opts)
    registry.set(name, breaker)
  }
  return breaker
}

export function resetAllCircuitBreakers(): void {
  registry.clear()
}
