// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { renderMarkdown, renderMarkdownInline, type MarkdownOptions } from '../src/markdown'

const dom = (src: string, opts?: MarkdownOptions) => {
  const el = document.createElement('div')
  el.innerHTML = renderMarkdown(src, opts)
  return el
}
const hrefs = (src: string) => [...dom(src).querySelectorAll('a')].map((a) => a.getAttribute('href'))

describe('blocks', () => {
  it('one list holds its items; nested and mixed lists', () => {
    expect(renderMarkdown('- a\n- b\n  - c\n- d')).toBe('<ul><li>a</li><li>b</li><ul><li>c</li></ul><li>d</li></ul>')
    expect(renderMarkdown('- a\n1. b')).toBe('<ul><li>a</li></ul><ol><li>b</li></ol>')
    expect(renderMarkdown('3. c\n4. d')).toBe('<ol start="3"><li>c</li><li>d</li></ol>')
  })
  it('a list that starts indented or steps back unevenly still closes', () => {
    expect(renderMarkdown('    - a\n  - b\n- c')).toBe('<ul><li>a</li></ul><ul><li>b</li></ul><ul><li>c</li></ul>')
  })
  it('task items: only [x] is checked', () => {
    const boxes = [...dom('- [ ] todo\n- [x] done\n- [X] done').querySelectorAll('input')]
    expect(boxes.map((b) => b.hasAttribute('checked'))).toEqual([false, true, true])
  })
  it('tables with and without a header row', () => {
    const t = dom('|a|b|\n|---|:-:|\n|1|**2**|')
    expect([...t.querySelectorAll('th')].map((x) => x.textContent)).toEqual(['a', 'b'])
    expect(t.querySelector('td strong')!.textContent).toBe('2')
    expect(dom('|1|2|').querySelectorAll('thead')).toHaveLength(0)
  })
  it('quote lines merge; headings, rules, an unclosed fence', () => {
    expect(dom('> a\n> b').querySelectorAll('blockquote')).toHaveLength(1)
    expect(renderMarkdown('# T\n---', { classes: { headings: ['h1', 'h2'] } })).toBe('<div class="h1">T</div><hr>')
    expect(renderMarkdown('#### T', { classes: { headings: ['h1', 'h2'] } })).toBe('<div class="h2">T</div>')
    expect(renderMarkdown('```ts\n<b> **x**')).toBe('<pre><code data-lang="ts">&lt;b&gt; **x**\n</code></pre>')
  })
  it('nothing in, nothing out', () => {
    for (const s of ['', null, undefined]) expect(renderMarkdown(s)).toBe('')
  })
})

