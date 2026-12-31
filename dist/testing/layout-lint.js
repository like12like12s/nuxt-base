export const TOL = 1;
export const SCALE = 4;
export const RULES = ['row-height', 'row-centre', 'pad-asym', 'pad-scale', 'overflow', 'lost-gap'];
const fmt = (n) => String(Math.round(n * 10) / 10);
/**
 * Split a row's kids into visual lines (a wrapping flex row puts kids on
 * several lines; only kids that share a line are compared). Kids overlap
 * vertically = same line.
 */
export function lines(kids) {
    const out = [];
    for (const k of [...kids].sort((a, b) => a.top - b.top)) {
        const line = out.find((l) => l.some((o) => k.top < o.top + o.height && o.top < k.top + k.height));
        if (line)
            line.push(k);
        else
            out.push([k]);
    }
    return out;
}
export function judgeRow(row, kids) {
    const out = [];
    for (const line of lines(kids)) {
        // a kid opted out of a rule (data-layout-lint on the kid) is left out of that comparison only
        const check = (rule, what, val) => {
            const ks = line.filter((k) => !k.skip?.includes(rule));
            if (ks.length < 2)
                return;
            const vs = ks.map(val);
            if (Math.max(...vs) - Math.min(...vs) <= TOL)
                return;
            out.push({ rule, id: row, detail: `${what} ${ks.map((k, i) => `${k.id}=${fmt(vs[i])}`).join(' ')}` });
        };
        check('row-height', 'heights', (k) => k.height);
        check('row-centre', 'centres', (k) => k.top + k.height / 2);
    }
    return out;
}
/** off the spacing scale: not a multiple of SCALE within half a pixel (sub-pixel zoom rounding) */
export function offScale(px, scale = SCALE) {
    const r = px % scale;
    return Math.min(r, scale - r) > 0.5;
}
export function judgePad(p) {
    const out = [];
    const sides = `t${fmt(p.top)} r${fmt(p.right)} b${fmt(p.bottom)} l${fmt(p.left)}`;
    if (Math.abs(p.left - p.right) > TOL || Math.abs(p.top - p.bottom) > TOL) {
        out.push({ rule: 'pad-asym', id: p.id, detail: `${p.kind} padding ${sides}` });
    }
    const off = ['top', 'right', 'bottom', 'left'].filter((s) => offScale(p[s]));
    if (off.length)
        out.push({ rule: 'pad-scale', id: p.id, detail: `${p.kind} padding ${sides} (${off.join('/')} not on the ${SCALE}px scale)` });
    return out;
}
/**
 * Vertical slack is half the font size: a tight line-height (leading-none)
 * lets the glyphs' ascent/descent stick out a pixel or two by design, while a
 * label that wrapped to a second line overflows by a whole line.
 */
