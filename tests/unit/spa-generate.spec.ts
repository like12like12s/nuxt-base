// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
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
// the build on a torn prerendered file. Builds use their own buildDir + tmp output (playground config).
describe('nuxt generate on the playground', () => {
  const REPO = fileURLToPath(new URL('../..', import.meta.url))
  const generate = (out: string, env: Record<string, string> = {}) => {
    const r = spawnSync('npx', ['nuxt', 'generate', 'playground'], {
      cwd: REPO,
      encoding: 'utf8',
      timeout: 110_000,
      killSignal: 'SIGKILL',
      // the outer run's VITEST/TEST/NODE_ENV make the nuxt CLI log as a test run (no per-route lines)
      env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && !['TEST', 'NODE_ENV', 'FORCE_COLOR'].includes(k))), NO_COLOR: '1', NUXT_BASE_GENERATE_OUT: out, ...env },
    })
    return { status: r.status, log: stripVTControlCharacters(`${r.stdout}\n${r.stderr}`) }
  }
  let out = ''
  afterEach(() => rmSync(out, { recursive: true, force: true }))

  it('prerenders /index.html but not /, and every HTML file is complete', () => {
    out = mkdtempSync(join(tmpdir(), 'nuxt-base-generate-'))
    const r = generate(out)
    expect(r.status, r.log).toBe(0)
    expect(r.log).toMatch(/├─ \/index\.html/)
    expect(r.log).not.toMatch(/├─ \/ \(/)
    expect(findBrokenHtml(join(out, 'public'))).toEqual([])
  }, 120_000)

  it('fails the generate and names the file when a prerendered page is torn', () => {
    out = mkdtempSync(join(tmpdir(), 'nuxt-base-generate-'))
    const r = generate(out, { NUXT_BASE_TORN_PROBE: '1' })
    expect(r.status).not.toBe(0)
    expect(r.log).toContain('broken HTML after prerender')
    expect(r.log).toContain(join(out, 'public', '200.html'))
  }, 120_000)
})
