// The DOM/Vue side of the composer rules: auto-growing textarea + Enter / IME handling.
import { onBeforeUnmount, onMounted, watch } from 'vue';
import { boxHeight, enterAction, imeKey } from './composer.js';
/** Set a composer textarea to its content: its CSS min-height when short, one more line-height
 * per line, and at the cap its CSS declares (max-height) it stops and scrolls inside. Both
 * limits are read from the CSS, so each has one home. */
export function fitComposerBox(el) {
    if (!el)
        return;
    const max = parseFloat(getComputedStyle(el).maxHeight);
    // offset − client = the borders (the CSS height is a border-box size)
    const border = el.offsetHeight - el.clientHeight;
    // the caret: a box scrolled to its own end keeps following the text that grows there;
    // one the user scrolled up keeps its place
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight <= 2;
    const top = el.scrollTop;
    // The content is read with the box at height:auto — ONE line. That moment must not
    // change the height of anything around the box: a chat list above it is laid out
    // taller then, and the browser clamps the scroll position of a list sitting at its
    // bottom — the clamp outlives the real height being set back, so the list read as
    // scrolled up and the next message landed out of view. The row keeps its height
    // through the measurement: a bottom margin as deep as the lines the box gave up
    // (its one-line height is the row rule's min-height).
    const was = el.offsetHeight;
    const oneLine = parseFloat(getComputedStyle(el).minHeight) || 0;
    el.style.height = 'auto';
    el.style.marginBottom = was > oneLine ? `${was - oneLine}px` : '';
    const want = el.scrollHeight + border;
    el.style.marginBottom = '';
    el.style.height = `${boxHeight(want, max)}px`;
    const over = el.scrollHeight - el.clientHeight;
    if (over > 0)
        el.style.height = `${boxHeight(want, max, over)}px`;
    el.scrollTop = atEnd ? el.scrollHeight : top;
}
/**
 * Auto-grow `box` with `text` (the box's v-model): on every change, on mount (a restored
 * draft) and when the box gets a different width (a wrapped paragraph re-wraps: window
 * resize, the on-screen keyboard, a side panel). Its own height changes are not refits.
 */
export function useComposerBox(box, text) {
    let lastWidth = -1;
    const ro = typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect.width ?? lastWidth;
            if (Math.abs(w - lastWidth) < 0.5)
                return;
            lastWidth = w;
            // next frame, never inside the delivery: changing the size of the element an
            // observer just reported makes the browser report an observer loop as an error
            requestAnimationFrame(() => fitComposerBox(box()));
        })
        : null;
    // after the DOM holds the new value
    watch(text, () => fitComposerBox(box()), { flush: 'post' });
    onMounted(() => {
        fitComposerBox(box());
        const el = box();
        // the observer reports the CONTENT width: its first report counts as a change (one
        // harmless refit), so the two are never compared against each other
        if (el && ro)
            ro.observe(el);
    });
    onBeforeUnmount(() => ro?.disconnect());
}
const coarsePointer = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
/**
 * Enter in a composer box, per `enterAction`: fine pointer sends, touch
 * gets a newline (the send button sends), an IME's commit key is left alone.
 * `intercept` sees every non-IME keydown first; true = it used the key (nothing is sent).
 * Spread onto the box as `v-on="keys"` next to its own listeners — the keys are EVENT
 * names (`on…` keys are not normalised on a plain element and never fire).
 */
export function composerKeys(send, coarse = coarsePointer, intercept) {
    const ime = { composing: false, endedAt: Number.NEGATIVE_INFINITY };
    return {
        keydown: (e) => {
            // a menu on the box (the '/' commands) takes its keys first — never an IME's key
            if (intercept && !imeKey(e, ime) && intercept(e))
                return;
            if (enterAction(e, ime, coarse()) !== 'send')
                return;
            e.preventDefault();
            send();
        },
        compositionstart: () => { ime.composing = true; },
        compositionend: () => {
            ime.composing = false;
            ime.endedAt = performance.now();
        },
    };
}
