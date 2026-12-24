// DO NOT EDIT — locked file from the nuxt-base kit (runtime/testing/layout-lint.ts). Its hash is recorded in .scaffold.json;
// `scaffold check` reports local edits and `scaffold update` overwrites them. Change it in the kit instead.
//
// Layout lint for Playwright: measures the page in the browser and judges the geometry with pure rules (no DOM: unit-tested).
//
//   expect((await settledLayoutLint(page)).violations).toEqual([])
//
//   row-height  interactive siblings on one line of a flex row or grid differ in height by > TOL
//   row-centre  ... or their vertical centres differ by > TOL
//   pad-asym    a button/card padding left≠right or top≠bottom by > TOL
//   pad-scale   a button/card padding side is off the 4px spacing scale
//   overflow    text runs out of its box (spills or is clipped without an ellipsis)
//   lost-gap    a display:contents wrapper under a parent that spaces its children (space-y-*): the wrapper has no box,
//               so its margin is dropped and its stacked kids touch
//
// Only what is visible is measured. Opt-out: `data-layout-lint="off"` skips an element and its subtree,
// `data-layout-lint="pad-asym overflow"` only those rules for that element; say why in a comment next to it.
import type { Page } from '@playwright/test'

export const TOL = 1
export const SCALE = 4

export type Rule = 'row-height' | 'row-centre' | 'pad-asym' | 'pad-scale' | 'overflow' | 'lost-gap'
export const RULES: Rule[] = ['row-height', 'row-centre', 'pad-asym', 'pad-scale', 'overflow', 'lost-gap']

export interface Violation { rule: Rule; id: string; detail: string }

/** one interactive child of a flex row: its border box, vertical axis only */
export interface RowKid { id: string; top: number; height: number; skip?: Rule[] }
/** a button/card's computed padding (px) */
export interface PadBox { id: string; kind: 'button' | 'card'; top: number; right: number; bottom: number; left: number }
/**
 * a display:contents element: its computed vertical margins (px, the browser
 * drops them), the margin its parent gives its other children (space-y), and
 * how many of its stacked kids touch the kid above them (gap <= TOL)
 */
export interface ContentsBox { id: string; top: number; bottom: number; parentGap: number; touching: number }
/** a text box's content extent vs its client box (px, scrollWidth/Height vs clientWidth/Height) */
export interface TextBox { id: string; scrollW: number; clientW: number; scrollH: number; clientH: number; fontSize: number }

const fmt = (n: number) => String(Math.round(n * 10) / 10)

/**
 * Split a row's kids into visual lines (a wrapping flex row puts kids on
 * several lines; only kids that share a line are compared). Kids overlap
 * vertically = same line.
 */
export function lines(kids: RowKid[]): RowKid[][] {
  const out: RowKid[][] = []
  for (const k of [...kids].sort((a, b) => a.top - b.top)) {
    const line = out.find((l) => l.some((o) => k.top < o.top + o.height && o.top < k.top + k.height))
    if (line) line.push(k)
    else out.push([k])
  }
  return out
}

export function judgeRow(row: string, kids: RowKid[]): Violation[] {
  const out: Violation[] = []
  for (const line of lines(kids)) {
    // a kid opted out of a rule (data-layout-lint on the kid) is left out of that comparison only
    const check = (rule: Rule, what: string, val: (k: RowKid) => number) => {
      const ks = line.filter((k) => !k.skip?.includes(rule))
      if (ks.length < 2) return
      const vs = ks.map(val)
      if (Math.max(...vs) - Math.min(...vs) <= TOL) return
      out.push({ rule, id: row, detail: `${what} ${ks.map((k, i) => `${k.id}=${fmt(vs[i]!)}`).join(' ')}` })
    }
    check('row-height', 'heights', (k) => k.height)
    check('row-centre', 'centres', (k) => k.top + k.height / 2)
  }
  return out
}

