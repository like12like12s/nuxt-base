import { existsSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineVitestConfig } from '@nuxt/test-utils/config'

// @nuxt/test-utils injects its runtime entry as a setupFile by absolute real path. When node_modules is a symlink to
// another checkout (ai verify's clean-checkout run, t1841), that path is outside the project root and Vite's fs.allow
// refuses it ("Cannot find module /@fs/.../entry.mjs") — so the real node_modules dir is allowed explicitly.
// (no node_modules here = deps hoisted to a parent: nothing extra to allow)
const nodeModulesDir = fileURLToPath(new URL('./node_modules', import.meta.url))
// Two layouts: node_modules itself is the link, or it is a real dir with one link per package (then only the package's
// real path leads to the other checkout's node_modules).
const testUtils = join(nodeModulesDir, '@nuxt/test-utils')
const nodeModules = [
  ...(existsSync(nodeModulesDir) ? [realpathSync(nodeModulesDir)] : []),
  ...(existsSync(testUtils) ? [dirname(dirname(realpathSync(testUtils)))] : []),
]

export default defineVitestConfig({
  server: { fs: { allow: nodeModules } },
  test: {
    // kit/tests = the generator's own unit tests; they opt out of the nuxt environment per file (@vitest-environment node)
    include: ['tests/unit/**/*.spec.ts', 'kit/tests/**/*.spec.ts', 'packages/*/tests/**/*.spec.ts'],
    environment: 'nuxt',
    // The kit specs start real processes (the CLI, git, gitleaks, lock contenders): a slow CI runner must not turn that
    // into a timeout. No spec relies on the 5 s default (kit/tests/dogfood.spec.ts checks this value).
    testTimeout: 30_000,
    hookTimeout: 30_000,
    environmentOptions: { nuxt: { rootDir: 'playground', domEnvironment: 'happy-dom' } },
  },
})
