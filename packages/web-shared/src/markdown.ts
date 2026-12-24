// Small markdown -> safe HTML, for v-html. The source is escaped first; only the constructs below make tags: headings,
// paragraphs, nested and task lists, tables, quotes, rules, fenced code, `code`, **bold**, *italic*, ~~del~~,
// ==mark==, links. Not a full CommonMark parser: no raw HTML, no images, no reference links.
//
// The app brings the look: `classes` (written in the app's own source, where its Tailwind build finds them) and, where
// a class is not enough, a hook that returns the HTML of one construct. A hook gets text that is already escaped.

export interface MarkdownClasses {
  headings: readonly string[] // h1 first; a deeper level than given uses the last one
  p: string
  code: string
  pre: string
  strong: string
  em: string
  del: string
  mark: string
  a: string
  ul: string
  ol: string
  /** lists inside a list; default = `ul` / `ol` */
  ulNested: string
  olNested: string
  taskItem: string
  taskBox: string
  quote: string
  quoteP: string
  hr: string
  tableWrap: string
  table: string
  th: string
  td: string
}

export interface MarkdownOptions {
  classes?: Partial<MarkdownClasses>
  /** false = no links at all (text inside a button: no nested interactive content) */
  links?: boolean
  /** the HTML of a link whose address already passed the allowlist */
  link?: (url: string, label: string) => string
  /** the HTML of `inline code` */
  inlineCode?: (code: string) => string
  /** true when `inlineCode` returns something interactive: a link label holding code stays text, the address follows it */
  codeIsInteractive?: boolean
  /** opening and closing HTML of a fenced block; the lines between them are escaped text */
  codeBlock?: { open: (lang: string) => string; close: string }
  /** a last pass over the escaped text outside code, links and tags, one call per piece between them: wrap what it finds
   * in `stash(html)` */
  refs?: (text: string, stash: (html: string) => string) => string
}

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Placeholder delimiter of inline(). Stripped from every source first, so no input can forge a placeholder and have
// generated HTML spliced into an attribute.
const PH = '\u0000'
const KEPT = /\u0000\d+\u0000/g
const KEPT_SPLIT = /(\u0000\d+\u0000)/
const clean = (s: string) => s.replaceAll(PH, '\uFFFD')

const cls = (c: string | undefined) => (c ? ` class="${c}"` : '')

/** An allowlist, not a denylist: http, https, mailto, root-relative and #fragment. "/" means this origin only:
 * //host and /\host leave it. An address holding a placeholder (code inside it) is never a link. */
