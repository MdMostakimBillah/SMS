/**
 * Pure Web-Standard router for Next.js App Router & Cloudflare Workers.
 * Replaces Express, node:http, cookie-parser, cors, helmet, and express-rate-limit
 * with zero Node HTTP server dependencies.
 */

export interface CookieOptions {
  httpOnly?: boolean
  secure?: boolean
  sameSite?: 'lax' | 'strict' | 'none'
  path?: string
  maxAge?: number // milliseconds (Express convention)
  expires?: Date
}

export interface AppRequest {
  method: string
  path: string
  originalUrl: string
  url: URL
  rawRequest: Request
  headers: Record<string, string>
  rawHeaders: Headers
  cookies: Record<string, string>
  query: Record<string, string>
  params: Record<string, string>
  body: any
  ip: string
  userId?: string
  userRole?: string
  schoolId?: string | null
  sessionId?: string
  userName?: string
  get(name: string): string | undefined
  formData(): Promise<FormData>
  arrayBuffer(): Promise<ArrayBuffer>
}

export class AppResponse {
  private _status = 200
  private _headers = new Headers()
  private _ended = false
  private _headersSent = false
  private _body: BodyInit | null = null
  private _directResponse: Response | null = null

  get statusCode(): number {
    return this._status
  }

  set statusCode(code: number) {
    this._status = code
  }

  get headersSent(): boolean {
    return this._headersSent
  }

  get writableEnded(): boolean {
    return this._ended
  }

  status(code: number): this {
    this._status = code
    return this
  }

  setHeader(name: string, value: string | number | readonly string[]): this {
    if (Array.isArray(value)) {
      this._headers.delete(name)
      for (const v of value) this._headers.append(name, String(v))
    } else {
      this._headers.set(name, String(value))
    }
    return this
  }

  set(name: string, value: string): this {
    this._headers.set(name, value)
    return this
  }

  append(name: string, value: string): this {
    this._headers.append(name, value)
    return this
  }

  type(contentType: string): this {
    const resolved = contentType === 'json' ? 'application/json' : contentType
    this._headers.set('Content-Type', resolved)
    return this
  }

  cookie(name: string, value: string, opts: CookieOptions = {}): this {
    const parts = [`${name}=${encodeURIComponent(value)}`]
    parts.push(`Path=${opts.path || '/'}`)
    if (opts.maxAge !== undefined) {
      const secs = Math.max(0, Math.floor(opts.maxAge / 1000))
      parts.push(`Max-Age=${secs}`)
    }
    if (opts.expires) {
      parts.push(`Expires=${opts.expires.toUTCString()}`)
    }
    if (opts.httpOnly) parts.push('HttpOnly')
    if (opts.secure) parts.push('Secure')
    if (opts.sameSite) {
      const s = opts.sameSite.charAt(0).toUpperCase() + opts.sameSite.slice(1).toLowerCase()
      parts.push(`SameSite=${s}`)
    }
    this._headers.append('Set-Cookie', parts.join('; '))
    return this
  }

  clearCookie(name: string, opts: CookieOptions = {}): this {
    return this.cookie(name, '', {
      ...opts,
      maxAge: 0,
      expires: new Date(0),
    })
  }

  json(data: unknown): this {
    if (this._ended) return this
    if (!this._headers.has('Content-Type')) {
      this._headers.set('Content-Type', 'application/json; charset=utf-8')
    }
    this._body = JSON.stringify(data)
    this._headersSent = true
    this._ended = true
    return this
  }

  send(body: string | Uint8Array | Buffer | ArrayBuffer | unknown): this {
    if (this._ended) return this
    if (body === undefined || body === null) {
      this._body = null
    } else if (typeof body === 'string' || body instanceof Uint8Array || body instanceof ArrayBuffer) {
      this._body = body as BodyInit
    } else if (typeof Buffer !== 'undefined' && Buffer.isBuffer(body)) {
      this._body = new Uint8Array(body)
    } else {
      return this.json(body)
    }
    this._headersSent = true
    this._ended = true
    return this
  }

  end(body?: string | Uint8Array | Buffer): this {
    if (this._ended) return this
    if (body !== undefined) {
      this._body = typeof Buffer !== 'undefined' && Buffer.isBuffer(body) ? new Uint8Array(body) : (body as BodyInit)
    }
    this._headersSent = true
    this._ended = true
    return this
  }

  sendStream(stream: ReadableStream<Uint8Array> | null): this {
    if (this._ended) return this
    this._body = stream
    this._headersSent = true
    this._ended = true
    return this
  }

