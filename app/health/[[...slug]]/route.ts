import { handleExpressRequest } from '@/lib/server/expressBridge'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function handler(request: Request) {
  return handleExpressRequest(request)
}

export const GET = handler
export const HEAD = handler
