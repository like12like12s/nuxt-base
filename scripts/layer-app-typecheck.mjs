#!/usr/bin/env node
// Layer-in-an-app typecheck (t3426): scaffold one nuxt-app that extends THIS working tree, install it, run its
// `nuxt typecheck`. Catches what `npm run typecheck` (playground/) cannot: playground/ shares the layer's
// node_modules, a real app has its own vue types, so e.g. `$attrs.style` passed to an element binding fails there
// with TS2345 (t2546's Select broke every nuxt-app/fullstack combo; only gate:kit saw it). ~75 s on a warm npm cache.
//
// Runs only when the layer has changed since the latest release tag (committed or not) — nothing unreleased in the
// layer = nothing a consumer has not already typechecked. gate:kit covers every combo before a release.
//
//   node scripts/layer-app-typecheck.mjs [--force] [--keep]
//     --force  run even with no layer change since the tag     --keep  leave the temp app for inspection
// Exit: 0 pass or skipped, 1 typecheck/install failed, 2 usage.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { layerChanges } from './lib/layer-paths.mjs'

const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)))
let flags
try {
  flags = parseArgs({ options: { force: { type: 'boolean' }, keep: { type: 'boolean' } } }).values
} catch (err) {
  console.error(`layer-app-typecheck: ${err.message}`)
  process.exit(2)
}

const git = (args) => {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8' })
  return r.status === 0 ? r.stdout.trim() : null
}
const lines = (out) => (out ? out.split('\n').filter(Boolean) : [])

const tag = git(['describe', '--tags', '--abbrev=0'])
if (!flags.force && tag) {
  const changed = layerChanges([
    ...lines(git(['diff', '--name-only', tag])), // tag -> working tree: commits + staged + unstaged
    ...lines(git(['ls-files', '--others', '--exclude-standard'])),
  ])
  if (!changed.length) {
    console.log(`layer-app-typecheck: SKIPPED — no layer file changed since ${tag} (--force to run anyway)`)
    process.exit(0)
  }
  console.log(`layer-app-typecheck: ${changed.length} layer file(s) changed since ${tag}, e.g. ${changed.slice(0, 3).join(', ')}`)
}

const tmp = mkdtempSync(join(tmpdir(), 'nuxt-base-layer-app-'))
const app = join(tmp, 'app')
const step = (label, cmd, args, opts = {}) => {
  const started = Date.now()
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts })
  const secs = ((Date.now() - started) / 1000).toFixed(0)
  if (r.status === 0) {
    console.log(`  ok   ${label} (${secs}s)`)
    return r.stdout
  }
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`
  const errors = out.split('\n').filter((l) => /error TS\d+/.test(l))
  console.error(`  FAIL ${label} (${secs}s, exit ${r.status ?? r.signal ?? r.error?.message})`)
  console.error((errors.length ? errors.slice(0, 20) : out.split('\n').slice(-30)).join('\n'))
  if (!flags.keep) rmSync(tmp, { recursive: true, force: true })
  else console.error(`  temp app kept: ${app}`)
  process.exit(1)
}

try {
  const ctx = join(tmp, 'ctx.json')
  writeFileSync(ctx, JSON.stringify({ title: 'Layer App', layerRef: REPO }))
  // --port only fills generated config; nothing is started
  step('scaffold nuxt-app (layer = this working tree)', process.execPath, [join(REPO, 'kit/bin/scaffold.mjs'), 'new', 'layer-app', '--kind', 'nuxt-app', '--dir', app, '--port', '39990', '--context', ctx, '--json'])
  step('npm install', 'npm', ['install', '--no-audit', '--no-fund', '--prefer-offline'], { cwd: app, timeout: 600_000 })
  step('npm run typecheck (nuxt typecheck in the app)', 'npm', ['run', 'typecheck'], { cwd: app, timeout: 300_000 })
  console.log('layer-app-typecheck: PASS')
} finally {
  if (flags.keep) console.log(`  temp app kept: ${app}`)
  else rmSync(tmp, { recursive: true, force: true })
}
