// @vitest-environment node
import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { pollOk } from './wait-for.mjs'

let stop = () => {}
afterEach(() => stop())
const serve = (handler: RequestListener) => new Promise<string>((resolve) => {
  const server = createServer(handler).listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`))
  stop = () => { server.closeAllConnections(); server.close() }
})

describe('pollOk', () => {
  it('tries again when the headers come in time but the body does not', async () => {
    let calls = 0
    const url = await serve((_req, res) => {
      res.writeHead(200)
      res.write('sh')
      if (++calls > 1) res.end('ell')
    })
    expect(await (await pollOk(url, { tryMs: 500, pauseMs: 10 })).text()).toBe('shell')
    expect(calls).toBe(2)
  })
  it('gives up with the last status', async () => {
    const url = await serve((_req, res) => { res.writeHead(503).end() })
    await expect(pollOk(url, { ms: 200, pauseMs: 10 })).rejects.toThrow('HTTP 503')
  })
})
