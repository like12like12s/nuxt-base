import { proxyRequest, type H3Event } from 'h3'

/**
 * Forward a request to the API and hand its answer back unchanged. h3's proxy fetches with `redirect: 'follow'`, so
 * without `manual` an API redirect (an OAuth consent page, a signed download URL) is followed here on the server and
 * the browser gets the target's HTML under our URL instead of the 3xx.
 */
export function proxyToApi(event: H3Event, target: string) {
  return proxyRequest(event, target, { fetchOptions: { redirect: 'manual' } })
}
