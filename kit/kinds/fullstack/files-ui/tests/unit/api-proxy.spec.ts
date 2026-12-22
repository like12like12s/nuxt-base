// @vitest-environment node
// The UI server's /api proxy hands an API redirect to the browser instead of following it itself.
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, defineEventHandler, toNodeListener } from 'h3'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { proxyToApi } from '../../server/utils/api-proxy'

const EXTERNAL = 'https://idp.example/authorize?client_id=x'
const servers: Server[] = []
const hits: string[] = []
let ui = ''

async function listen(server: Server): Promise<string> {
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

beforeAll(async () => {
  // A fake API: /connect redirects to another site, /moved inside the API, anything else answers JSON.
  const api = await listen(createServer((req, res) => {
    hits.push(req.url ?? '')
    if (req.url === '/api/v1/connect') res.writeHead(302, { location: EXTERNAL }).end()
    else if (req.url === '/api/v1/moved') res.writeHead(307, { location: '/api/v1/landed' }).end()
    else res.writeHead(200, { 'content-type': 'application/json' }).end('{"data":"landed"}')
  }))
  const app = createApp()
  app.use(defineEventHandler((event) => proxyToApi(event, `${api}${event.path}`)))
  ui = await listen(createServer(toNodeListener(app)))
})

afterAll(() => servers.forEach((server) => server.close()))

describe('proxyToApi', () => {
  it('passes a redirect to another site on to the browser with its Location', async () => {
    const res = await fetch(`${ui}/api/v1/connect`, { redirect: 'manual' })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(EXTERNAL)
  })

  it('does not follow a redirect on the server', async () => {
    hits.length = 0
    const res = await fetch(`${ui}/api/v1/moved`, { redirect: 'manual' })
    expect(res.status).toBe(307)
    expect(hits).toEqual(['/api/v1/moved'])
  })

  it('passes plain answers through', async () => {
    const res = await fetch(`${ui}/api/v1/other`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ data: 'landed' })
  })
})
