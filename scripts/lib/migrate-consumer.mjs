// Pure: turn a consumer's `extends: ['github:like12like12s/nuxt-base#vX.Y.Z']` into the installed-layer form (t3800).
// Text in, text out — scripts/migrate-consumer.mjs does the file I/O.
export const PACKAGE = '@like12like12s/nuxt-base'
export const IMPORT = `import { nuxtBase } from '${PACKAGE}/layer.mjs'`
export const tarball = (version) => `https://github.com/like12like12s/nuxt-base/archive/refs/tags/v${version}.tar.gz`
const GITHUB_REF = /(['"])github:like12like12s\/nuxt-base#v\d+\.\d+\.\d+\1/g

/** @returns {{ text: string, changed: boolean }} throws when the config extends the layer in no form it knows */
export function migrateConfig(text) {
  if (text.includes('nuxtBase(import.meta.url)')) return { text, changed: false }
  const refs = text.match(GITHUB_REF) ?? []
  if (refs.length !== 1) throw new Error(`expected one 'github:like12like12s/nuxt-base#vX.Y.Z' extends entry, found ${refs.length}`)
  let out = text.replace(GITHUB_REF, 'nuxtBase(import.meta.url)')
  const lines = out.split('\n')
  // The import goes before the first import/export statement, after the file's leading comments.
  const at = lines.findIndex((l) => /^(import|export)\b/.test(l))
  if (at < 0) throw new Error('no import/export statement in nuxt.config.ts')
  const isImport = lines[at].startsWith('import')
  lines.splice(at, 0, ...(isImport ? [IMPORT] : [IMPORT, '']))
  out = lines.join('\n')
  return { text: out, changed: true }
}

const parts = (v) => v.split('.').map(Number)
const newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }

/** package.json text -> text with the layer pinned to `version` (never below a tarball it already pins); keeps the indent. */
export function migratePackage(text, version) {
  const pkg = JSON.parse(text)
  const pinned = /\/v(\d+\.\d+\.\d+)\.tar\.gz$/.exec(pkg.devDependencies?.[PACKAGE] ?? '')?.[1]
  if (pinned && newer(pinned, version)) version = pinned
  const indent = /^\{\n([ \t]+)"/.exec(text)?.[1] ?? '  '
  if (pkg.dependencies?.[PACKAGE]) delete pkg.dependencies[PACKAGE]
  const dev = { ...pkg.devDependencies, [PACKAGE]: tarball(version) }
  pkg.devDependencies = Object.fromEntries(Object.entries(dev).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  return JSON.stringify(pkg, null, indent) + '\n'
}
