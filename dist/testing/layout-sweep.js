export const TOUCH_MIN = 44;
export async function measureSweep(page, opts) {
    return page.evaluate(({ coarse, touchMin, scope, containers, testId }) => {
        const CONTROL = 'button, a[href], select, input:not([type=hidden]), textarea, summary, [role=button], [role=tab], [role=link], [role=switch], [role=checkbox], [role=radio], [role=menuitem], [role=option], [role=combobox]';
        const TEXTY = `${CONTROL}, nav a, h1, h2, h3, h4, h5, h6, [role=heading], [data-chip], .rounded-full`;
        const hits = [];
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const skipped = (el, rule) => {
            const o = el.closest('[data-layout-sweep]');
            if (!o)
                return false;
            const v = o.getAttribute('data-layout-sweep') ?? '';
            return v === 'off' || v.split(/\s+/).includes(rule) || (o.parentElement ? skipped(o.parentElement, rule) : false);
        };
        const shown = (el) => {
            if (el.closest('[aria-hidden="true"], [inert]'))
                return false;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)
                return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
        };
        const clips = (cs) => cs.overflowX !== 'visible' || cs.overflowY !== 'visible';
        /** the part of el on screen: its box cut by the window and every clipping ancestor */
        const visibleRect = (el) => {
            const b = el.getBoundingClientRect();
            const out = { l: Math.max(b.left, 0), t: Math.max(b.top, 0), r: Math.min(b.right, vw), b: Math.min(b.bottom, vh) };
            for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
                const cs = getComputedStyle(a);
                if (!clips(cs))
                    continue;
                const ab = a.getBoundingClientRect();
                out.l = Math.max(out.l, ab.left);
                out.t = Math.max(out.t, ab.top);
                out.r = Math.min(out.r, ab.right);
                out.b = Math.min(out.b, ab.bottom);
            }
            return out.r - out.l > 1 && out.b - out.t > 1 ? out : null;
        };
        const ids = new Map();
        const sel = (el) => {
            const c = ids.get(el);
            if (c)
                return c;
            const parts = [];
            let cur = el;
            while (cur && parts.length < 4) {
                const tid = cur.getAttribute(testId);
                if (tid) {
                    parts.unshift(`[${testId}=${tid}]`);
                    break;
                }
                const label = cur.getAttribute('aria-label');
                const cls = [...cur.classList].filter((x) => !x.includes(':')).slice(0, 2).join('.');
                parts.unshift(label ? `${cur.tagName.toLowerCase()}[aria-label="${label.slice(0, 30)}"]` : `${cur.tagName.toLowerCase()}${cls ? '.' + cls : ''}`);
                cur = cur.parentElement;
            }
            const s = parts.join(' > ');
            ids.set(el, s);
            return s;
        };
        const textOf = (el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        const r1 = (n) => Math.round(n * 10) / 10;
        const all = [...document.body.querySelectorAll('*')];
        // ---- h-overflow
        let scrollers = 0;
        const doc = document.scrollingElement ?? document.documentElement;
        scrollers++;
        if (doc.scrollWidth > vw + 1)
            hits.push({ rule: 'h-overflow', sel: 'document', detail: `scrollWidth ${doc.scrollWidth} > window ${vw}` });
        const boxes = new Set(document.querySelectorAll(containers));
        for (const el of all) {
            const cs = getComputedStyle(el);
            if (!/auto|scroll/.test(cs.overflowY) || el.clientHeight < 200)
                continue;
            // an intended sideways scroller (chip strip, code block, wide table) says so in its
            // classes; `overflow-auto` (both axes) is a page scroller and is still checked
            if (/(^|\s)overflow-x-(auto|scroll)(\s|$)/.test(String(el.getAttribute('class') ?? '')) || el.matches('pre, code, table'))
                continue;
            boxes.add(el);
        }
        for (const el of boxes) {
            if (!shown(el) || skipped(el, 'h-overflow'))
                continue;
            scrollers++;
            if (el.scrollWidth > el.clientWidth + 1) {
                // name the widest child that sticks out, so the hit points at the cause
                const box = el.getBoundingClientRect();
                let worst = null;
                let worstR = box.right;
                for (const k of el.querySelectorAll('*')) {
                    if (!shown(k))
                        continue;
                    const kr = k.getBoundingClientRect();
                    if (kr.right > worstR + 1) {
                        worst = k;
                        worstR = kr.right;
                    }
                }
                hits.push({ rule: 'h-overflow', sel: sel(el), detail: `scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}${worst ? ` (widest: ${sel(worst)} right ${r1(worstR)} > ${r1(box.right)})` : ''}` });
            }
        }
        // ---- clip
        let texts = 0;
        const seenText = new Set();
        for (const host of document.body.querySelectorAll(TEXTY)) {
            if (!shown(host) || skipped(host, 'clip') || !visibleRect(host))
                continue;
            const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
                if (seenText.has(n) || !n.textContent?.trim())
                    continue;
                seenText.add(n);
                const parent = n.parentElement;
                if (!shown(parent) || skipped(parent, 'clip'))
                    continue;
                const pcs = getComputedStyle(parent);
                // screen-reader-only text is a 1px clipped box on purpose
                if (parent.getBoundingClientRect().width <= 2 || pcs.position === 'absolute' && pcs.clip !== 'auto')
                    continue;
                const range = document.createRange();
                range.selectNodeContents(n);
                const rects = [...range.getClientRects()].filter((q) => q.width > 0);
                if (!rects.length)
                    continue;
                texts++;
                const tr = { l: Math.min(...rects.map((q) => q.left)), t: Math.min(...rects.map((q) => q.top)), r: Math.max(...rects.map((q) => q.right)), b: Math.max(...rects.map((q) => q.bottom)) };
                // the nearest box that hides overflow (a scroller holds any length: the user scrolls it)
                // Per axis: a scroller on that axis ends the walk for it — what lies past its
                // edge is reached by scrolling (a list below the fold is not cut text).
                let cut = null;
                let openX = true;
                let openY = true;
                for (let a = parent; a && a !== document.body && (openX || openY); a = a.parentElement) {
                    const cs = getComputedStyle(a);
                    const hideX = openX && /hidden|clip/.test(cs.overflowX);
                    const hideY = openY && /hidden|clip/.test(cs.overflowY);
                    if (/auto|scroll/.test(cs.overflowX))
                        openX = false;
                    if (/auto|scroll/.test(cs.overflowY))
                        openY = false;
                    if (!hideX && !hideY)
                        continue;
                    const ab = a.getBoundingClientRect();
                    // 2px slack on the block axis: tall Thai glyph boxes overhang a tight line box
                    if (hideX && (tr.r > ab.right + 1 || tr.l < ab.left - 1)) {
                        cut = { by: a, how: `text ${r1(tr.r - tr.l)}px wide, box ${r1(ab.width)}px` };
                        break;
                    }
                    if (hideY && (tr.b > ab.bottom + 2 || tr.t < ab.top - 2)) {
                        cut = { by: a, how: `text ${r1(tr.b - tr.t)}px tall, box ${r1(ab.height)}px` };
                        break;
                    }
                }
                if (!cut)
                    continue;
                const full = n.textContent.replace(/\s+/g, ' ').trim();
                const ok = parent.closest('[data-truncate-ok]');
                if (ok) {
                    // the full text must be reachable: a title / tooltip / label on the opt-out or above it
                    let has = false;
                    for (let a = ok; a && a !== document.body && !has; a = a.parentElement) {
                        for (const attr of ['title', 'data-tooltip', 'aria-label']) {
                            const v = (a.getAttribute(attr) ?? '').replace(/\s+/g, ' ');
                            if (v && v.includes(full))
                                has = true;
                        }
                    }
                    if (has)
                        continue;
                    hits.push({ rule: 'clip', sel: sel(parent), detail: `"${full.slice(0, 40)}" cut (${cut.how}); data-truncate-ok but no title/tooltip holds the full text` });
                    continue;
                }
                hits.push({ rule: 'clip', sel: sel(parent), detail: `"${full.slice(0, 40)}" cut by ${sel(cut.by)} (${cut.how})` });
            }
        }
        // ---- overlap + touch + lone-icon (controls)
        const controls = [...document.body.querySelectorAll(CONTROL)].filter((el) => (!scope || el.closest(scope)) && shown(el) && getComputedStyle(el).pointerEvents !== 'none');
        const placed = controls.map((el) => ({ el, vr: visibleRect(el) })).filter((x) => x.vr !== null);
        for (let i = 0; i < placed.length; i++) {
            const a = placed[i];
            if (skipped(a.el, 'overlap'))
                continue;
            for (let j = i + 1; j < placed.length; j++) {
                const b = placed[j];
                if (a.el.contains(b.el) || b.el.contains(a.el) || skipped(b.el, 'overlap'))
                    continue;
                const w = Math.min(a.vr.r, b.vr.r) - Math.max(a.vr.l, b.vr.l);
                const h = Math.min(a.vr.b, b.vr.b) - Math.max(a.vr.t, b.vr.t);
                if (w > 1 && h > 1)
                    hits.push({ rule: 'overlap', sel: sel(a.el), detail: `covers ${sel(b.el)} by ${r1(w)}x${r1(h)}` });
            }
        }
        const iconOnly = (el) => !textOf(el) && el.querySelector('svg, img') !== null;
        const inFlowKids = (p) => {
            const out = [];
            for (const c of p.children) {
                if (getComputedStyle(c).display === 'contents') {
                    out.push(...inFlowKids(c));
                    continue;
                }
                if (!shown(c) || /absolute|fixed/.test(getComputedStyle(c).position))
                    continue;
                out.push(c);
            }
            return out;
        };
        for (const { el } of placed) {
            if (!iconOnly(el) || skipped(el, 'lone-icon') || /absolute|fixed/.test(getComputedStyle(el).position))
                continue;
            const cr = el.getBoundingClientRect();
            for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
                const kids = inFlowKids(p);
                if (kids.length !== 1 || textOf(p))
                    break;
                const pr = p.getBoundingClientRect();
                // a strip: much wider than the button, no taller than a row
                const strip = pr.width >= cr.width + 64 && pr.height <= cr.height + 24;
                const siblings = p.parentElement ? inFlowKids(p.parentElement).length : 0;
                if (strip && siblings >= 2) {
                    hits.push({ rule: 'lone-icon', sel: sel(p), detail: `${r1(pr.width)}x${r1(pr.height)} row holds only ${sel(el)} (${r1(cr.width)}x${r1(cr.height)})` });
                    break;
                }
            }
        }
        if (coarse) {
            const px = (v) => (v === 'auto' ? null : parseFloat(v));
            for (const { el } of placed) {
                if (skipped(el, 'touch'))
                    continue;
                // a link that carries its own text inside a line of prose is tapped as text
                if (el.tagName === 'A' && getComputedStyle(el).display === 'inline')
                    continue;
                if (el.matches('input[type=checkbox], input[type=radio]') && el.closest('label'))
                    continue;
                const b = el.getBoundingClientRect();
                const hit = { l: b.left, t: b.top, r: b.right, b: b.bottom };
                for (const pseudo of ['::before', '::after']) {
                    const ps = getComputedStyle(el, pseudo);
                    if (ps.content === 'none' || ps.position !== 'absolute')
                        continue;
                    const t = px(ps.top);
                    const l = px(ps.left);
                    const r = px(ps.right);
                    const bt = px(ps.bottom);
                    if (t !== null)
                        hit.t = Math.min(hit.t, b.top + t);
                    if (l !== null)
                        hit.l = Math.min(hit.l, b.left + l);
                    if (r !== null)
                        hit.r = Math.max(hit.r, b.right - r);
                    if (bt !== null)
                        hit.b = Math.max(hit.b, b.bottom - bt);
                }
                const w = hit.r - hit.l;
                const h = hit.b - hit.t;
                if (w < touchMin - 0.5 || h < touchMin - 0.5)
                    hits.push({ rule: 'touch', sel: sel(el), detail: `hit area ${r1(w)}x${r1(h)} < ${touchMin}` });
            }
        }
        // one hit per rule + element + detail (a nested text node repeats its host)
        const uniq = new Map();
        for (const h of hits)
            uniq.set(`${h.rule}|${h.sel}|${h.detail}`, h);
        return { hits: [...uniq.values()], coverage: { scrollers, texts, controls: placed.length } };
    }, { coarse: opts.coarse, touchMin: TOUCH_MIN, scope: opts.scope ?? null, containers: opts.containers ?? 'main', testId: opts.testId ?? 'data-testid' });
}
/**
 * What a tap on `target` really gets: the unbroken run of pixels through its middle, across
 * and down, that resolve to it or a child. The touch rule reads CSS boxes; this also sees an area
 * hidden under a neighbour or clipped by a parent. `through`: a selector of overlays that hand a tap to what lies
 * under them (a drawer's edge strip), looked through.
 */
