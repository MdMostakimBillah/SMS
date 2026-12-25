import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

type ExpressHandler = (req: IncomingMessage, res: ServerResponse) => unknown

interface ApiRuntimeModule {
  getApiApp: () => Promise<ExpressHandler>
}

let cachedRuntimePromise: Promise<ExpressHandler> | null = null

async function loadExpressApp(): Promise<ExpressHandler> {
  if (!cachedRuntimePromise) {
    const runtimeFile = path.resolve(process.cwd(), 'apps/api/dist/runtime.js')
    const runtimeUrl = pathToFileURL(runtimeFile).href
    // Bypass bundler static analysis so apps/api keeps its own Prisma/Zod v3 dependency tree
    const dynamicImport = new Function('u', 'return import(u)') as (u: string) => Promise<ApiRuntimeModule>
    cachedRuntimePromise = dynamicImport(runtimeUrl)
      .then((mod) => mod.getApiApp())
      .catch((err) => {
        cachedRuntimePromise = null
        throw err
      })
  }
  return cachedRuntimePromise
}

function buildHeadersObject(headers: Headers): Record<string, string | string[]> {
  const result: Record<string, string | string[]> = {}
  headers.forEach((value, key) => {
    const lower = key.toLowerCase()
    const existing = result[lower]
    if (existing === undefined) {
      result[lower] = value
    } else if (Array.isArray(existing)) {
      existing.push(value)
    } else {
      result[lower] = [existing, value]
    }
  })
  return result
}

function toWebHeaders(nodeRes: ServerResponse, extraHeaders?: Record<string, unknown>): Headers {
  const out = new Headers()
  const raw = nodeRes.getHeaders()

  const applyEntry = (key: string, val: unknown) => {
    if (val === undefined || val === null) return
    if (Array.isArray(val)) {
      for (const item of val) {
        out.append(key, String(item))
      }
    } else {
      out.set(key, String(val))
    }
  }

  for (const [k, v] of Object.entries(raw)) {
    applyEntry(k, v)
  }
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      applyEntry(k, v)
    }
  }
  return out
}

/** Hard upper bound (52 MB) matching `/api/storage-requests` before buffering request bodies in memory. */
export const MAX_BRIDGE_BODY_BYTES = 52 * 1024 * 1024