/** off the spacing scale: not a multiple of SCALE within half a pixel (sub-pixel zoom rounding) */
export function offScale(px: number, scale = SCALE): boolean {
  const r = px % scale
  return Math.min(r, scale - r) > 0.5
}

export function judgePad(p: PadBox): Violation[] {
  const out: Violation[] = []
  const sides = `t${fmt(p.top)} r${fmt(p.right)} b${fmt(p.bottom)} l${fmt(p.left)}`
  if (Math.abs(p.left - p.right) > TOL || Math.abs(p.top - p.bottom) > TOL) {
    out.push({ rule: 'pad-asym', id: p.id, detail: `${p.kind} padding ${sides}` })
  }
  const off = (['top', 'right', 'bottom', 'left'] as const).filter((s) => offScale(p[s]))
  if (off.length) out.push({ rule: 'pad-scale', id: p.id, detail: `${p.kind} padding ${sides} (${off.join('/')} not on the ${SCALE}px scale)` })
  return out
}

/**
 * Vertical slack is half the font size: a tight line-height (leading-none)
 * lets the glyphs' ascent/descent stick out a pixel or two by design, while a
 * label that wrapped to a second line overflows by a whole line.
 */
export function judgeText(t: TextBox): Violation[] {
  const dx = t.scrollW - t.clientW
  const dy = t.scrollH - t.clientH
  if (dx <= TOL && dy <= Math.max(TOL, t.fontSize / 2)) return []
  return [{ rule: 'overflow', id: t.id, detail: `text needs ${t.scrollW}x${t.scrollH}, box is ${t.clientW}x${t.clientH}` }]
}

export function judgeContents(c: ContentsBox): Violation[] {
  const out: Violation[] = []
  if (c.top > TOL || c.bottom > TOL) out.push({ rule: 'lost-gap', id: c.id, detail: `display:contents with margin t${fmt(c.top)} b${fmt(c.bottom)} (dropped: no box)` })
  else if (c.parentGap > TOL && c.touching > 0) out.push({ rule: 'lost-gap', id: c.id, detail: `parent spaces its children ${fmt(c.parentGap)}px, ${c.touching} stacked kid(s) of this display:contents wrapper touch` })
  return out
}

/** stable key for allowlists/baselines: rule + element id */
export const key = (v: Violation) => `${v.rule} ${v.id}`

// ---- measuring

type Skip = { skip?: Rule[] }
interface Measured { rows: ({ id: string; kids: RowKid[] } & Skip)[]; pads: (PadBox & Skip)[]; texts: (TextBox & Skip)[]; contents: (ContentsBox & Skip)[] }

