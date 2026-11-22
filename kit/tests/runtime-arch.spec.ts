// @vitest-environment node
// The arch guards of the generated gate (t1450): size-check (kit/runtime/testing/size-check.mjs) as a CLI against
// throwaway trees, and dependency-cruiser.config.cjs validated by really cruising a fixture tree with the repo's own
// dependency-cruiser — an invalid config would otherwise surface only in a full kit-gate combo run.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { cleanup, KIT_ROOT, tmp } from './helpers'

const require = createRequire(import.meta.url)

afterAll(cleanup)

const SIZE_CHECK = join(KIT_ROOT, 'runtime', 'testing', 'size-check.mjs')
const CONFIG = join(KIT_ROOT, 'runtime', 'testing', 'dependency-cruiser.config.cjs')
const DEPCRUISE = join(KIT_ROOT, '..', 'node_modules', 'dependency-cruiser', 'bin', 'dependency-cruiser.mjs')

/** A throwaway package: the size/arch baselines under tests/kit/, source files wherever the caller put them. */
function pkg(files: Record<string, string>, baselines: { depcruise?: unknown; size?: unknown } = {}) {
  const root = tmp('arch')
  const all: Record<string, string> = {
    'tests/kit/depcruise-baseline.json': JSON.stringify(baseline(baselines.depcruise ?? [])),
    'tests/kit/size-baseline.json': JSON.stringify(baseline(baselines.size ?? { version: 1, limit: 500, files: {} })),
    ...files,
  }
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return root
}

const baseline = (v: unknown) => v

const runSize = (cwd: string, ...args: string[]) =>
  spawnSync(process.execPath, [SIZE_CHECK, ...args], { cwd, encoding: 'utf8' })

/** depcruise with the kit's locked config against a fixture tree (needs the repo's dependency-cruiser install). */
const runCruise = (cwd: string, target = '.') =>
  spawnSync(process.execPath, [DEPCRUISE, target, '--config', CONFIG, '--ignore-known', 'tests/kit/depcruise-baseline.json', '--output-type', 'err-long'], { cwd, encoding: 'utf8' })

const big = (n: number) => `${'// filler\n'.repeat(n)}export const v = 1\n`

describe('size-check', () => {
  it('clean: small files pass, summary names the count', () => {
    const cwd = pkg({ 'app/pages/index.vue': '<template><div/></template>\n' })
    const r = runSize(cwd)
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/size-check: 1 source files, 0 over 500/)
  })

  it('a NEW source file over 500 lines fails with the remediation; tests and .d.ts are exempt', () => {
    const cwd = pkg({
      'app/components/Big.vue': big(600),
      'src/Big.ts': big(600),
      'src/big.spec.ts': big(600), // spec files are not source
      'tests/unit/x.test.ts': big(600), // tests/ is never walked
      'src/schema.d.ts': big(600), // generated declarations are not source
    })
    const r = runSize(cwd)
    expect(r.status).toBe(1)
    expect(r.stdout).toMatch(/error: new source file over 500 lines: app\/components\/Big\.vue/)
    expect(r.stdout).toMatch(/error: new source file over 500 lines: src\/Big\.ts/)
    expect(r.stdout).not.toMatch(/big\.spec\.ts|schema\.d\.ts/)
    expect(r.stdout).toMatch(/split it by responsibility/)
  })

  it('a baselined over-limit file passes; growing it only warns (exit 0)', () => {
    const cwd = pkg({ 'app/components/Old.vue': big(520) }, { size: { version: 1, limit: 500, files: { 'app/components/Old.vue': 522 } } })
    expect(runSize(cwd).status).toBe(0)
    writeFileSync(join(cwd, 'app/components/Old.vue'), big(560))
    const r = runSize(cwd)
    expect(r.status).toBe(0) // a warning, never a block
    expect(r.stdout).toMatch(/warning: app\/components\/Old\.vue: 522 -> \d+ lines/)
  })

  it('--write-baseline records exactly the files at or over the limit (and prunes)', () => {
    const cwd = pkg({ 'app/components/Old.vue': big(520), 'app/components/Gone.vue': big(1) }, { size: { version: 1, limit: 500, files: { 'app/components/Gone.vue': 700, 'app/components/Old.vue': 522 } } })
    const r = runSize(cwd, '--write-baseline')
    expect(r.status).toBe(0)
    expect(JSON.parse(readJson(join(cwd, 'tests/kit/size-baseline.json')))).toEqual({
      version: 1,
      limit: 500,
      files: { 'app/components/Old.vue': 521 },
    })
    expect(r.stdout).toMatch(/dropped 1/)
  })

  it('no baseline file: every over-limit file counts as new (nothing is silently grandfathered)', () => {
    const root = tmp('arch')
    mkdirSync(join(root, 'app'), { recursive: true })
    writeFileSync(join(root, 'app/Big.ts'), big(600))
    const r = runSize(root)
    expect(r.status).toBe(1)
  })

  it('usage: unknown arguments exit 2', () => {
    const cwd = pkg({})
    expect(runSize(cwd, '--bogus').status).toBe(2)
  })
})

