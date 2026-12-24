// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { e2ePort } from '../../scripts/lib/e2e-port.mjs'

const free = async () => true

describe('e2ePort', () => {
  it('gives two runs different ports', async () => {
    expect(await e2ePort({}, { pid: 100, probe: free })).not.toBe(await e2ePort({}, { pid: 101, probe: free }))
  })
  it('keeps the port for the worker processes, which load the config with their own pid', async () => {
    const env: Record<string, string> = {}
    const port = await e2ePort(env, { pid: 100, probe: free })
    expect(await e2ePort(env, { pid: 200, probe: free })).toBe(port)
  })
  it('skips a port another process holds', async () => {
    expect(await e2ePort({}, { pid: 100, probe: async (p: number) => p !== 61100 })).toBe(61101)
  })
  it('honours a pinned port without probing', async () => {
    expect(await e2ePort({ NB_E2E_PORT: '3518' }, { probe: async () => false })).toBe(3518)
  })
  it('names NB_E2E_PORT when no port is free', async () => {
    await expect(e2ePort({}, { probe: async () => false })).rejects.toThrow('NB_E2E_PORT')
  })
  it('playwright.config.ts uses it: two runs, two ports, the same one in every field', () => {
    const load = () => {
      const { NB_E2E_PORT: _, ...env } = process.env
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
        const { default: c } = await import('./playwright.config.ts')
        console.log(JSON.stringify([c.use.baseURL, c.webServer.url, c.webServer.env.PORT, c.webServer.env.NITRO_PORT]))`], {
        cwd: fileURLToPath(new URL('../..', import.meta.url)), encoding: 'utf8', env: { ...env, HEAVY_RUN_HELD: '1' },
      })
      expect(r.status, r.stderr).toBe(0)
      const [base, url, port, nitro] = JSON.parse(r.stdout) as string[]
      expect([base, url, nitro]).toEqual([`http://127.0.0.1:${port}`, `http://127.0.0.1:${port}/`, port])
      return port
    }
    expect(load()).not.toBe(load())
  })
})
