const PROBE = 'data-shift-probe';
/** Tag the anchors once, so before and after measure the SAME elements. */
function tagAnchors(page, main, anchors) {
    return page.evaluate(({ PROBE, main, anchors }) => {
        document.querySelectorAll(`[${PROBE}]`).forEach((el) => el.removeAttribute(PROBE));
        const shown = (el) => {
            const r = el?.getBoundingClientRect();
            return !!r && r.width > 0 && r.height > 0;
        };
        const find = (css) => css.map((s) => document.querySelector(s)).find((el) => el !== null) ?? null;
        // one element can be two anchors (a header given by the caller that is also the first row)
        const tag = (name, el) => {
            if (shown(el))
                el.setAttribute(PROBE, [el.getAttribute(PROBE), name].filter(Boolean).join('|'));
        };
        const root = find(main);
        if (shown(root)) {
            tag('main', root);
            let el = root;
            for (;;) {
                const next = [...el.children].find((c) => shown(c) && getComputedStyle(c).position !== 'fixed');
                if (!next)
                    break;
                el = next;
            }
            if (el !== root)
                tag('main-row', el);
        }
        for (const [name, css] of anchors)
            tag(name, find(css));
        return [...document.querySelectorAll(`[${PROBE}]`)].map((el) => el.getAttribute(PROBE));
    }, { PROBE, main, anchors });
}
/** two frames: the trigger's render lands before the read */
function measure(page) {
    return page.evaluate((PROBE) => new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => {
            const out = {};
            document.querySelectorAll(`[${PROBE}]`).forEach((el) => {
                const r = el.getBoundingClientRect();
                let sx = r.x;
                let sy = r.y;
                for (let p = el; p && getComputedStyle(p).position !== 'fixed'; p = p.parentElement) {
                    if (!p.parentElement) {
                        sx += scrollX;
                        sy += scrollY;
                    } // <html>: the page's own scroll
                    else if (p !== el && p !== document.scrollingElement) {
                        sx += p.scrollLeft;
                        sy += p.scrollTop;
                    }
                }
                out[el.getAttribute(PROBE)] = { x: r.x, y: r.y, w: r.width, h: r.height, sx, sy };
            });
            resolve(out);
        }));
    }), PROBE);
}
/** Run `trigger` (show / hide / change an element) and throw, listing every anchor that moved, resized or vanished. */
export async function expectNoLayoutShift(page, trigger, opts = {}) {
    const list = (v) => (Array.isArray(v) ? v : [v]);
    const min = opts.minAnchors ?? 2;
    const names = await tagAnchors(page, list(opts.main ?? 'main'), Object.entries(opts.anchors ?? {}).map(([n, v]) => [n, list(v)]));
    if (names.length < min)
        throw new Error(`layout shift: ${names.length} anchor(s) on screen (${names.join(', ')}), ${min} needed`);
    const tagged = new Set(names.flatMap((n) => n.split('|')));
    const missing = Object.keys(opts.anchors ?? {}).filter((n) => !tagged.has(n) && !opts.optional?.includes(n));
    if (missing.length)
        throw new Error(`layout shift: anchor(s) not on screen: ${missing.join(', ')} (allow it with \`optional\`)`);
    const before = await measure(page);
    await trigger();
    const after = await measure(page);
    const moved = [];
    for (const name of names) {
        const a = before[name];
        const b = after[name];
        if (!a || !b) {
            moved.push(`${name} is no longer on the page`);
            continue;
        }
        const same = (k) => Math.abs(b[k] - a[k]) < 0.5;
        for (const k of ['x', 'y', 'w', 'h']) {
            if (same(k) || (k === 'x' && same('sx')) || (k === 'y' && same('sy')))
                continue;
            moved.push(`${name}.${k} moved (${a[k]} -> ${b[k]})`);
        }
    }
    if (moved.length)
        throw new Error(`layout shift:\n${moved.join('\n')}`);
}
