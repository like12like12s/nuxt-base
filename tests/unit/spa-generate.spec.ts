// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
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
