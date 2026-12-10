// {{kit.title}} — Nuxt 4 SPA on the nuxt-base layer (the layer sets ssr: false, Tailwind 4, tokens, head defaults).
// Do not add @nuxtjs/tailwindcss or a second tailwindcss() plugin.
// @kit:if layer:installed
// The layer is the installed devDependency @like12like12s/nuxt-base (a release tarball), never a 'github:' extends: c12
// deletes and re-downloads such a layer on every config load, which breaks a build running on the same node_modules.
// Bump the layer = change the tag in package.json + npm install (nuxtBase() refuses a stale install).
import { nuxtBase } from '@like12like12s/nuxt-base/layer.mjs'

export default defineNuxtConfig({
  extends: [nuxtBase(import.meta.url)],
// @kit:else
// Bump the layer = change the tag below.
export default defineNuxtConfig({
  extends: ['{{kit.layerRef}}'],
// @kit:end
  devServer: { host: '0.0.0.0', port: {{kit.port}} },
{{kit.nuxtConfig}}})
