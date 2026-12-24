// How a consumer re-skins the layer's tokens (t1908). Utilities are generated only in the layer's base.css (the one
// `@import "tailwindcss"`); a consumer css that merely `@reference`s tailwindcss emits no theme variables, so an
// `@theme { --color-bg: … }` there is silently dropped. The supported override is a plain `:root { --color-bg: … }`,
// which works only while the layer's utilities read the token through var() — this spec pins both facts.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from '@tailwindcss/node'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const cssDir = join(root, 'app/assets/css')

async function build(css: string, candidates: string[]) {
  const compiler = await compile(css, { base: cssDir, onDependency: () => {} })
  return compiler.build(candidates)
}

describe('token override path (README "Tokens")', () => {
  it('layer utilities read tokens via var(), and the vars are emitted on :root', async () => {
    const out = await build(readFileSync(join(cssDir, 'base.css'), 'utf8'), ['bg-bg', 'text-fg', 'rounded-ui'])
    expect(out).toMatch(/\.bg-bg\s*\{[^}]*background-color:\s*var\(--color-bg\)/)
    expect(out).toMatch(/\.text-fg\s*\{[^}]*color:\s*var\(--color-fg\)/)
    expect(out).toMatch(/\.rounded-ui\s*\{[^}]*border-radius:\s*var\(--radius-ui\)/)
    expect(out).toMatch(/:root,\s*:host\s*\{[^}]*--color-bg:/)
  })

  it('text-danger and bg-danger read separate tokens: a fill dark enough behind text is too dark as text (t5490)', async () => {
    const out = await build(readFileSync(join(cssDir, 'base.css'), 'utf8'), ['bg-danger', 'text-danger', 'text-danger-fg'])
    expect(out).toMatch(/\.bg-danger\s*\{[^}]*background-color:\s*var\(--color-danger\)/)
    expect(out).toMatch(/\.text-danger\s*\{[^}]*color:\s*var\(--text-color-danger\)/)
    expect(out).toMatch(/\.text-danger-fg\s*\{[^}]*color:\s*var\(--color-danger-fg\)/)
  })

  it('an @theme block in a consumer css that only @references tailwindcss emits nothing', async () => {
    const out = await build('@reference "tailwindcss";\n@theme { --color-bg: #ff0000; }\n', ['bg-bg'])
    expect(out).not.toContain('#ff0000')
    expect(out).not.toContain('--color-bg')
  })

  it('a plain :root override in a consumer css survives the compile unlayered (beats the layer\'s @layer theme)', async () => {
    const out = await build('@reference "tailwindcss";\n:root { --color-bg: #ff0000; }\n', [])
    expect(out).toMatch(/^:root\s*\{\s*--color-bg:\s*#ff0000;?\s*\}/m)
    expect(out).not.toContain('@layer')
  })
})
