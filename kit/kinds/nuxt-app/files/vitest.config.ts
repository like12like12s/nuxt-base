import { existsSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineVitestConfig } from '@nuxt/test-utils/config'

// @nuxt/test-utils injects its runtime entry as a setupFile by absolute real path. When node_modules is a symlink to
// another checkout (a clean-checkout test run), that path is outside the project root and Vite's fs.allow refuses it
// ("Cannot find module /@fs/.../entry.mjs") — so the real node_modules dir is allowed explicitly.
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
    include: ['tests/unit/**/*.spec.ts'],
    environment: 'nuxt',
    environmentOptions: { nuxt: { domEnvironment: 'happy-dom' } },
  },
})
