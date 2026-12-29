import { proxyToApi, type PagesContext } from '../_shared/proxy'

export function onRequest(context: PagesContext): Promise<Response> {
  return proxyToApi(context)
}