export async function tapArea(target, through) {
    return target.evaluate((el, through) => {
        el.scrollIntoView({ block: 'center' });
        const b = el.getBoundingClientRect();
        const cx = b.left + b.width / 2;
        const cy = b.top + b.height / 2;
        // macOS WebKit paints an overlay scrollbar for a moment after the scroll above, and its
        // 15px lane answers the hit test instead of the row under it. A phone or iPad has no
        // tappable scrollbar, so it is off while this measures. Overlay ones only: hiding a
        // scrollbar that takes room would move the page.
        const bars = [];
        for (let p = el.parentElement; p; p = p.parentElement) {
            const cs = getComputedStyle(p);
            const taken = p.offsetWidth - p.clientWidth - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
            if (!/auto|scroll/.test(cs.overflowY) || taken >= 1)
                continue;
            bars.push([p, p.style.scrollbarWidth]);
            p.style.scrollbarWidth = 'none';
        }
        const hit = (x, y) => el.contains(document.elementsFromPoint(x, y).find((e) => !through || !e.matches(through)) ?? null);
        const run = (dx, dy) => {
            let n = 0;
            while (n < 2000 && hit(cx + dx * (n + 0.25), cy + dy * (n + 0.25)))
                n += 0.5;
            return n;
        };
        const area = { w: run(-1, 0) + run(1, 0), h: run(0, -1) + run(0, 1) };
        for (const [p, was] of bars)
            p.style.scrollbarWidth = was;
        return area;
    }, through);
}
/** measure once the page holds still: two reads 400ms apart agree, or `timeout` passes */
export async function settledSweep(page, opts, timeout = 6000) {
    const until = Date.now() + timeout;
    let last = await measureSweep(page, opts);
    while (Date.now() < until) {
        await page.waitForTimeout(400);
        const next = await measureSweep(page, opts);
        const same = JSON.stringify(next) === JSON.stringify(last);
        last = next;
        if (same)
            break;
    }
    return last;
}
/**
 * Hover a sample of the [data-tooltip] triggers in `scopes` (CSS selectors: the first and last `perScope` of each, the
 * edge ones are the ones a bubble can hang past) and check that each role=tooltip bubble stays inside the window and,
 * with `pane` (selector of a split pane), inside the pane its trigger sits in.
 */
