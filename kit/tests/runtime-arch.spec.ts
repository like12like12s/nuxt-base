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

  it('--write-baseline records exactly the files over the limit (and prunes)', () => {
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

  it('the limit is "over 500": exactly 500 lines passes, 501 fails; .mjs/.tsx count, a nested data/ folder is measured', () => {
    const exactly = (n: number) => `${'// line\n'.repeat(n - 1)}export const v = 1\n`
    expect(runSize(pkg({ 'app/a.ts': exactly(500) })).status).toBe(0)
    const r = runSize(pkg({ 'app/a.ts': exactly(501), 'lib/tool.mjs': exactly(501), 'app/components/data/Table.tsx': exactly(501) }))
    expect(r.status).toBe(1)
    for (const f of ['app/a.ts', 'lib/tool.mjs', 'app/components/data/Table.tsx']) expect(r.stdout, f).toContain(`over 500 lines: ${f} (501)`)
  })

  it('dir arguments replace the default roots (the repo itself measures kit/lib, kit/bin, kit/runtime)', () => {
    const cwd = pkg({ 'kit/lib/big.mjs': big(600), 'app/ok.ts': 'export const a = 1\n' })
    expect(runSize(cwd).status).toBe(0) // kit/ is not a default root
    const r = runSize(cwd, 'app', 'kit/lib/')
    expect(r.status).toBe(1)
    expect(r.stdout).toContain('kit/lib/big.mjs')
  })

  it('usage: unknown arguments exit 2', () => {
    const cwd = pkg({})
    expect(runSize(cwd, '--bogus').status).toBe(2)
  })
})

// The kit's real layouts: a Nuxt part (app/, server/, shared/utils; tsconfig paths WITHOUT baseUrl, like the generated
// .nuxt/tsconfig.json) and an api part (src/resources/<name>/). A fake installed `vue` makes the framework rule face a
// RESOLVED node_modules path, as it does in a real app.
const NUXT_TSCONFIG = JSON.stringify({ compilerOptions: { paths: { '~/*': ['./app/*'], '~~/*': ['./*'] } }, include: ['app/**/*', 'server/**/*', 'shared/**/*'] })
const FAKE_VUE = {
  'node_modules/vue/package.json': JSON.stringify({ name: 'vue', version: '3.5.0', main: 'index.js' }),
  'node_modules/vue/index.js': 'exports.computed = () => null\n',
  'package.json': JSON.stringify({ name: 'fixture', private: true, dependencies: { vue: '^3.5.0' } }),
}
const vue = (script: string) => `<script setup lang="ts">\n${script}\n</script>\n<template><div /></template>\n`