/** `testId`: the attribute that names an element in a violation (Playwright's testIdAttribute) */
export async function measureLayout(page: Page, testId = 'data-testid'): Promise<Measured> {
  return page.evaluate((testId) => {
    const CONTROL = 'button, a[href], select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), [role=button], [role=tab], [role=switch], [role=combobox]'
    const hidden = (el: Element): boolean => {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') return true
      const r = el.getBoundingClientRect()
      return r.width === 0 || r.height === 0
    }
    const off = (el: Element): boolean => el.closest('[data-layout-lint="off"]') !== null
    const ids = new Map<Element, string>()
    const idOf = (el: Element): string => {
      const cached = ids.get(el)
      if (cached) return cached
      // nearest testid gives the reader a handle; the path below it names the element
      const parts: string[] = []
      let cur: Element | null = el
      while (cur && parts.length < 4) {
        const tid = cur.getAttribute(testId)
        if (tid) { parts.unshift(tid); break }
        const label = cur.getAttribute('aria-label')
        const cls = String(cur.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).slice(0, 2).join('.')
        parts.unshift(label ? `${cur.tagName.toLowerCase()}[${label}]` : `${cur.tagName.toLowerCase()}${cls ? '.' + cls : ''}`)
        cur = cur.parentElement
      }
      const id = parts.join('>')
      ids.set(el, id)
      return id
    }
    // opt-outs travel with the element itself (ids are labels, not unique keys)
    const skipOf = (el: Element): Skip => {
      const own = el.getAttribute('data-layout-lint')
      return own && own !== 'off' ? { skip: own.split(/\s+/) as Rule[] } : {}
    }
    const all = [...document.body.querySelectorAll('*')].filter((el) => !hidden(el) && !off(el))

    // rows
    const rows: Measured['rows'] = []
    for (const el of all) {
      const cs = getComputedStyle(el)
      // flex rows, and grids (cells of one grid row are compared per line)
      const flexRow = /flex/.test(cs.display) && cs.flexDirection.startsWith('row')
      if (!flexRow && !/grid/.test(cs.display)) continue
      const kids: RowKid[] = []
      // a display:contents wrapper has no box: its children are the row's items
      const items: Element[] = []
      const collect = (parent: Element) => {
        for (const c of parent.children) {
          if (getComputedStyle(c).display === 'contents') collect(c)
          else items.push(c)
        }
      }
      collect(el)
      for (const k of items) {
        if (hidden(k) || off(k)) continue
        const pos = getComputedStyle(k).position
        if (pos === 'absolute' || pos === 'fixed') continue
        let ctl: Element | null = k.matches(CONTROL) ? k : null
        if (!ctl) {
          const inner = [...k.querySelectorAll(CONTROL)].filter((c) => !hidden(c))
          if (inner.length === 1) {
            const a = inner[0]!.getBoundingClientRect()
            const b = k.getBoundingClientRect()
            if (Math.abs(a.height - b.height) <= 1 && Math.abs(a.width - b.width) <= 1) ctl = inner[0]!
          }
        }
        if (!ctl) continue
        const r = ctl.getBoundingClientRect()
        kids.push({ id: idOf(ctl), top: r.top, height: r.height, ...skipOf(ctl), ...(ctl === k ? {} : skipOf(k)) })
      }
      if (kids.length >= 2) rows.push({ id: idOf(el), kids, ...skipOf(el) })
    }

    // pads
    const pads: PadBox[] = []
    const px = (v: string) => parseFloat(v) || 0
    const drawsBox = (cs: CSSStyleDeclaration) =>
      px(cs.borderTopWidth) + px(cs.borderLeftWidth) > 0 || (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent')
    for (const el of all) {
      const cs = getComputedStyle(el)
      const isButton = el.matches('button, [role=button], a[href]') && drawsBox(cs)
      // a segmented-control track (tablist/radiogroup) hugs its tabs; it is not a card
      const isCard = !isButton && !el.matches(CONTROL + ', textarea, [role=tablist], [role=radiogroup], [role=toolbar]')
        && /block|flex|grid/.test(cs.display)
        && px(cs.borderTopWidth) > 0 && px(cs.borderLeftWidth) > 0 && px(cs.borderRightWidth) > 0 && px(cs.borderBottomWidth) > 0
        && px(cs.borderTopLeftRadius) >= 8
      if (!isButton && !isCard) continue
      const p = { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) }
      if (!p.top && !p.right && !p.bottom && !p.left) continue // a padding-free shell (divider list, image tile) has nothing to drift
      pads.push({ id: idOf(el), kind: isButton ? 'button' : 'card', ...p, ...skipOf(el) })
    }

    // texts
    const texts: TextBox[] = []
    for (const el of all) {
      const cs = getComputedStyle(el)
      if (cs.display.startsWith('inline') && !/flex|grid|block/.test(cs.display)) continue
      if (el.matches('input, select, textarea, svg, svg *, pre, code')) continue
      // screen-reader-only text is clipped to 1px on purpose
      const box = el.getBoundingClientRect()
      if (box.width <= 2 && box.height <= 2) continue
      const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
      if (!hasText) continue
      // a box that lays out blocks of its own is judged through them, not as
      // text. Icons (preflight makes svg/img display:block) and positioned
      // children (tooltips, badges) sit beside the text, not around it.
      const blocky = (c: Element) => {
        if (hidden(c) || c.matches('svg, img')) return false
        const ccs = getComputedStyle(c)
        if (ccs.position === 'absolute' || ccs.position === 'fixed') return false
        return !ccs.display.startsWith('inline')
      }
      if ([...el.children].some(blocky)) continue
      if (cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none' && cs.webkitLineClamp !== '') continue
      // an axis that scrolls holds any length; the other axis is still judged
      const xs = /auto|scroll/.test(cs.overflowX)
      const ys = /auto|scroll/.test(cs.overflowY)
      if (xs && ys) continue
      texts.push({
        id: idOf(el),
        scrollW: xs ? el.clientWidth : el.scrollWidth, clientW: el.clientWidth,
        scrollH: ys ? el.clientHeight : el.scrollHeight, clientH: el.clientHeight,
        fontSize: px(cs.fontSize), ...skipOf(el),
      })
    }
    // contents: no box, so `all` (zero-size filtered) never holds them; a
    // wrapper inside a hidden subtree has no visible effect and is left out
    const contents: Measured['contents'] = []
    for (const el of document.body.querySelectorAll('*')) {
      const cs = getComputedStyle(el)
      if (cs.display !== 'contents' || off(el)) continue
      const parent = el.parentElement
      if (!parent || hidden(parent)) continue
      // the spacing the parent gives its own boxed children (space-y-* lands on them)
      let parentGap = 0
      for (const sib of parent.children) {
        if (sib === el || hidden(sib)) continue
        const scs = getComputedStyle(sib)
        parentGap = Math.max(parentGap, px(scs.marginTop), px(scs.marginBottom))
      }
      // the wrapper's kids stack in the parent's flow: count each that touches the one above
      const kids = [...el.children].filter((k) => !hidden(k) && !/absolute|fixed/.test(getComputedStyle(k).position))
        .map((k) => k.getBoundingClientRect()).sort((p1, p2) => p1.top - p2.top)
      let touching = 0
      for (let i = 1; i < kids.length; i++) {
        const gap = kids[i]!.top - kids[i - 1]!.bottom
        if (gap >= -1 && gap <= 1) touching++
      }
      contents.push({ id: idOf(el), top: px(cs.marginTop), bottom: px(cs.marginBottom), parentGap, touching, ...skipOf(el) })
    }
    return { rows, pads, texts, contents }
  }, testId)
}

function judge(m: Measured): Violation[] {
  const keep = (s: Skip) => (v: Violation) => !s.skip?.includes(v.rule)
  return [
    ...m.rows.flatMap((r) => judgeRow(r.id, r.kids).filter(keep(r))),
    ...m.pads.flatMap((p) => judgePad(p).filter(keep(p))),
    ...m.texts.flatMap((t) => judgeText(t).filter(keep(t))),
    ...m.contents.flatMap((c) => judgeContents(c).filter(keep(c))),
  ]
}

/** every layout violation on the page as it is now */
export async function layoutLint(page: Page, testId?: string): Promise<Violation[]> {
  return judge(await measureLayout(page, testId))
}

export interface LintResult { violations: Violation[]; coverage: { rows: number; pads: number; texts: number } }

/**
 * Lint once the page holds still: data-driven parts (actions, filter chips,
 * cards) land after the first paint, so the GEOMETRY (not the verdict — two
 * empty verdicts agree before the data lands) is read until two reads 400ms
 * apart are identical, or `timeout` ms pass and the last read stands. The
 * coverage says how much was measured: a route that measured nothing proves nothing.
 */
export async function settledLayoutLint(page: Page, timeout = 6_000, testId?: string): Promise<LintResult> {
  const until = Date.now() + timeout
  let last = await measureLayout(page, testId)
  while (Date.now() < until) {
    await page.waitForTimeout(400)
    const next = await measureLayout(page, testId)
    const same = JSON.stringify(next) === JSON.stringify(last)
    last = next
    if (same) break
  }
  return { violations: judge(last), coverage: { rows: last.rows.length, pads: last.pads.length, texts: last.texts.length } }
}