export function judgeText(t) {
    const dx = t.scrollW - t.clientW;
    const dy = t.scrollH - t.clientH;
    if (dx <= TOL && dy <= Math.max(TOL, t.fontSize / 2))
        return [];
    return [{ rule: 'overflow', id: t.id, detail: `text needs ${t.scrollW}x${t.scrollH}, box is ${t.clientW}x${t.clientH}` }];
}
export function judgeContents(c) {
    const out = [];
    if (c.top > TOL || c.bottom > TOL)
        out.push({ rule: 'lost-gap', id: c.id, detail: `display:contents with margin t${fmt(c.top)} b${fmt(c.bottom)} (dropped: no box)` });
    else if (c.parentGap > TOL && c.touching > 0)
        out.push({ rule: 'lost-gap', id: c.id, detail: `parent spaces its children ${fmt(c.parentGap)}px, ${c.touching} stacked kid(s) of this display:contents wrapper touch` });
    return out;
}
/** stable key for allowlists/baselines: rule + element id */
export const key = (v) => `${v.rule} ${v.id}`;
/** `testId`: the attribute that names an element in a violation (Playwright's testIdAttribute) */
export async function measureLayout(page, testId = 'data-testid') {
    return page.evaluate((testId) => {
        const CONTROL = 'button, a[href], select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), [role=button], [role=tab], [role=switch], [role=combobox]';
        const hidden = (el) => {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden')
                return true;
            const r = el.getBoundingClientRect();
            return r.width === 0 || r.height === 0;
        };
        const off = (el) => el.closest('[data-layout-lint="off"]') !== null;
        const ids = new Map();
        const idOf = (el) => {
            const cached = ids.get(el);
            if (cached)
                return cached;
            // nearest testid gives the reader a handle; the path below it names the element
            const parts = [];
            let cur = el;
            while (cur && parts.length < 4) {
                const tid = cur.getAttribute(testId);
                if (tid) {
                    parts.unshift(tid);
                    break;
                }
                const label = cur.getAttribute('aria-label');
                const cls = String(cur.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).slice(0, 2).join('.');
                parts.unshift(label ? `${cur.tagName.toLowerCase()}[${label}]` : `${cur.tagName.toLowerCase()}${cls ? '.' + cls : ''}`);
                cur = cur.parentElement;
            }
            const id = parts.join('>');
            ids.set(el, id);
            return id;
        };
        // opt-outs travel with the element itself (ids are labels, not unique keys)
        const skipOf = (el) => {
            const own = el.getAttribute('data-layout-lint');
            return own && own !== 'off' ? { skip: own.split(/\s+/) } : {};
        };
        const all = [...document.body.querySelectorAll('*')].filter((el) => !hidden(el) && !off(el));
        // rows
        const rows = [];
        for (const el of all) {
            const cs = getComputedStyle(el);
            // flex rows, and grids (cells of one grid row are compared per line)
            const flexRow = /flex/.test(cs.display) && cs.flexDirection.startsWith('row');
            if (!flexRow && !/grid/.test(cs.display))
                continue;
            const kids = [];
            // a display:contents wrapper has no box: its children are the row's items
            const items = [];
            const collect = (parent) => {
                for (const c of parent.children) {
                    if (getComputedStyle(c).display === 'contents')
                        collect(c);
                    else
                        items.push(c);
                }
            };
            collect(el);
            for (const k of items) {
                if (hidden(k) || off(k))
                    continue;
                const pos = getComputedStyle(k).position;
                if (pos === 'absolute' || pos === 'fixed')
                    continue;
                let ctl = k.matches(CONTROL) ? k : null;
                if (!ctl) {
                    const inner = [...k.querySelectorAll(CONTROL)].filter((c) => !hidden(c));
                    if (inner.length === 1) {
                        const a = inner[0].getBoundingClientRect();
                        const b = k.getBoundingClientRect();
                        if (Math.abs(a.height - b.height) <= 1 && Math.abs(a.width - b.width) <= 1)
                            ctl = inner[0];
                    }
                }
                if (!ctl)
                    continue;
                const r = ctl.getBoundingClientRect();
                kids.push({ id: idOf(ctl), top: r.top, height: r.height, ...skipOf(ctl), ...(ctl === k ? {} : skipOf(k)) });
            }
            if (kids.length >= 2)
                rows.push({ id: idOf(el), kids, ...skipOf(el) });
        }
        // pads
        const pads = [];
        const px = (v) => parseFloat(v) || 0;
        const drawsBox = (cs) => px(cs.borderTopWidth) + px(cs.borderLeftWidth) > 0 || (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent');
        for (const el of all) {
            const cs = getComputedStyle(el);
            const isButton = el.matches('button, [role=button], a[href]') && drawsBox(cs);
            // a segmented-control track (tablist/radiogroup) hugs its tabs; it is not a card
            const isCard = !isButton && !el.matches(CONTROL + ', textarea, [role=tablist], [role=radiogroup], [role=toolbar]')
                && /block|flex|grid/.test(cs.display)
                && px(cs.borderTopWidth) > 0 && px(cs.borderLeftWidth) > 0 && px(cs.borderRightWidth) > 0 && px(cs.borderBottomWidth) > 0
                && px(cs.borderTopLeftRadius) >= 8;
            if (!isButton && !isCard)
                continue;
            const p = { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) };
            if (!p.top && !p.right && !p.bottom && !p.left)
                continue; // a padding-free shell (divider list, image tile) has nothing to drift
            pads.push({ id: idOf(el), kind: isButton ? 'button' : 'card', ...p, ...skipOf(el) });
        }
        // texts
        const texts = [];
        for (const el of all) {
            const cs = getComputedStyle(el);
            if (cs.display.startsWith('inline') && !/flex|grid|block/.test(cs.display))
                continue;
            if (el.matches('input, select, textarea, svg, svg *, pre, code'))
                continue;
            // screen-reader-only text is clipped to 1px on purpose
            const box = el.getBoundingClientRect();
            if (box.width <= 2 && box.height <= 2)
                continue;
            const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
            if (!hasText)
                continue;
            // a box that lays out blocks of its own is judged through them, not as
            // text. Icons (preflight makes svg/img display:block) and positioned
            // children (tooltips, badges) sit beside the text, not around it.
            const blocky = (c) => {
                if (hidden(c) || c.matches('svg, img'))
                    return false;
                const ccs = getComputedStyle(c);
                if (ccs.position === 'absolute' || ccs.position === 'fixed')
                    return false;
                return !ccs.display.startsWith('inline');
            };
            if ([...el.children].some(blocky))
                continue;
            if (cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none' && cs.webkitLineClamp !== '')
                continue;
            // an axis that scrolls holds any length; the other axis is still judged
            const xs = /auto|scroll/.test(cs.overflowX);
            const ys = /auto|scroll/.test(cs.overflowY);
            if (xs && ys)
                continue;
            texts.push({
                id: idOf(el),
                scrollW: xs ? el.clientWidth : el.scrollWidth, clientW: el.clientWidth,
                scrollH: ys ? el.clientHeight : el.scrollHeight, clientH: el.clientHeight,
                fontSize: px(cs.fontSize), ...skipOf(el),
            });
        }
        // contents: no box, so `all` (zero-size filtered) never holds them; a
        // wrapper inside a hidden subtree has no visible effect and is left out
        const contents = [];
        for (const el of document.body.querySelectorAll('*')) {
            const cs = getComputedStyle(el);
            if (cs.display !== 'contents' || off(el))
                continue;
            const parent = el.parentElement;
            if (!parent || hidden(parent))
                continue;
            // the spacing the parent gives its own boxed children (space-y-* lands on them)
            let parentGap = 0;
            for (const sib of parent.children) {
                if (sib === el || hidden(sib))
                    continue;
                const scs = getComputedStyle(sib);
                parentGap = Math.max(parentGap, px(scs.marginTop), px(scs.marginBottom));
            }
            // the wrapper's kids stack in the parent's flow: count each that touches the one above
            const kids = [...el.children].filter((k) => !hidden(k) && !/absolute|fixed/.test(getComputedStyle(k).position))
                .map((k) => k.getBoundingClientRect()).sort((p1, p2) => p1.top - p2.top);
            let touching = 0;
            for (let i = 1; i < kids.length; i++) {
                const gap = kids[i].top - kids[i - 1].bottom;
                if (gap >= -1 && gap <= 1)
                    touching++;
            }
            contents.push({ id: idOf(el), top: px(cs.marginTop), bottom: px(cs.marginBottom), parentGap, touching, ...skipOf(el) });
        }
        return { rows, pads, texts, contents };
    }, testId);
}
function judge(m) {
    const keep = (s) => (v) => !s.skip?.includes(v.rule);
    return [
        ...m.rows.flatMap((r) => judgeRow(r.id, r.kids).filter(keep(r))),
        ...m.pads.flatMap((p) => judgePad(p).filter(keep(p))),
        ...m.texts.flatMap((t) => judgeText(t).filter(keep(t))),
        ...m.contents.flatMap((c) => judgeContents(c).filter(keep(c))),
    ];
}
/** every layout violation on the page as it is now */
export async function layoutLint(page, testId) {
    return judge(await measureLayout(page, testId));
}
/**
 * Lint once the page holds still: data-driven parts (actions, filter chips,
 * cards) land after the first paint, so the GEOMETRY (not the verdict — two
 * empty verdicts agree before the data lands) is read until two reads 400ms
 * apart are identical, or `timeout` ms pass and the last read stands. The
 * coverage says how much was measured: a route that measured nothing proves nothing.
 */
export async function settledLayoutLint(page, timeout = 6000, testId) {
    const until = Date.now() + timeout;
    let last = await measureLayout(page, testId);
    while (Date.now() < until) {
        await page.waitForTimeout(400);
        const next = await measureLayout(page, testId);
        const same = JSON.stringify(next) === JSON.stringify(last);
        last = next;
        if (same)
            break;
    }
    return { violations: judge(last), coverage: { rows: last.rows.length, pads: last.pads.length, texts: last.texts.length } };
}
