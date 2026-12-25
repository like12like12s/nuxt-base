// @vitest-environment node
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { KIT_ROOT, loadE2ePort } from './helpers'
import { e2ePort } from '../runtime/testing/e2e-port.mjs'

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
  it('skips a port another process holds, and does not land on the one of a run started next to it', async () => {
    const probe = async (p: number) => p !== 61100
    const skipped = await e2ePort({}, { pid: 100, probe })
    expect(skipped).not.toBe(61100)
    for (let pid = 101; pid < 150; pid++) expect(await e2ePort({}, { pid, probe })).not.toBe(skipped)
  })
  it('stays inside 61000-64999 when it wraps', async () => {
    expect(await e2ePort({}, { pid: 3999, probe: async (p: number) => p !== 64999 })).toBe(61096)
  })
  it('honours a pinned port without probing', async () => {
    expect(await e2ePort({ E2E_PORT: '3518' }, { probe: async () => false })).toBe(3518)
  })
  it('names E2E_PORT when no port is free', async () => {
    await expect(e2ePort({}, { probe: async () => false })).rejects.toThrow('E2E_PORT')
  })
  it('playwright.config.ts of this repo uses it: two runs, two ports, the same one in every field', () => {
    const root = join(KIT_ROOT, '..')
    expect(loadE2ePort(root)).not.toBe(loadE2ePort(root))
  })
})