  sendResponse(webRes: Response): this {
    if (this._ended) return this
    this._directResponse = webRes
    this._headersSent = true
    this._ended = true
    return this
  }

  toWebResponse(method = 'GET'): Response {
    if (this._directResponse) {
      const mergedHeaders = new Headers(this._directResponse.headers)
      // Preserve any security/CORS headers applied by middleware before the handler
      this._headers.forEach((v, k) => {
        if (k.toLowerCase() === 'set-cookie') {
          mergedHeaders.append(k, v)
        } else if (!mergedHeaders.has(k)) {
          mergedHeaders.set(k, v)
        }
      })
      return new Response(method === 'HEAD' ? null : this._directResponse.body, {
        status: this._directResponse.status,
        statusText: this._directResponse.statusText,
        headers: mergedHeaders,
      })
    }

    const noBody = this._status === 204 || this._status === 304 || method === 'HEAD'
    return new Response(noBody ? null : this._body, {
      status: this._status,
      headers: this._headers,
    })
  }
}

export type NextFunction = (err?: unknown) => void
export type RouteHandler = (req: AppRequest, res: AppResponse, next: NextFunction) => unknown | Promise<unknown>
export type ErrorHandler = (err: unknown, req: AppRequest, res: AppResponse, next: NextFunction) => unknown | Promise<unknown>

interface CompiledPattern {
  paramNames: string[]
  isWildcard: boolean
  regex: RegExp
}

