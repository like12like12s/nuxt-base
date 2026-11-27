// Client-only `nuxt generate` guard (t1855).
// With ssr:false Nuxt adds `/index.html` to the prerender routes next to `/`; both write <publicDir>/index.html in
// parallel and the interleaved writes leave a torn file (stray __NUXT_DATA__ text under the page, keeper t1698).
// `/index.html` alone produces the identical SPA shell, so `/` is skipped. After prerendering every HTML file is
// checked to be one complete document and the generate fails otherwise, so a regression cannot ship silently.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { defineNuxtModule } from 'nuxt/kit'

/** One complete HTML document: exactly one `</html>` and nothing but whitespace after it. */
export function isCompleteHtml(html: string): boolean {
  return html.split('</html>').length === 2 && html.trimEnd().endsWith('</html>')
}

/** Broken or missing HTML files under a generated public dir (`_nuxt` assets are skipped). */
export function findBrokenHtml(publicDir: string): string[] {
  const bad: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) {
        if (name !== '_nuxt') walk(p)
      } else if (p.endsWith('.html') && !isCompleteHtml(readFileSync(p, 'utf8'))) bad.push(p)
    }
  }
  walk(publicDir)
  if (!readdirSync(publicDir).includes('index.html')) bad.push(join(publicDir, 'index.html (missing)'))
  return bad
}

export default defineNuxtModule({
  meta: { name: 'nuxt-base:spa-generate' },
  setup(_options, nuxt) {
    if (nuxt.options.ssr) return
    nuxt.hook('nitro:init', (nitro) => {
      // Nuxt adds `/index.html` only on static (generate) builds; a plain `nuxt build` that prerenders `/` keeps it.
      if (!nitro.options.static) return
      nitro.options.prerender.ignore = [...(nitro.options.prerender.ignore || []), (path: string) => path === '/']
      nitro.hooks.hook('prerender:done', () => {
        const bad = findBrokenHtml(nitro.options.output.publicDir)
        if (bad.length) throw new Error(`nuxt-base spa-generate: broken HTML after prerender (t1855)\n  ${bad.join('\n  ')}`)
      })
    })
  },
})