export async function tooltipChecks(page, scopes, perScope = 3, pane) {
    const hits = [];
    let checked = 0;
    const seen = new Set();
    for (const scope of scopes) {
        const roots = page.locator(scope);
        const nRoots = await roots.count();
        for (let ri = 0; ri < nRoots; ri++) {
            const root = roots.nth(ri);
            const triggers = root.locator('[data-tooltip]');
            const n = await triggers.count();
            const idx = [];
            for (let i = 0; i < n; i++)
                idx.push(i);
            const pick = n <= perScope * 2 ? idx : [...idx.slice(0, perScope), ...idx.slice(-perScope)];
            for (const i of pick) {
                const tr = triggers.nth(i);
                if (!(await tr.isVisible()))
                    continue;
                const label = (await tr.getAttribute('data-tooltip')) ?? '';
                const box = await tr.boundingBox();
                if (!box || !label)
                    continue;
                const key = `${label}@${Math.round(box.x)},${Math.round(box.y)}`;
                if (seen.has(key))
                    continue;
                seen.add(key);
                // hover the Tooltip wrapper: a disabled button swallows the pointer
                await tr.locator('xpath=..').hover({ timeout: 3000 }).catch(() => undefined);
                const tip = page.getByRole('tooltip').filter({ hasText: label }).first();
                const shownTip = await tip.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false);
                if (!shownTip)
                    continue;
                await page.waitForTimeout(60); // positioned on the tick after it renders
                const tb = await tip.boundingBox();
                if (!tb || tb.width === 0)
                    continue;
                checked++;
                const bound = await tr.evaluate((el, pane) => {
                    const r = pane ? el.closest(pane)?.getBoundingClientRect() : undefined;
                    return { vw: window.innerWidth, vh: window.innerHeight, pane: r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null };
                }, pane);
                const out = [];
                if (tb.x < -0.5 || tb.y < -0.5 || tb.x + tb.width > bound.vw + 0.5 || tb.y + tb.height > bound.vh + 0.5)
                    out.push(`window ${bound.vw}x${bound.vh}`);
                if (bound.pane && (tb.x < bound.pane.l - 0.5 || tb.x + tb.width > bound.pane.r + 0.5))
                    out.push(`pane ${Math.round(bound.pane.l)}..${Math.round(bound.pane.r)}`);
                if (out.length)
                    hits.push({ rule: 'tooltip', sel: `${scope} [data-tooltip="${label}"]`, detail: `bubble ${Math.round(tb.x)}..${Math.round(tb.x + tb.width)} x ${Math.round(tb.y)}..${Math.round(tb.y + tb.height)} outside ${out.join(' + ')}` });
                await page.mouse.move(0, 0);
            }
        }
    }
    return { hits, checked };
}
