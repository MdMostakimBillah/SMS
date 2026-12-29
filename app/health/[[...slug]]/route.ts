import { handleApiRequest } from '@/server/runtime'

export const dynamic = 'force-dynamic'

async function handler(request: Request) {
  return handleApiRequest(request)
}

export const GET = handler
export const HEAD = handler