describe('dependency-cruiser.config.cjs', () => {
  it('every rule carries its remediation (the comment is what the gate prints)', () => {
    const cfg = require(CONFIG)
    const names = cfg.forbidden.map((r: any) => r.name)
    expect(names).toEqual(['pure-zone-io', 'pure-zone-framework', 'client-not-server', 'no-circular'])
    for (const rule of cfg.forbidden) {
      expect(rule.severity).toBe('error')
      expect(String(rule.comment).length).toBeGreaterThan(60) // says what to do, not just what is wrong
    }
  })

  it('clean tree passes (import type from server is exempt, in .ts and .vue)', () => {
    const cwd = pkg({
      'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '~/*': ['src/*'] } } }),
      'src/shared/utils/format.ts': 'export const fmt = (n: number) => n.toFixed(2)\n',
      'src/server/db.ts': 'export interface Row { id: number }\nexport const db = { read: () => null as unknown as Row[] }\n',
      'src/app/client.ts': "import { fmt } from '~/shared/utils/format'\nimport type { Row } from '~/server/db'\nexport const v = fmt(1)\nexport type R = Row\n",
      'src/app/pages/index.vue': '<script setup lang="ts">\nimport { fmt } from \'~/shared/utils/format\'\nimport type { Row } from \'~/server/db\'\nconst x = fmt(1)\n</script>\n<template><div>{{ x }}</div></template>\n',
    })
    const r = runCruise(cwd)
    expect(r.status).toBe(0)
  })

  it('client-not-server also fires on an UNRESOLVED `~` import — Nuxt generates paths without baseUrl, so depcruise keeps the raw specifier; the rule is anchored to survive that', () => {
    // no tsconfig paths at all (plain tsconfig): the alias stays 'unknown', the raw specifier still contains /server/
    const cwd = pkg({
      'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.' }, include: ['src/**/*.ts', 'src/**/*.vue'] }),
      // a .ts file beside it: with the tsc parser a tsconfig matching no TS inputs is itself an error (TS18003)
      'src/app/entry.ts': 'export const e = 1\n',
      'src/app/pages/aliased.vue': '<script setup lang="ts">\nimport { apiTarget } from \'~/server/utils/api-target\'\nconst t = apiTarget\n</script>\n<template><div>{{ t }}</div></template>\n',
    })
    const r = runCruise(cwd)
    expect(r.status).not.toBe(0)
    expect(r.stdout).toMatch(/client-not-server: src\/app\/pages\/aliased\.vue/)
  })

  it('forbidden imports fail with remediation text: zone fs, zone framework, client→server value import, cycle', () => {
    const cwd = pkg({
      'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '~/*': ['src/*'] } } }),
      'src/shared/utils/format.ts': 'export const fmt = (n: number) => n.toFixed(2)\n',
      'src/shared/utils/io.ts': "import { readFileSync } from 'node:fs'\nexport const read = readFileSync\n",
      'src/shared/utils/ui.ts': "import { computed } from 'vue'\nexport const c = computed\n",
      'src/server/db.ts': 'export const db = {}\n',
      'src/app/pages/evil.vue': '<script setup lang="ts">\nimport { db } from \'~/server/db\'\nconst d = db\n</script>\n<template><div>{{ d }}</div></template>\n',
      'src/app/a.ts': "import { b } from './b'\nexport const a = () => b()\n",
      'src/app/b.ts': "import { a } from './a'\nexport const b = () => a()\n",
    })
    const r = runCruise(cwd)
    expect(r.status).not.toBe(0)
    for (const name of ['pure-zone-io', 'pure-zone-framework', 'client-not-server', 'no-circular']) expect(r.stdout, name).toMatch(new RegExp(`error ${name}`))
    expect(r.stdout).toMatch(/pure-logic zone/) // remediation, not just the rule name
  })

  it('the container presets\' stable-path symlinks (api -> . / web -> . at the root) are not followed — the walk must not ELOOP', () => {
    const cwd = pkg({
      'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.' }, include: ['src/**/*.ts'] }),
      'src/entry.ts': 'export const e = 1\n',
    })
    symlinkSync('.', join(cwd, 'web'))
    symlinkSync('.', join(cwd, 'api'))
    const r = runCruise(cwd)
    expect(r.status).toBe(0)
    expect(r.stderr + r.stdout).not.toMatch(/ELOOP/)
  })

  it('the baseline grandfathers known violations and still fails on a new one', () => {
    const cwd = pkg({
      'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.' } }),
      'src/shared/utils/io.ts': "import { readFileSync } from 'node:fs'\nexport const read = readFileSync\n",
    })
    expect(runCruise(cwd).status).not.toBe(0) // without a baseline entry this fails
    // the adoption step: record what exists, exactly as depcruise itself writes it
    const write = spawnSync(process.execPath, [DEPCRUISE, '.', '--config', CONFIG, '--baseline', 'tests/kit/depcruise-baseline.json'], { cwd, encoding: 'utf8' })
    expect(write.status).toBe(0)
    expect(runCruise(cwd).status).toBe(0) // grand fathered
    writeFileSync(join(cwd, 'src/shared/utils/exec.ts'), "import { exec } from 'node:child_process'\nexport const e = exec\n")
    const r = runCruise(cwd)
    expect(r.status).not.toBe(0) // a NEW violation is never hidden by the baseline
    expect(r.stdout).toMatch(/pure-zone-io: src\/shared\/utils\/exec\.ts/)
  })
})

function readJson(path: string) {
  return readFileSync(path, 'utf8')
}
