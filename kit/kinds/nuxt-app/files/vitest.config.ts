import { existsSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineVitestConfig } from '@nuxt/test-utils/config'

// @nuxt/test-utils injects its runtime entry as a setupFile by absolute real path. When node_modules is a symlink to
// another checkout (a clean-checkout test run), that path is outside the project root and Vite's fs.allow refuses it
// ("Cannot find module /@fs/.../entry.mjs") — so the real node_modules dir is allowed explicitly.
// (no node_modules here = deps hoisted to a parent: nothing extra to allow)
const nodeModulesDir = fileURLToPath(new URL('./node_modules', import.meta.url))
const nodeModules = existsSync(nodeModulesDir) ? [realpathSync(nodeModulesDir)] : []

export default defineVitestConfig({
  server: { fs: { allow: nodeModules } },
  test: {
    include: ['tests/unit/**/*.spec.ts'],
    environment: 'nuxt',
    environmentOptions: { nuxt: { domEnvironment: 'happy-dom' } },
  },
})