describe('inline', () => {
  it('emphasis, code, highlight; code-like text stays plain', () => {
    expect(renderMarkdownInline('**a *b* c** ~~d~~ ==e== `*f*`')).toBe('<strong>a <em>b</em> c</strong> <del>d</del> <mark>e</mark> <code>*f*</code>')
    expect(renderMarkdownInline('a == b == c, x==1, snake_case_x, 2 * 3 * 4')).toBe('a == b == c, x==1, snake_case_x, 2 * 3 * 4')
  })
  it('bare URLs leave punctuation, quotes and glued Thai text out', () => {
    expect(hrefs('see https://x.y/a, (https://x.y/b) <https://x.y/c> "https://x.y/d" https://x.y/eครับ https://x.y/f_(g)')).toEqual(
      ['https://x.y/a', 'https://x.y/b', 'https://x.y/c', 'https://x.y/d', 'https://x.y/e', 'https://x.y/f_(g)'])
  })
  it('an `&` at the end of a URL leaves no stray entity', () => {
    const el = dom('https://x.y/?a=1& next, https://x.y/?a=1&b=2;')
    expect(el.textContent).toBe('https://x.y/?a=1& next, https://x.y/?a=1&b=2;')
    expect([...el.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['https://x.y/?a=1', 'https://x.y/?a=1&b=2'])
  })
  it('a fence on one line is inline code, not the start of a block', () => {
    expect(renderMarkdown('```foo```\nafter **b**')).toBe('<p><code>foo</code></p><p>after <strong>b</strong></p>')
    expect(renderMarkdown('````md\nx\n````')).toBe('<pre><code data-lang="md">x\n</code></pre>')
  })
  it('a class with brackets does not break a formatted link label', () => {
    expect(renderMarkdownInline('[**a**](https://x)', { classes: { strong: 'text-[#fff]' } })).toContain('><strong class="text-[#fff]">a</strong></a>')
  })
  it('code is never linkified; links: false makes none', () => {
    expect(hrefs('`https://x.y` [l](https://x.y/`z`)')).not.toContain('https://x.y')
    expect(renderMarkdownInline('[a](https://x.y) https://x.y', { links: false })).toBe('[a](https://x.y) https://x.y')
  })
})

describe('hostile input', () => {
  it('raw HTML is text', () => {
    expect(dom('<img src=x onerror=alert(1)> **<script>x</script>**').querySelectorAll('img, script')).toHaveLength(0)
  })
  it.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'vbscript:x', '//evil.example', '/\\evil.example', 'file:///etc/passwd'])('%s is never an address', (url) => {
    expect(hrefs(`[x](${url})`)).toEqual([])
  })
  it('allowed: http, https, mailto, this origin, a fragment', () => {
    expect(hrefs('[a](http://x) [b](mailto:a@b.c) [c](/p) [d](#h)')).toEqual(['http://x', 'mailto:a@b.c', '/p', '#h'])
  })
  it('a forged placeholder splices nothing into an attribute', () => {
    const el = dom("[x](/onmouseover=location='//evil.example/'//) [y](/\u00000\u0000)")
    for (const a of el.querySelectorAll('*')) for (const n of a.getAttributeNames()) expect(n).not.toMatch(/^on/)
    expect(el.querySelectorAll('a')[1]!.getAttribute('href')).toBe('/\uFFFD0\uFFFD')
  })
  it('a quote in an address or a fence language stays inside its attribute', () => {
    expect(dom('[x](https://a/"onclick="b)').querySelector('[onclick]')).toBeNull()
    expect(dom('```a" onclick="b\nx\n```').querySelector('[onclick]')).toBeNull()
  })
  it('long hostile lines stay fast', () => {
    const t0 = performance.now()
    for (const s of ['['.repeat(50_000), '**'.repeat(25_000), 'https://'.repeat(6000), '=='.repeat(25_000), '`'.repeat(50_000), 'https://x' + ')'.repeat(50_000), 'https://x/' + '&'.repeat(50_000), '**a** '.repeat(10_000)]) renderMarkdown(s)
    expect(performance.now() - t0).toBeLessThan(3000)
  })
})

describe('hooks', () => {
  it('the app draws code, links, fences and its own refs', () => {
    const out = renderMarkdown('`t12` t34 [t56](https://x) [`c`](https://y)\n```sh\nls\n```', {
      inlineCode: (c) => `<button>${c}</button>`,
      codeIsInteractive: true,
      link: (url, label) => `<a href="${url}" data-own>${label}</a>`,
      codeBlock: { open: (lang) => `<pre data-l="${lang}">`, close: '</pre>' },
      refs: (text, stash) => text.replace(/\bt\d+\b/g, (r) => stash(`<i>${r}</i>`)),
    })
    expect(out).toBe('<p><button>t12</button> <i>t34</i> <a href="https://x" data-own>t56</a> <button>c</button> (<a href="https://y" data-own>https://y</a>)</p><pre data-l="sh">ls\n</pre>')
  })
  it('refs sees text only: no class names, no placeholder numbers', () => {
    const refs: MarkdownOptions['refs'] = (text, stash) => text.replace(/\d+/g, (n) => stash(`<i>${n}</i>`))
    expect(renderMarkdown('[#1 `c`](https://x) 0 **5**', { refs, classes: { strong: 'w-100' } })).toBe(
      '<p><a href="https://x" target="_blank" rel="noopener">#1 <code>c</code></a> <i>0</i> <strong class="w-100"><i>5</i></strong></p>')
  })
  it('bold in a label is not code: the link stays with interactive code', () => {
    expect(renderMarkdownInline('[**a**](https://x)', { codeIsInteractive: true })).toContain('<a href="https://x"')
  })
  it('the link hook never sees a refused address', () => {
    renderMarkdown('[x](javascript:1)', { link: () => { throw new Error('called') } })
  })
})
