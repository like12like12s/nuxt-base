#!/usr/bin/env node
// Move a consumer app from `extends: ['github:like12like12s/nuxt-base#vX.Y.Z']` to the installed layer (t3800):
// pins the release tarball in its package.json and extends nuxtBase(import.meta.url). Run `npm install` after it,
// then the app's gate + build. Why: c12 deletes and re-downloads a github: layer on every config load (t3770).
//
//   node scripts/migrate-consumer.mjs <dir with nuxt.config.ts> [--version X.Y.Z]   (default: this repo's version)
// Exit: 0 migrated or already migrated, 1 the config is in a form it does not know, 2 usage.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { migrateConfig, migratePackage } from './lib/migrate-consumer.mjs'

let args
try {
  args = parseArgs({ allowPositionals: true, options: { version: { type: 'string' } } })
} catch (err) {
  console.error(`migrate-consumer: ${err.message}`)
  process.exit(2)
}
const dir = resolve(args.positionals[0] ?? '')
const version = args.values.version ?? JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
const config = join(dir, 'nuxt.config.ts')
const pkgFile = join(dir, 'package.json')
if (!args.positionals[0] || !existsSync(config) || !existsSync(pkgFile)) {
  console.error('usage: migrate-consumer.mjs <dir with nuxt.config.ts and package.json> [--version X.Y.Z]')
  process.exit(2)
}
if (!/^\d+\.\d+\.\d+$/.test(version) || version.split('.').map(Number).reduce((a, n) => a * 1000 + n, 0) < 5015) {
  console.error(`migrate-consumer: --version ${version} — layer.mjs ships from 0.5.15 on`)
  process.exit(2)
}
try {
  // Both computed before either is written: a package.json that does not parse must not leave a half-migrated app.
  const c = migrateConfig(readFileSync(config, 'utf8'))
  const pkgText = migratePackage(readFileSync(pkgFile, 'utf8'), version)
  writeFileSync(pkgFile, pkgText)
  if (c.changed) writeFileSync(config, c.text)
  console.log(`migrate-consumer: ${dir} -> nuxt-base ${version} installed${c.changed ? '' : ' (config already on nuxtBase)'} — now: npm install, gate, build`)
} catch (err) {
  console.error(`migrate-consumer: ${config}: ${err.message}`)
  process.exit(1)
}
