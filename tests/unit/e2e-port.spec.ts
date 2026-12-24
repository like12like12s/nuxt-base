// @vitest-environment node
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
})
