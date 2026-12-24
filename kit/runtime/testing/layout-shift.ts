// DO NOT EDIT — locked file from the nuxt-base kit (runtime/testing/layout-shift.ts). Its hash is recorded in .scaffold.json;
// `scaffold check` reports local edits and `scaffold update` overwrites them. Change it in the kit instead.
//
// Playwright helper for "the UI must not move": a banner, notice, toast, badge or status row that appears, disappears
// or changes must leave everything around it where it was. It measures the page's anchors, runs the trigger, and throws
// when an anchor moved or changed size (0 px, sub-pixel rounding aside).
//
//   await expectNoLayoutShift(page, () => page.getByTestId('save').click(), { anchors: { header: 'header', form: '#form' } })
//
// `trigger` must wait until the element is on the page (or gone): what comes later is not measured. Scrolling alone is no
// shift: an anchor passes when it kept its place on the screen or in the scrolled content.
//
// Always measured: the first rendered row of the main content (the deepest first-child chain under `main`).
import type { Page } from '@playwright/test'

export interface LayoutShiftOptions {
  /** name -> CSS selector, first match; a list = the first selector that matches anything */
  anchors?: Record<string, string | string[]>
  /** names in `anchors` that may be off screen; any other one missing fails the check (a typo would prove nothing) */
  optional?: readonly string[]
  /** the main column's selector(s); default `main` */
  main?: string | string[]
  /** fewer anchors on screen than this = the check proves nothing, so it fails; default 2 */
  minAnchors?: number
}
/** x, y on the screen; sx, sy in the scrolled content */
interface Box { x: number; y: number; w: number; h: number; sx: number; sy: number }

const PROBE = 'data-shift-probe'

/** Tag the anchors once, so before and after measure the SAME elements. */
function tagAnchors(page: Page, main: string[], anchors: [string, string[]][]): Promise<string[]> {
  return page.evaluate(({ PROBE, main, anchors }) => {
    document.querySelectorAll(`[${PROBE}]`).forEach((el) => el.removeAttribute(PROBE))
    const shown = (el: Element | null): el is Element => {
      const r = el?.getBoundingClientRect()
      return !!r && r.width > 0 && r.height > 0
    }
    const find = (css: string[]) => css.map((s) => document.querySelector(s)).find((el) => el !== null) ?? null
    // one element can be two anchors (a header given by the caller that is also the first row)
    const tag = (name: string, el: Element | null) => {
      if (shown(el)) el.setAttribute(PROBE, [el.getAttribute(PROBE), name].filter(Boolean).join('|'))
    }
    const root = find(main)
    if (shown(root)) {
      tag('main', root)
      let el: Element = root
      for (;;) {
        const next: Element | undefined = [...el.children].find((c) => shown(c) && getComputedStyle(c).position !== 'fixed')
        if (!next) break
        el = next
      }
      if (el !== root) tag('main-row', el)
    }
    for (const [name, css] of anchors) tag(name, find(css))
    return [...document.querySelectorAll(`[${PROBE}]`)].map((el) => el.getAttribute(PROBE)!)
  }, { PROBE, main, anchors })
}

/** two frames: the trigger's render lands before the read */
function measure(page: Page): Promise<Record<string, Box>> {
  return page.evaluate((PROBE) => new Promise<Record<string, Box>>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const out: Record<string, Box> = {}
      document.querySelectorAll(`[${PROBE}]`).forEach((el) => {
        const r = el.getBoundingClientRect()
        let sx = r.x
        let sy = r.y
        for (let p: Element | null = el; p && getComputedStyle(p).position !== 'fixed'; p = p.parentElement) {
          if (!p.parentElement) { sx += scrollX; sy += scrollY } // <html>: the page's own scroll
          else if (p !== el && p !== document.scrollingElement) { sx += p.scrollLeft; sy += p.scrollTop }
        }
        out[el.getAttribute(PROBE)!] = { x: r.x, y: r.y, w: r.width, h: r.height, sx, sy }
      })
      resolve(out)
    }))
  }), PROBE)
}

/** Run `trigger` (show / hide / change an element) and throw, listing every anchor that moved, resized or vanished. */
export async function expectNoLayoutShift(page: Page, trigger: () => Promise<unknown>, opts: LayoutShiftOptions = {}): Promise<void> {
  const list = (v: string | string[]) => (Array.isArray(v) ? v : [v])
  const min = opts.minAnchors ?? 2
  const names = await tagAnchors(page, list(opts.main ?? 'main'), Object.entries(opts.anchors ?? {}).map(([n, v]) => [n, list(v)]))
  if (names.length < min) throw new Error(`layout shift: ${names.length} anchor(s) on screen (${names.join(', ')}), ${min} needed`)
  const tagged = new Set(names.flatMap((n) => n.split('|')))
  const missing = Object.keys(opts.anchors ?? {}).filter((n) => !tagged.has(n) && !opts.optional?.includes(n))
  if (missing.length) throw new Error(`layout shift: anchor(s) not on screen: ${missing.join(', ')} (allow it with \`optional\`)`)
  const before = await measure(page)
  await trigger()
  const after = await measure(page)
  const moved: string[] = []
  for (const name of names) {
    const a = before[name]
    const b = after[name]
    if (!a || !b) { moved.push(`${name} is no longer on the page`); continue }
    const same = (k: keyof Box) => Math.abs(b[k] - a[k]) < 0.5
    for (const k of ['x', 'y', 'w', 'h'] as const) {
      if (same(k) || (k === 'x' && same('sx')) || (k === 'y' && same('sy'))) continue
      moved.push(`${name}.${k} moved (${a[k]} -> ${b[k]})`)
    }
  }
  if (moved.length) throw new Error(`layout shift:\n${moved.join('\n')}`)
}
