import { handleApiRequest } from '@/server/runtime'

export const dynamic = 'force-dynamic'

async function handler(request: Request) {
  return handleApiRequest(request)
}

export const GET = handler
export const POST = handler
export const PUT = handler
export const PATCH = handler
export const DELETE = handler
export const OPTIONS = handler
export const HEAD = handler
