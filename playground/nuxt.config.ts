import { basename } from 'node:path'

// Fixture app: extends the layer by relative path (CI/local). Real apps install the tarball and use nuxtBase() (layer.mjs).
export default defineNuxtConfig({
  extends: ['..'],
  devServer: { host: '0.0.0.0', port: 3517 },
  // Test-only (tests/unit/spa-generate.spec.ts): own buildDir + tmp output, so the e2e .output and the .nuxt that parallel
  // nuxt-environment specs read are left alone. The buildDir stays inside the repo: from /tmp the server deps don't resolve.
  // It is named after the output dir, so every run has its own and parallel runs never meet on one nuxt.lock (t5504).
  ...(process.env.NUXT_BASE_GENERATE_OUT
    ? { buildDir: `node_modules/.cache/${basename(process.env.NUXT_BASE_GENERATE_OUT)}`, nitro: { output: { dir: process.env.NUXT_BASE_GENERATE_OUT } } }
    : {}),
  // Test-only probe for tests/unit/spa-generate.spec.ts: tear a prerendered file so the layer's post-generate check must fail.
  hooks: process.env.NUXT_BASE_TORN_PROBE
    ? {
        'nitro:init': (nitro) => {
          nitro.hooks.hook('prerender:route', async (route) => {
            if (route.route !== '/200.html') return
            const { appendFileSync } = await import('node:fs')
            appendFileSync(`${nitro.options.output.publicDir}/200.html`, '"data":{}}</script></body></html>')
          })
        },
      }
    : {},
})
