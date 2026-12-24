// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { basename, join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { findBrokenHtml, isCompleteHtml } from '../../modules/spa-generate'

const doc = '<!DOCTYPE html><html><body><div id="__nuxt"></div></body></html>\n'
// Shape seen in keeper t1698: a shorter second write left the tail of the longer first one behind.
const torn = `${doc}"data":{},"state":{}}</script></body></html>`

describe('isCompleteHtml', () => {
  it('accepts one complete document with trailing whitespace', () => expect(isCompleteHtml(doc)).toBe(true))
  it('rejects a torn double write', () => expect(isCompleteHtml(torn)).toBe(false))
  it('rejects a truncated document', () => expect(isCompleteHtml(doc.slice(0, 40))).toBe(false))
})

describe('findBrokenHtml', () => {
  let dir = ''
  afterEach(() => rmSync(dir, { recursive: true, force: true }))
  const make = (files: Record<string, string>) => {
    dir = mkdtempSync(join(tmpdir(), 'nuxt-base-spa-generate-'))
    for (const [p, s] of Object.entries(files)) {
      mkdirSync(join(dir, p, '..'), { recursive: true })
      writeFileSync(join(dir, p), s)
    }
    return dir
  }

  it('passes a clean output', () => expect(findBrokenHtml(make({ 'index.html': doc, '200.html': doc, 'a/index.html': doc }))).toEqual([]))
  it('flags a torn nested page', () => expect(findBrokenHtml(make({ 'index.html': doc, 'a/index.html': torn }))).toEqual([join(dir, 'a/index.html')]))
  it('flags a missing root index.html', () => expect(findBrokenHtml(make({ '200.html': doc }))).toEqual([join(dir, 'index.html (missing)')]))
  it('skips _nuxt assets', () => expect(findBrokenHtml(make({ 'index.html': doc, '_nuxt/x.html': 'partial' }))).toEqual([]))
})

// Real `nuxt generate` of the playground (ssr:false via the layer): the module must drop `/` and its check must fail
// the build on a torn prerendered file. Each build has its own buildDir + tmp output (playground config). The two run at
// the same time on purpose: on a shared buildDir nuxt.lock refuses the second one, as it did when two checkouts were
// verified at once (t5504).
describe('nuxt generate on the playground, two at once', () => {
  const REPO = fileURLToPath(new URL('../..', import.meta.url))
  // the outer run's VITEST/TEST/NODE_ENV make the nuxt CLI log as a test run (no per-route lines)
  const outerEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && !['TEST', 'NODE_ENV', 'FORCE_COLOR'].includes(k)))
  const generate = (out: string, env: Record<string, string> = {}) =>
    new Promise<{ status: number | null; log: string }>((resolve, reject) => {
      const child = spawn('npx', ['nuxt', 'generate', 'playground'], {
        cwd: REPO,
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 110_000,
        killSignal: 'SIGKILL',
        env: { ...outerEnv, NO_COLOR: '1', NUXT_BASE_GENERATE_OUT: out, ...env },
      })
      let log = ''
      child.stdout.on('data', (c) => { log += c })
      child.stderr.on('data', (c) => { log += c })
      child.on('error', reject)
      child.on('close', (status) => resolve({ status, log: stripVTControlCharacters(log) }))
    })
  const outs: string[] = []
  const newOut = () => {
    outs.push(mkdtempSync(join(tmpdir(), 'nuxt-base-generate-')))
    return outs.at(-1)!
  }
  let clean: { status: number | null; log: string }
  let broken: { status: number | null; log: string }

  beforeAll(async () => {
    const [a, b] = [newOut(), newOut()]
    ;[clean, broken] = await Promise.all([generate(a), generate(b, { NUXT_BASE_TORN_PROBE: '1' })])
  }, 120_000)
  afterAll(() => {
    for (const out of outs) {
      rmSync(out, { recursive: true, force: true })
      rmSync(join(REPO, 'playground/node_modules/.cache', basename(out)), { recursive: true, force: true })
    }
  })

  it('prerenders /index.html but not /, and every HTML file is complete', () => {
    expect(clean.status, clean.log).toBe(0)
    expect(clean.log).toMatch(/├─ \/index\.html/)
    expect(clean.log).not.toMatch(/├─ \/ \(/)
    expect(findBrokenHtml(join(outs[0]!, 'public'))).toEqual([])
  })

  it('fails the generate and names the file when a prerendered page is torn', () => {
    expect(broken.status).not.toBe(0)
    expect(broken.log).toContain('broken HTML after prerender')
    expect(broken.log).toContain(join(outs[1]!, 'public', '200.html'))
  })
})
