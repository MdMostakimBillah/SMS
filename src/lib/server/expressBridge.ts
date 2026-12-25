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

/**
 * Bridges a Next.js App Router Web `Request` directly to the Express app in
 * `apps/api/dist/runtime.js` without spawning a separate HTTP server.
 */
export async function handleExpressRequest(request: Request): Promise<Response> {
  const app = await loadExpressApp()
  const url = new URL(request.url)

  const socket = new Socket()
  const forwardedFor = request.headers.get('x-forwarded-for')
  const remoteIp = forwardedFor ? forwardedFor.split(',')[0].trim() : '127.0.0.1'
  Object.defineProperty(socket, 'remoteAddress', { value: remoteIp, configurable: true })
  Object.defineProperty(socket, 'encrypted', { value: url.protocol === 'https:', configurable: true })

  const nodeReq = new IncomingMessage(socket)
  nodeReq.method = request.method.toUpperCase()
  nodeReq.url = `${url.pathname}${url.search}`
  nodeReq.headers = buildHeadersObject(request.headers)
  ;(nodeReq as IncomingMessage & { originalUrl?: string }).originalUrl = nodeReq.url

  if (request.body && nodeReq.method !== 'GET' && nodeReq.method !== 'HEAD') {
    const bodyBuf = Buffer.from(await request.arrayBuffer())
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
      let chunk: unknown = undefined
      let encoding: BufferEncoding | undefined = undefined
      let callback: (() => void) | undefined = undefined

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