export function resolveTrustedClientIp(headers: Headers): string {
  const vercelIp = headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
  if (vercelIp) return vercelIp
  const cfIp = headers.get('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp
  const realIp = headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  const forwardedFor = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwardedFor || '127.0.0.1'
}

/**
 * Bridges a Next.js App Router Web `Request` directly to an Express handler
 * without spawning a separate HTTP server.
 */
export async function bridgeExpressRequest(
  request: Request,
  app: ExpressHandler
): Promise<Response> {
  const url = new URL(request.url)

  const declaredLen = Number(request.headers.get('content-length') || '0')
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BRIDGE_BODY_BYTES) {
    return new Response(JSON.stringify({ error: 'Request payload too large' }), {
      status: 413,
      headers: { 'content-type': 'application/json' },
    })
  }

  const socket = new Socket()
  const remoteIp = resolveTrustedClientIp(request.headers)
  Object.defineProperty(socket, 'remoteAddress', { value: remoteIp, configurable: true })
  Object.defineProperty(socket, 'encrypted', { value: url.protocol === 'https:', configurable: true })

  const nodeReq = new IncomingMessage(socket)
  nodeReq.method = request.method.toUpperCase()
  nodeReq.url = `${url.pathname}${url.search}`
  nodeReq.headers = buildHeadersObject(request.headers)
  ;(nodeReq as IncomingMessage & { originalUrl?: string }).originalUrl = nodeReq.url

  if (request.body && nodeReq.method !== 'GET' && nodeReq.method !== 'HEAD') {
    const bodyBuf = Buffer.from(await request.arrayBuffer())
    if (bodyBuf.byteLength > MAX_BRIDGE_BODY_BYTES) {
      return new Response(JSON.stringify({ error: 'Request payload too large' }), {
        status: 413,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (!nodeReq.headers['content-length']) {
      nodeReq.headers['content-length'] = String(bodyBuf.byteLength)
    }
    nodeReq.push(bodyBuf)
  }
  nodeReq.push(null)

  return new Promise<Response>((resolve, reject) => {
    const nodeRes = new ServerResponse(nodeReq)
    const chunks: Buffer[] = []
    let settled = false
    let ended = false
    let headersSentFlag = false
    let headStatus: number | undefined
    let headHeaders: Record<string, unknown> | undefined

    Object.defineProperty(nodeRes, 'writableEnded', {
      get: () => ended,
      configurable: true,
    })
    Object.defineProperty(nodeRes, 'headersSent', {
      get: () => headersSentFlag,
      configurable: true,
    })

    const finishResponse = () => {
      if (settled) return
      settled = true

      const status = headStatus ?? nodeRes.statusCode ?? 200
      const headers = toWebHeaders(nodeRes, headHeaders)

      // 204 / 304 / HEAD responses must not carry a body
      const bodyAllowed = status !== 204 && status !== 304 && nodeReq.method !== 'HEAD'
      const body = bodyAllowed ? Buffer.concat(chunks) : null

      resolve(new Response(body, { status, headers }))
    }

    nodeRes.writeHead = function writeHeadOverride(
      statusCode: number,
      reasonOrHeaders?: string | Record<string, unknown> | unknown[],
      maybeHeaders?: Record<string, unknown> | unknown[]
    ) {
      headersSentFlag = true
      headStatus = statusCode
      nodeRes.statusCode = statusCode
      const hdrs = typeof reasonOrHeaders === 'string' ? maybeHeaders : reasonOrHeaders
      if (hdrs && !Array.isArray(hdrs) && typeof hdrs === 'object') {
        headHeaders = hdrs as Record<string, unknown>
        for (const [k, v] of Object.entries(hdrs)) {
          if (v !== undefined) nodeRes.setHeader(k, v as string | number | readonly string[])
        }
      }
      return nodeRes
    } as typeof nodeRes.writeHead

    nodeRes.flushHeaders = () => {
      headersSentFlag = true
    }

    nodeRes.write = function writeOverride(
      chunk: unknown,
      encodingOrCb?: BufferEncoding | ((error?: Error | null) => void),
      cb?: (error?: Error | null) => void
    ): boolean {
      headersSentFlag = true
      const encoding = typeof encodingOrCb === 'string' ? encodingOrCb : undefined
      const callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb
      if (chunk !== undefined && chunk !== null) {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : typeof chunk === 'string'
              ? Buffer.from(chunk, encoding)
              : Buffer.from(chunk as Uint8Array)
        )
      }
      if (callback) callback(null)
      return true
    } as typeof nodeRes.write

    nodeRes.end = function endOverride(
      chunkOrCb?: unknown,
      encodingOrCb?: BufferEncoding | (() => void),
      cb?: () => void
    ) {
      let chunk: unknown
      let encoding: BufferEncoding | undefined
      let callback: (() => void) | undefined

      if (typeof chunkOrCb === 'function') {
        callback = chunkOrCb as () => void
      } else {
        chunk = chunkOrCb
        if (typeof encodingOrCb === 'function') {
          callback = encodingOrCb
        } else {
          encoding = encodingOrCb
          callback = cb
        }
      }

      if (chunk !== undefined && chunk !== null) {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : typeof chunk === 'string'
              ? Buffer.from(chunk, encoding)
              : Buffer.from(chunk as Uint8Array)
        )
      }
      headersSentFlag = true
      ended = true
      finishResponse()
      if (callback) callback()
      return nodeRes
    } as typeof nodeRes.end

    nodeRes.on('error', (err) => {
      if (!settled) {
        settled = true
        reject(err)
      }
    })

    nodeRes.on('close', () => {
      if (!settled) {
        finishResponse()
      }
    })

    try {
      app(nodeReq, nodeRes)
    } catch (err) {
      if (!settled) {
        settled = true
        reject(err)
      }
    }
  })
}

export async function handleExpressRequest(request: Request): Promise<Response> {
  const app = await loadExpressApp()
  return bridgeExpressRequest(request, app)
}