function compilePattern(pattern: string, prefixMatch: boolean): CompiledPattern {
  const paramNames: string[] = []
  let normalized = pattern === '/' ? '' : pattern.replace(/\/+$/, '')
  if (!normalized.startsWith('/')) normalized = normalized ? `/${normalized}` : ''

  if (normalized === '' || normalized === '/*') {
    return {
      paramNames: [],
      isWildcard: true,
      regex: prefixMatch ? /^(?:\/(.*))?$/ : /^\/?$/,
    }
  }

  const segments = normalized.slice(1).split('/')
  const regexParts: string[] = []
  let isWildcard = false

  for (const seg of segments) {
    if (seg === '*') {
      isWildcard = true
      regexParts.push('(?:/.*)?')
      break
    }
    if (seg.startsWith(':')) {
      const name = seg.slice(1).replace(/\?$/, '')
      paramNames.push(name)
      regexParts.push('/([^/]+)')
    } else {
      regexParts.push(`/${seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
    }
  }

  const source = isWildcard
    ? `^${regexParts.join('')}$`
    : prefixMatch
      ? `^${regexParts.join('')}(?:/(.*))?$`
      : `^${regexParts.join('')}/?$`

  return { paramNames, isWildcard, regex: new RegExp(source) }
}

interface Layer {
  method: string | null // null = middleware (.use)
  pattern: string
  compiled: CompiledPattern
  handlers: Array<RouteHandler | ErrorHandler | AppRouter>
  isErrorHandler: boolean
}

export class AppRouter {
  private layers: Layer[] = []

  use(pathOrHandler: string | RouteHandler | ErrorHandler | AppRouter, ...rest: Array<RouteHandler | ErrorHandler | AppRouter>): this {
    if (typeof pathOrHandler === 'string') {
      const compiled = compilePattern(pathOrHandler, true)
      for (const h of rest) {
        this.layers.push({
          method: null,
          pattern: pathOrHandler,
          compiled,
          handlers: [h],
          isErrorHandler: typeof h === 'function' && h.length === 4,
        })
      }
    } else {
      const compiled = compilePattern('/', true)
      for (const h of [pathOrHandler, ...rest]) {
        this.layers.push({
          method: null,
          pattern: '/',
          compiled,
          handlers: [h],
          isErrorHandler: typeof h === 'function' && h.length === 4,
        })
      }
    }
    return this
  }

  private addRoute(method: string, pattern: string, ...handlers: RouteHandler[]): this {
    const compiled = compilePattern(pattern, false)
    this.layers.push({
      method,
      pattern,
      compiled,
      handlers,
      isErrorHandler: false,
    })
    return this
  }

  get(pattern: string, ...handlers: RouteHandler[]): this {
    return this.addRoute('GET', pattern, ...handlers)
  }
  post(pattern: string, ...handlers: RouteHandler[]): this {
    return this.addRoute('POST', pattern, ...handlers)
  }
  put(pattern: string, ...handlers: RouteHandler[]): this {
    return this.addRoute('PUT', pattern, ...handlers)
  }
  patch(pattern: string, ...handlers: RouteHandler[]): this {
    return this.addRoute('PATCH', pattern, ...handlers)
  }
  delete(pattern: string, ...handlers: RouteHandler[]): this {
    return this.addRoute('DELETE', pattern, ...handlers)
  }
  all(pattern: string, ...handlers: RouteHandler[]): this {
    return this.addRoute('ALL', pattern, ...handlers)
  }

  async dispatch(req: AppRequest, res: AppResponse, incomingErr?: unknown): Promise<unknown> {
    let idx = 0
    let currentErr: unknown = incomingErr

    const runLayer = async (): Promise<void> => {
      while (idx < this.layers.length && !res.writableEnded) {
        const layer = this.layers[idx++]

        if (currentErr !== undefined) {
          if (!layer.isErrorHandler) continue
          const errFn = layer.handlers[0] as ErrorHandler
          let nextCalled = false
          let nextErr: unknown = undefined
          const next: NextFunction = (e?: unknown) => {
            nextCalled = true
            nextErr = e
          }
          try {
            await errFn(currentErr, req, res, next)
          } catch (e) {
            nextCalled = true
            nextErr = e
          }
          if (!nextCalled || res.writableEnded) {
            currentErr = undefined
            return
          }
          currentErr = nextErr
          continue
        }

        if (layer.isErrorHandler) continue

        if (layer.method !== null && layer.method !== 'ALL') {
          const reqMethod = req.method.toUpperCase()
          const matchesHead = reqMethod === 'HEAD' && layer.method === 'GET'
          if (reqMethod !== layer.method && !matchesHead) continue
        }

        const match = layer.compiled.regex.exec(req.path)
        if (!match) continue

        const prevParams = req.params
        const prevPath = req.path
        const captured: Record<string, string> = { ...prevParams }
        layer.compiled.paramNames.forEach((name, i) => {
          const raw = match[i + 1]
          if (raw !== undefined) {
            try {
              captured[name] = decodeURIComponent(raw)
            } catch {
              captured[name] = raw
            }
          }
        })
        req.params = captured

        if (layer.method === null) {
          // Middleware / mounted sub-router: strip matched prefix when path !== '/'
          const norm = layer.pattern === '/' ? '' : layer.pattern.replace(/\/+$/, '')
          if (norm && norm !== '/*') {
            const remainder = req.path.slice(norm.length)
            req.path = remainder ? (remainder.startsWith('/') ? remainder : `/${remainder}`) : '/'
          }
        }

        let nextCalled = true
        for (const h of layer.handlers) {
          if (res.writableEnded) break
          nextCalled = false
          let nextErr: unknown = undefined
          const next: NextFunction = (e?: unknown) => {
            nextCalled = true
            nextErr = e
          }
          try {
            if (h instanceof AppRouter) {
              const subErr = await h.dispatch(req, res)
              if (subErr !== undefined) {
                nextCalled = true
                nextErr = subErr
              } else if (!res.writableEnded) {
                nextCalled = true
              }
            } else {
              await (h as RouteHandler)(req, res, next)
            }
          } catch (e) {
            nextCalled = true
            nextErr = e
          }

          if (nextErr !== undefined) {
            currentErr = nextErr
            nextCalled = true
            break
          }
          if (!nextCalled || res.writableEnded) {
            break
          }
        }

        req.params = prevParams
        req.path = prevPath

        if (!nextCalled && !res.writableEnded && currentErr === undefined) {
          return
        }
      }
    }

    await runLayer()
    return currentErr
  }
}

export function Router(): AppRouter {
  return new AppRouter()
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const result: Record<string, string> = {}
  if (!cookieHeader) return result
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    const key = part.slice(0, eq).trim()
    const rawVal = part.slice(eq + 1).trim()
    if (!key) continue
    try {
      result[key] = decodeURIComponent(rawVal)
    } catch {
      result[key] = rawVal
    }
  }
  return result
}

export function resolveClientIp(headers: Headers): string {
  const cfIp = headers.get('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp
  const vercelIp = headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
  if (vercelIp) return vercelIp
  const realIp = headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || '127.0.0.1'
}

export const MAX_REQUEST_BODY_BYTES = 52 * 1024 * 1024

export async function createAppRequest(request: Request): Promise<{ req?: AppRequest; errorResponse?: Response }> {
  const url = new URL(request.url)
  const method = request.method.toUpperCase()
  const headers: Record<string, string> = {}
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value
  })

  const query: Record<string, string> = {}
  url.searchParams.forEach((value, key) => {
    query[key] = value
  })

  const cookies = parseCookies(request.headers.get('cookie'))
  const contentType = (headers['content-type'] || '').toLowerCase()

  let body: unknown = {}
  const declaredLen = Number(headers['content-length'] || '0')
  if (Number.isFinite(declaredLen) && declaredLen > MAX_REQUEST_BODY_BYTES) {
    return {
      errorResponse: new Response(JSON.stringify({ error: 'Request payload too large' }), {
        status: 413,
        headers: { 'Content-Type': 'application/json' },
      }),
    }
  }

  // Leave multipart/form-data unconsumed so route handlers can call req.formData() cleanly
  if (
    method !== 'GET' &&
    method !== 'HEAD' &&
    request.body &&
    !contentType.includes('multipart/form-data')
  ) {
    if (contentType.includes('application/json') || contentType.includes('+json')) {
      const text = await request.text()
      if (text.length > MAX_REQUEST_BODY_BYTES) {
        return {
          errorResponse: new Response(JSON.stringify({ error: 'Request payload too large' }), {
            status: 413,
            headers: { 'Content-Type': 'application/json' },
          }),
        }
      }
      if (text.trim()) {
        try {
          body = JSON.parse(text)
        } catch {
          return {
            errorResponse: new Response(JSON.stringify({ error: 'Invalid JSON request body' }), {
              status: 400,
              headers: { 'Content-Type': 'application/json' },
            }),
          }
        }
      }
    } else if (contentType.includes('application/x-www-form-urlencoded')) {
      const text = await request.text()
      const params = new URLSearchParams(text)
      const obj: Record<string, string> = {}
      params.forEach((v, k) => {
        obj[k] = v
      })
      body = obj
    }
  }

  const req: AppRequest = {
    method,
    path: url.pathname || '/',
    originalUrl: `${url.pathname}${url.search}`,
    url,
    rawRequest: request,
    headers,
    rawHeaders: request.headers,
    cookies,
    query,
    params: {},
    body,
    ip: resolveClientIp(request.headers),
    get(name: string) {
      return headers[name.toLowerCase()]
    },
    formData() {
      return request.formData()
    },
    arrayBuffer() {
      return request.arrayBuffer()
    },
  }

  return { req }
}

export async function handleAppRequest(request: Request, router: AppRouter): Promise<Response> {
  const { req, errorResponse } = await createAppRequest(request)
  if (errorResponse || !req) {
    return errorResponse!
  }

  const res = new AppResponse()
  const unhandledErr = await router.dispatch(req, res)
  if (unhandledErr !== undefined && !res.writableEnded) {
    console.error('[api] unhandled error:', unhandledErr instanceof Error ? unhandledErr.message : unhandledErr)
    res.status(500).json({ error: 'Internal server error' })
  }
  if (!res.writableEnded) {
    res.status(404).json({ error: 'Not found' })
  }
  return res.toWebResponse(req.method)
}

export interface RateLimitOptions {
  windowMs: number
  limit: number
  keyGenerator?: (req: AppRequest) => string
  standardHeaders?: boolean
  legacyHeaders?: boolean
  skip?: (req: AppRequest) => boolean
  message?: unknown
}

export function rateLimit(opts: RateLimitOptions): RouteHandler {
  const hits = new Map<string, { count: number; resetAt: number }>()
  const MAX_KEYS = 20_000

  return (req, res, next) => {
    if (opts.skip?.(req)) return next()
    const now = Date.now()
    const key = opts.keyGenerator ? opts.keyGenerator(req) : `ip:${req.ip}`
    let entry = hits.get(key)
    if (!entry || entry.resetAt <= now) {
      if (hits.size >= MAX_KEYS) {
        const oldest = hits.keys().next().value
        if (oldest !== undefined) hits.delete(oldest)
      }
      entry = { count: 0, resetAt: now + opts.windowMs }
      hits.set(key, entry)
    }
    entry.count++
    if (opts.standardHeaders) {
      res.setHeader('RateLimit-Limit', String(opts.limit))
      res.setHeader('RateLimit-Remaining', String(Math.max(0, opts.limit - entry.count)))
    }
    if (entry.count > opts.limit) {
      return res.status(429).json(opts.message ?? { error: 'Too many requests, please try again later' })
    }
    next()
  }
}
