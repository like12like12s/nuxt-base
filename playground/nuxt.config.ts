// Fixture app: extends the layer by relative path (CI/local). Real apps use 'github:like12like12s/nuxt-base#vX.Y.Z'.
export default defineNuxtConfig({
  extends: ['..'],
  devServer: { host: '0.0.0.0', port: 3517 },
  // Test-only (tests/unit/spa-generate.spec.ts): generate into a tmp dir so the e2e build in .output is left alone.
  ...(process.env.NUXT_BASE_GENERATE_OUT ? { nitro: { output: { dir: process.env.NUXT_BASE_GENERATE_OUT } } } : {}),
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