const safeUrl = (url: string) => /^(https?:|mailto:|\/(?![/\\])|#)/i.test(url) && !url.includes(PH)

// Bounded lengths keep the scans linear on hostile long lines. URL characters are printable ASCII minus " < >:
// text in another script glued to a URL stays out of it, and so does a tag an earlier pass generated.
const URL_CH = '[!#-;=?-~]'
const MD_LINK = /\[([^[\]\n]{1,1000})\]\(([^)\s"<>]{1,2048})\)/g
const AUTOLINK = new RegExp(`&lt;(https?:${URL_CH}{1,2048}?)&gt;`, 'g')
const BARE_URL = new RegExp(`https?:\\/\\/${URL_CH}{1,2048}`, 'g')
const EM = /(^|[\s(])\*(?!\s)([^*\n]*[^\s*])\*(?=$|[\s.,!?)])/g
// both ends hug the text and neither == touches a word, so `a == b == c` and `x==1 && y==2` stay plain
const MARK = /(^|[^\w=])==(?=[^\s=])([^=\n]*?[^\s=])==(?![\w=])/g

/** a bare URL without the punctuation or closing quote after it; a ")" stays when the URL opened it */
const trimUrl = (raw: string): string => {
  const url = raw.replace(/&(?:quot|lt|gt);.*$/, '')
  let extra = 0 // closing brackets the URL never opened
  for (const ch of url) extra += ch === ')' ? 1 : ch === '(' ? -1 : 0
  let end = url.length
  for (;;) {
    const last = url[end - 1] ?? ''
    if (url.endsWith('&amp;', end)) end -= 5 // one character of the source
    else if (last === ')' ? extra-- > 0 : last && '.,;:!?]\''.includes(last)) end--
    else return url.slice(0, end)
  }
}

/** Constructs that must not feed each other (code is never linkified, a link never linked again, a class name never read
 * as text) are pulled out to placeholders and restored at the end. */
function inline(s: string, o: MarkdownOptions): string {
  const c = o.classes ?? {}
  const keep: string[] = []
  const stash = (html: string) => `${PH}${keep.push(html) - 1}${PH}`
  const tag = (name: 'strong' | 'em' | 'del' | 'mark', body: string) => stash(`<${name}${cls(c[name])}>`) + body + stash(`</${name}>`)
  const em = (_m: string, before: string, body: string) => before + tag('em', body)
  const codes = new Set<string>()
  const link = (url: string, label: string) => {
    if (!safeUrl(url)) return `${label} (${url})`
    return o.link ? o.link(url, label) : `<a href="${url}" target="_blank" rel="noopener"${cls(c.a)}>${label}</a>`
  }
  let out = escapeHtml(s)
    .replace(/(`{1,3})([^`]+)\1/g, (_m, _ticks: string, code: string) => {
      const kept = stash(o.inlineCode ? o.inlineCode(code) : `<code${cls(c.code)}>${code}</code>`)
      codes.add(kept)
      return kept
    })
    .replace(MARK, (_m, before: string, body: string) => before + tag('mark', body))
    .replace(/~~([^~\n]+)~~/g, (_m, body: string) => tag('del', body))
    .replace(/\*\*((?:[^*]|\*[^*])+?)\*\*/g, (_m, body: string) => tag('strong', body.replace(EM, em)))
    .replace(EM, em)
  if (o.links !== false) {
    out = out
      .replace(MD_LINK, (_m, label: string, url: string) =>
        o.codeIsInteractive && label.match(KEPT)?.some((k) => codes.has(k)) ? `${label} (${url})` : stash(link(url, label)))
      .replace(AUTOLINK, (_m, url: string) => stash(link(url, url)))
      .replace(BARE_URL, (m: string) => {
        const url = trimUrl(m)
        return stash(link(url, url)) + m.slice(url.length)
      })
    if (o.refs) out = out.split(KEPT_SPLIT).map((piece, i) => (i % 2 || !piece ? piece : o.refs!(piece, stash))).join('')
  }
  // a stash can hold another placeholder (code inside a link label)
  for (let prev = ''; out !== prev;) {
    prev = out
    out = out.replace(/\u0000(\d+)\u0000/g, (m, i: string) => keep[Number(i)] ?? m)
  }
  return out
}

/** One line of inline markdown, no blocks. */
export function renderMarkdownInline(source: string | null | undefined, opts: MarkdownOptions = {}): string {
  return typeof source === 'string' ? inline(clean(source), opts) : ''
}

const cells = (line: string) => line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((x) => x.trim())

export function renderMarkdown(source: string | null | undefined, opts: MarkdownOptions = {}): string {
  if (typeof source !== 'string' || !source) return ''
  const c = opts.classes ?? {}
  const il = (s: string) => inline(s, opts)
  const block = opts.codeBlock ?? {
    open: (lang: string) => `<pre${cls(c.pre)}><code${lang ? ` data-lang="${lang}"` : ''}>`,
    close: '</code></pre>',
  }
  const out: string[] = []
  const lists: { tag: 'ul' | 'ol'; depth: number }[] = [] // the open lists, outermost first; 2 spaces = one level
  const closeLists = (n = 0) => { while (lists.length > n) out.push(`</${lists.pop()!.tag}>`) }
  let inCode = false
  let inQuote = false
  const closeQuote = () => { if (inQuote) { out.push('</blockquote>'); inQuote = false } }
  let table: string[][] = []
  const flushTable = () => {
    if (!table.length) return
    const hasHead = table.length > 1 && table[1]!.every((x) => /^:?-+:?$/.test(x))
    const row = (tag: 'th' | 'td', r: string[]) => `<tr>${r.map((x) => `<${tag}${cls(c[tag])}>${il(x)}</${tag}>`).join('')}</tr>`
    out.push(`<div${cls(c.tableWrap)}><table${cls(c.table)}>`)
    if (hasHead) out.push(`<thead>${row('th', table[0]!)}</thead>`)
    out.push(`<tbody>${(hasHead ? table.slice(2) : table).map((r) => row('td', r)).join('')}</tbody></table></div>`)
    table = []
  }

  for (const raw of clean(source).split('\n')) {
    const t = raw.trim()
    // the language holds no backtick: ```x``` on one line is inline code
    const fence = t.match(inCode ? /^```()/ : /^`{3,}([^`]*)$/)
    if (fence) {
      if (inCode) out.push(block.close)
      else {
        closeLists(); closeQuote(); flushTable()
        out.push(block.open(escapeHtml(fence[1]!.trim())))
      }
      inCode = !inCode
      continue
    }
    if (inCode) { out.push(escapeHtml(raw) + '\n'); continue }

    if (t.startsWith('|') && t.endsWith('|') && t.length > 2) {
      closeLists(); closeQuote()
      table.push(cells(t))
      continue
    }
    flushTable()
    if (!t) { closeLists(); closeQuote(); continue }

    const quote = t.match(/^>\s?(.*)$/)
    if (quote) {
      closeLists()
      if (!inQuote) { out.push(`<blockquote${cls(c.quote)}>`); inQuote = true }
      if (quote[1]) out.push(`<p${cls(c.quoteP ?? c.p)}>${il(quote[1])}</p>`)
      continue
    }
    closeQuote()

    const h = t.match(/^(#{1,6})\s+(.*)$/)
    if (h) {
      closeLists()
      const level = h[1]!.length
      out.push(`<div${cls(c.headings?.[level - 1] ?? c.headings?.at(-1))}>${il(h[2]!)}</div>`)
      continue
    }
    if (/^(-{3,}|\*{3,})$/.test(t)) { closeLists(); out.push(`<hr${cls(c.hr)}>`); continue }

    const item = t.match(/^(?:[-*]|(\d+)\.)\s+(.*)$/)
    if (item) {
      const depth = Math.floor((raw.length - raw.trimStart().length) / 2)
      const tag = item[1] === undefined ? 'ul' : 'ol'
      while (lists.length && lists.at(-1)!.depth > depth) closeLists(lists.length - 1)
      if (lists.at(-1)?.depth === depth && lists.at(-1)!.tag !== tag) closeLists(lists.length - 1)
      if (lists.at(-1)?.depth !== depth) {
        const look = lists.length ? c[`${tag}Nested`] ?? c[tag] : c[tag]
        // a numbered list that does not start at 1 keeps its own numbering
        out.push(`<${tag}${item[1] && item[1] !== '1' ? ` start="${Number(item[1])}"` : ''}${cls(look)}>`)
        lists.push({ tag, depth })
      }
      const task = item[2]!.match(/^\[([ xX])\]\s+(.*)$/)
      out.push(task
        ? `<li${cls(c.taskItem)}><input type="checkbox" disabled${task[1] === ' ' ? '' : ' checked'}${cls(c.taskBox)}><span>${il(task[2]!)}</span></li>`
        : `<li>${il(item[2]!)}</li>`)
      continue
    }
    closeLists()
    out.push(`<p${cls(c.p)}>${il(t)}</p>`)
  }
  if (inCode) out.push(block.close)
  flushTable(); closeQuote(); closeLists()
  return out.join('')
}
