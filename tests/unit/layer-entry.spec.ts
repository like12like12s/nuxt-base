// layer.mjs: how a consumer extends the installed layer instead of a 'github:' ref (t3800).
// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { nuxtBase, pinnedVersion } from '../../layer.mjs'
import rootPkg from '../../package.json'

const TARBALL = (v: string) => `https://github.com/like12like12s/nuxt-base/archive/refs/tags/v${v}.tar.gz`
let dirs: string[] = []
afterEach(() => { dirs.forEach(d => rmSync(d, { recursive: true, force: true })); dirs = [] })

// An app dir with a package.json declaring `spec`, a nuxt.config.ts in `sub`, and the layer "installed" at `installed`.
function app({ spec, installed, sub = '' }: { spec?: string, installed?: string, sub?: string }) {
  const root = mkdtempSync(join(tmpdir(), 'nuxt-base-layer-entry-'))
  dirs.push(root)
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', devDependencies: spec ? { '@like12like12s/nuxt-base': spec } : {} }))
  if (installed) {
    const dir = join(root, 'node_modules/@like12like12s/nuxt-base')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: '@like12like12s/nuxt-base', version: installed, main: './nuxt.config.ts' }))
  }
  const configDir = join(root, sub)
  mkdirSync(configDir, { recursive: true })
  return { root, url: pathToFileURL(join(configDir, 'nuxt.config.ts')).href }
}

describe('pinnedVersion', () => {
  it('reads the tag of a release tarball or a github ref', () => {
    expect(pinnedVersion(TARBALL('1.2.3'))).toBe('1.2.3')
    expect(pinnedVersion('github:like12like12s/nuxt-base#v0.5.10')).toBe('0.5.10')
  })
  it('is null for anything that pins no release', () => {
    for (const spec of ['file:../nuxt-base', 'github:like12like12s/nuxt-base#main', '^1.0.0', undefined]) expect(pinnedVersion(spec)).toBeNull()
  })
})

describe('nuxtBase', () => {
  it('returns the installed dir when the pinned tag is installed', () => {
    const a = app({ spec: TARBALL('1.2.3'), installed: '1.2.3' })
    expect(nuxtBase(a.url)).toBe(join(a.root, 'node_modules/@like12like12s/nuxt-base'))
  })
  it('finds the declaring package.json and the install above a ui/ subdir', () => {
    const a = app({ spec: TARBALL('1.2.3'), installed: '1.2.3', sub: 'ui' })
    expect(nuxtBase(a.url)).toBe(join(a.root, 'node_modules/@like12like12s/nuxt-base'))
  })
  it('refuses a stale install (tag bumped without npm install)', () => {
    const a = app({ spec: TARBALL('1.3.0'), installed: '1.2.3' })
    expect(() => nuxtBase(a.url)).toThrow(/1\.2\.3 is installed, .*pins 1\.3\.0 — run npm install/)
  })
  it('refuses a declared but missing install', () => {
    const a = app({ spec: TARBALL('1.2.3') })
    expect(() => nuxtBase(a.url)).toThrow(/declared in .* but not installed/)
  })
  it('refuses an app that does not declare the layer', () => {
    const a = app({ installed: '1.2.3' })
    expect(() => nuxtBase(a.url)).toThrow(/declares @like12like12s\/nuxt-base/)
  })
  it('does not version-check a spec that pins no release (local path)', () => {
    const a = app({ spec: 'file:../nuxt-base', installed: '9.9.9' })
    expect(nuxtBase(a.url)).toBe(join(a.root, 'node_modules/@like12like12s/nuxt-base'))
  })
})

describe('package entry', () => {
  it('types resolve to layer.d.mts, not nuxt.config.ts (an app type reference to the package must not load the config)', () => {
    expect(rootPkg.types).toBe('./layer.d.mts')
  })
  it('every package the layer\'s own modules import is a peer dependency (an npm workspace may nest it where the layer cannot resolve it)', () => {
    // furnifit (t3805): nuxt sat in web/node_modules, the layer at the root -> `nuxt prepare` failed on 'nuxt/kit'
    const imported = new Set<string>()
    for (const f of readdirSync(new URL('../../modules', import.meta.url))) {
      const src = readFileSync(new URL(`../../modules/${f}`, import.meta.url), 'utf8')
      for (const m of src.matchAll(/from '((?:@[^/']+\/)?[^/'.][^/']*)/g)) if (!m[1].startsWith('node:')) imported.add(m[1])
    }
    expect(imported.size).toBeGreaterThan(0)
    for (const name of imported) expect(rootPkg.peerDependencies, name).toHaveProperty([name])
  })
})