describe('dependency-cruiser.config.cjs', () => {
  it('every rule carries its remediation (the comment is what the gate prints)', () => {
    const cfg = require(CONFIG)
    expect(cfg.forbidden.map((r: any) => r.name)).toEqual(['pure-zone-io', 'pure-zone-framework', 'pure-zone-local', 'client-not-server', 'no-circular'])
    for (const rule of cfg.forbidden) {
      expect(rule.severity).toBe('error')
      expect(String(rule.comment).length).toBeGreaterThan(60) // says what to do, not just what is wrong
    }
  })

  it('clean Nuxt part passes: import type from server is exempt in .ts and .vue; a components/server folder is not "server"', () => {
    const cwd = pkg({
      ...FAKE_VUE,
      'tsconfig.json': NUXT_TSCONFIG,
      'shared/utils/format.ts': 'export const fmt = (n: number) => n.toFixed(2)\n',
      'shared/utils/date/parse.ts': "import { fmt } from '../format'\nexport const p = (n: number) => fmt(n)\n",
      'server/utils/db.ts': 'export interface Row { id: number }\nexport const db = { read: () => null as unknown as Row[] }\n',
      'app/composables/useRows.ts': "import { computed } from 'vue'\nimport type { Row } from '../../server/utils/db'\nexport const useRows = (r: Row[]) => computed(() => r.length)\n",
      'app/pages/index.vue': vue("import { fmt } from '../../shared/utils/format'\nimport type { Row } from '~~/server/utils/db'\nconst r: Row | null = null\nconst x = fmt(1)"),
      'app/components/server/Card.ts': 'export const Card = 1\n',
      'app/pages/servers.ts': "import { Card } from '../components/server/Card'\nexport const x = Card\n",
    })
    const r = runCruise(cwd)
    expect(r.stdout + r.stderr).not.toMatch(/error /)
    expect(r.status).toBe(0)
  })

  it('forbidden imports fail with remediation text — installed framework, nested zone, local server/repo, client→server (relative and ~~ alias), cycle', () => {
    const cwd = pkg({
      ...FAKE_VUE,
      'tsconfig.json': NUXT_TSCONFIG,
      'shared/utils/ui.ts': "import { computed } from 'vue'\nexport const c = computed\n", // resolves into node_modules/vue
      'shared/utils/date/io.ts': "import { readFileSync } from 'node:fs'\nexport const read = readFileSync\n", // nested
      'shared/utils/leak.ts': "import { db } from '../../server/utils/db'\nexport const d = db\n",
      'server/utils/db.ts': 'export const db = {}\n',
      'app/pages/rel.vue': vue("import { db } from '../../server/utils/db'\nconst d = db"),
      'app/pages/alias.vue': vue("import { db } from '~~/server/utils/db'\nconst d = db"),
      'app/a.ts': "import { b } from './b'\nexport const a = () => b()\n",
      'app/b.ts': "import { a } from './a'\nexport const b = () => a()\n",
    })
    const r = runCruise(cwd)
    expect(r.status).not.toBe(0)
    expect(r.stdout).toMatch(/error pure-zone-framework: shared\/utils\/ui\.ts → node_modules\/vue\//)
    expect(r.stdout).toMatch(/error pure-zone-io: shared\/utils\/date\/io\.ts/)
    expect(r.stdout).toMatch(/error pure-zone-local: shared\/utils\/leak\.ts/)
    expect(r.stdout).toMatch(/error client-not-server: app\/pages\/rel\.vue/)
    expect(r.stdout).toMatch(/error client-not-server: app\/pages\/alias\.vue → (~~\/)?server\//) // resolved here; raw `~~/server/…` in a generated app — both match
    expect(r.stdout).toMatch(/error no-circular/)
    expect(r.stdout).toMatch(/pure-logic zone/) // remediation, not just the rule name
  })

  it('api part: <name>.rules.ts is a zone — fs, a db client and its own repo are refused', () => {
    const cwd = pkg({
      'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext' }, include: ['src'] }),
      'src/resources/items/items.repo.ts': 'export const repo = {}\n',
      'src/resources/items/items.rules.ts': "import { readFileSync } from 'node:fs'\nimport { Kysely } from 'kysely'\nimport { repo } from './items.repo.js'\nexport const r = [readFileSync, Kysely, repo]\n",
    })
    const r = runCruise(cwd)
    expect(r.status).not.toBe(0)
    for (const name of ['pure-zone-io', 'pure-zone-framework', 'pure-zone-local']) expect(r.stdout, name).toMatch(new RegExp(`error ${name}: src/resources/items/items\\.rules\\.ts`))
  })

  it("the container presets' stable-path symlinks (api -> . / web -> . at the root) are not followed — the walk must not ELOOP", () => {
    const cwd = pkg({ 'tsconfig.json': NUXT_TSCONFIG, 'app/entry.ts': 'export const e = 1\n' })
    symlinkSync('.', join(cwd, 'web'))
    symlinkSync('.', join(cwd, 'api'))
    const r = runCruise(cwd)
    expect(r.stderr + r.stdout).not.toMatch(/ELOOP/)
    expect(r.status).toBe(0)
  })

  it('the baseline grandfathers known violations and still fails on a new one', () => {
    const cwd = pkg({ 'tsconfig.json': NUXT_TSCONFIG, 'shared/utils/io.ts': "import { readFileSync } from 'node:fs'\nexport const read = readFileSync\n" })
    expect(runCruise(cwd).status).not.toBe(0) // without a baseline entry this fails
    // the adoption step exactly as the docs give it: --baseline WITH the file name the gate reads
    const write = spawnSync(process.execPath, [DEPCRUISE, '.', '--config', CONFIG, '--baseline', 'tests/kit/depcruise-baseline.json'], { cwd, encoding: 'utf8' })
    expect(write.status).toBe(0)
    expect(runCruise(cwd).status).toBe(0) // grandfathered
    writeFileSync(join(cwd, 'shared/utils/exec.ts'), "import { exec } from 'node:child_process'\nexport const e = exec\n")
    const r = runCruise(cwd)
    expect(r.status).not.toBe(0) // a NEW violation is never hidden by the baseline
    expect(r.stdout).toMatch(/pure-zone-io: shared\/utils\/exec\.ts/)
  })
})

function readJson(path: string) {
  return readFileSync(path, 'utf8')
}
