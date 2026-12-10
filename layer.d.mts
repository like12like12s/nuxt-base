// Types of layer.mjs. Also the package's `types` entry: Nuxt adds `{ types: '@like12like12s/nuxt-base' }` to an app's
// type references when the layer's own module comes from node_modules, and `main` (nuxt.config.ts) must not be what
// that resolves to — the app program has no defineNuxtConfig there (t3800).
export declare const PACKAGE: '@like12like12s/nuxt-base'
export declare function pinnedVersion(spec: unknown): string | null
export declare function nuxtBase(configUrl: string): string
