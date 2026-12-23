/** Set a composer textarea to its content: its CSS min-height when short, one more line-height
 * per line, and at the cap its CSS declares (max-height) it stops and scrolls inside. Both
 * limits are read from the CSS, so each has one home. */
export declare function fitComposerBox(el: HTMLTextAreaElement | null): void;
/**
 * Auto-grow `box` with `text` (the box's v-model): on every change, on mount (a restored
 * draft) and when the box gets a different width (a wrapped paragraph re-wraps: window
 * resize, the on-screen keyboard, a side panel). Its own height changes are not refits.
 */
export declare function useComposerBox(box: () => HTMLTextAreaElement | null, text: () => string): void;
/**
 * Enter in a composer box, per `enterAction`: fine pointer sends, touch
 * gets a newline (the send button sends), an IME's commit key is left alone.
 * `intercept` sees every non-IME keydown first; true = it used the key (nothing is sent).
 * Spread onto the box as `v-on="keys"` next to its own listeners — the keys are EVENT
 * names (`on…` keys are not normalised on a plain element and never fire).
 */
export declare function composerKeys(send: () => void, coarse?: () => boolean, intercept?: (e: KeyboardEvent) => boolean): {
    keydown: (e: KeyboardEvent) => void;
    compositionstart: () => void;
    compositionend: () => void;
};
