// scripts/lib/migrate-consumer.mjs: github: extends -> installed layer (t3800).
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { IMPORT, migrateConfig, migratePackage, tarball } from '../../scripts/lib/migrate-consumer.mjs'

describe('migrateConfig', () => {
  it('replaces the github: ref and adds the import after the leading comments', () => {
    const before = `// my app\n// more\nexport default defineNuxtConfig({\n  extends: ['github:like12like12s/nuxt-base#v0.5.10'],\n})\n`
    const { text, changed } = migrateConfig(before)
    expect(changed).toBe(true)
    expect(text).toBe(`// my app\n// more\n${IMPORT}\n\nexport default defineNuxtConfig({\n  extends: [nuxtBase(import.meta.url)],\n})\n`)
  })
  it('puts the import with the other imports', () => {
    const { text } = migrateConfig(`import x from 'y'\nexport default defineNuxtConfig({ extends: ["github:like12like12s/nuxt-base#v1.2.3"] })\n`)
    expect(text).toBe(`${IMPORT}\nimport x from 'y'\nexport default defineNuxtConfig({ extends: [nuxtBase(import.meta.url)] })\n`)
  })
  it('is a no-op on a migrated config, and refuses one it does not know', () => {
    const done = `${IMPORT}\nexport default defineNuxtConfig({ extends: [nuxtBase(import.meta.url)] })\n`
    expect(migrateConfig(done)).toEqual({ text: done, changed: false })
    expect(() => migrateConfig(`export default defineNuxtConfig({ extends: ['../nuxt-base'] })\n`)).toThrow(/found 0/)
  })
})

describe('migratePackage', () => {
  it('never pins below a tarball the app already pins', () => {
    const out = migratePackage(JSON.stringify({ devDependencies: { '@like12like12s/nuxt-base': tarball('0.5.20') } }), '0.5.15')
    expect(JSON.parse(out).devDependencies['@like12like12s/nuxt-base']).toBe(tarball('0.5.20'))
  })
  it('pins the tarball in devDependencies (sorted), keeps the indent, moves it out of dependencies', () => {
    const out = migratePackage(`{\n    "name": "a",\n    "dependencies": { "@like12like12s/nuxt-base": "x", "nuxt": "^4" },\n    "devDependencies": { "vitest": "^5" }\n}\n`, '0.5.15')
    const pkg = JSON.parse(out)
    expect(out.startsWith('{\n    "name"')).toBe(true)
    expect(pkg.dependencies).toEqual({ nuxt: '^4' })
    expect(Object.keys(pkg.devDependencies)).toEqual(['@like12like12s/nuxt-base', 'vitest'])
    expect(pkg.devDependencies['@like12like12s/nuxt-base']).toBe(tarball('0.5.15'))
  })
})
