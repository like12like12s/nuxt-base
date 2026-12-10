// Installed-layer entry for consumer apps (t3800). A consumer adds nuxt-base as a devDependency pinned to a release
// tarball and extends the installed dir:
//   package.json   "@like12like12s/nuxt-base": "https://github.com/like12like12s/nuxt-base/archive/refs/tags/vX.Y.Z.tar.gz"
//   nuxt.config.ts import { nuxtBase } from '@like12like12s/nuxt-base/layer.mjs'
//                  export default defineNuxtConfig({ extends: [nuxtBase(import.meta.url)], ... })
// Never `extends: ['github:…']`: c12 deletes and re-downloads such a layer (node_modules/.c12/<layer>) on every config
// load, so a second nuxt process on the same node_modules (worktree symlink, parallel gate steps) removes the layer
// under a running build (UNRESOLVED_IMPORT, t3770).
// Plain JS, node builtins only: it runs inside the consumer's config load, before any of the layer's deps.
import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PACKAGE = '@like12like12s/nuxt-base'

// 'https://github.com/like12like12s/nuxt-base/archive/refs/tags/v1.2.3.tar.gz' or 'github:like12like12s/nuxt-base#v1.2.3'
// -> '1.2.3'; a spec that pins no release tag (a path, a branch) -> null = not checked.
export function pinnedVersion(spec) {
  const m = typeof spec === 'string' ? /(?:\/v|#v)(\d+\.\d+\.\d+)(?:\.tar\.gz)?$/.exec(spec) : null
  return m ? m[1] : null
}

// The nearest package.json at or above `dir` that declares the layer, or null.
function declaringPackage(dir) {
  for (let d = dir; ; d = dirname(d)) {
    const file = join(d, 'package.json')
    if (existsSync(file)) {
      const pkg = JSON.parse(readFileSync(file, 'utf8'))
      const spec = pkg.devDependencies?.[PACKAGE] ?? pkg.dependencies?.[PACKAGE]
      if (spec) return { file, spec }
    }
    if (dirname(d) === d) return null
  }
}

/**
 * Absolute dir of the installed layer, for `extends`. Throws when it is not installed, or when the installed version
 * is not the one package.json pins (a bump without `npm install` must not build against the old layer).
 * @param {string} configUrl `import.meta.url` of the consumer's nuxt.config.ts
 */
export function nuxtBase(configUrl) {
  const appDir = dirname(fileURLToPath(configUrl))
  const declared = declaringPackage(appDir)
  if (!declared) throw new Error(`nuxt-base: no package.json at or above ${appDir} declares ${PACKAGE} — add it as a devDependency pinned to a release tarball`)
  let manifest
  try {
    manifest = createRequire(configUrl).resolve(`${PACKAGE}/package.json`)
  } catch {
    throw new Error(`nuxt-base: ${PACKAGE} is declared in ${declared.file} but not installed — run npm install`)
  }
  const installed = JSON.parse(readFileSync(manifest, 'utf8')).version
  const wanted = pinnedVersion(declared.spec)
  if (wanted && wanted !== installed) throw new Error(`nuxt-base: ${installed} is installed, ${declared.file} pins ${wanted} — run npm install`)
  return dirname(manifest)
}
