export interface PagesEnv {
  API_ORIGIN?: string
}

export interface PagesContext {
  request: Request
  env: PagesEnv
}

function resolveUpstreamOrigin(rawOrigin: string | undefined): URL | null {
  const trimmed = rawOrigin?.trim().replace(/\/+$/, '')
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed
  } catch {
    return null
  }
}

/**
 * Proxies same-origin `/api/*` and `/health*` requests from Cloudflare Pages
 * to the standalone Node.js `apps/api` server (`API_ORIGIN`), preserving
 * multi-value `Set-Cookie` headers and client IP/origin forwarding.
 */
export async function proxyToApi(context: PagesContext): Promise<Response> {
  const { request, env } = context
  const upstreamOrigin = resolveUpstreamOrigin(env.API_ORIGIN)

  if (!upstreamOrigin) {
    return new Response(
      JSON.stringify({ error: 'API_ORIGIN environment variable is not configured on Cloudflare Pages' }),
      {
        status: 503,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }
    )
  }

  const incomingUrl = new URL(request.url)
  const targetUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, upstreamOrigin)

  const forwardedHeaders = new Headers(request.headers)
  forwardedHeaders.set('host', upstreamOrigin.host)
  forwardedHeaders.set('x-forwarded-host', incomingUrl.host)
  forwardedHeaders.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''))

  const cfConnectingIp = request.headers.get('cf-connecting-ip')
  if (cfConnectingIp) {
    forwardedHeaders.set('x-real-ip', cfConnectingIp)
    const priorXff = request.headers.get('x-forwarded-for')
    forwardedHeaders.set('x-forwarded-for', priorXff ? `${cfConnectingIp}, ${priorXff}` : cfConnectingIp)
  }

  const method = request.method.toUpperCase()
  const hasBody = method !== 'GET' && method !== 'HEAD'

  let upstreamResponse: Response
  try {
    upstreamResponse = await fetch(targetUrl.toString(), {
      method,
      headers: forwardedHeaders,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
    })
  } catch (err) {
    console.error('[cf-pages-proxy] Upstream fetch failed:', err instanceof Error ? err.message : err)
    return new Response(JSON.stringify({ error: 'Upstream API unavailable' }), {
      status: 502,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
  }

  const responseHeaders = new Headers(upstreamResponse.headers)
  // Workers fetch() transparently decompresses upstream gzip/br bodies, so strip
  // encoding/length metadata to avoid browser ERR_CONTENT_DECODING_FAILED errors.
  responseHeaders.delete('content-encoding')
  responseHeaders.delete('content-length')

  const headersWithGetSetCookie = upstreamResponse.headers as Headers & {
    getSetCookie?: () => string[]
  }
  if (typeof headersWithGetSetCookie.getSetCookie === 'function') {
    const cookies = headersWithGetSetCookie.getSetCookie()
    if (cookies.length > 0) {
      responseHeaders.delete('set-cookie')
      for (const cookie of cookies) {
        responseHeaders.append('set-cookie', cookie)
      }
    }
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  })
}
