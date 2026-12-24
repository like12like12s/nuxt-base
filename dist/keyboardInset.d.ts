import { type PrefixOptions } from './names.js';
export declare const KB_MIN_PX = 100;
/** a covered share above this is no real keyboard (iPhone landscape tops out ~0.65) */
export declare const KB_MAX_FRACTION = 0.8;
/** fallback height share for an unusable reading: real iPad readings were 0.42-0.52. Guess LOW: a too-tall guess
 *  leaves an empty band under the composer; the fold button covers the rest */
export declare const KB_EST_FRACTION = 0.42;
/** where the published inset came from: the visual viewport, a remembered
 *  reading, the fraction estimate, or no keyboard */
export type KbSource = 'vv' | 'mem' | 'est' | 'none';
export interface KbReading {
    kb: number;
    top: number;
    h: number;
    src: KbSource;
}
export interface KbInput {
    innerHeight: number;
    vvHeight: number;
    vvOffsetTop: number;
    scale?: number;
    /** a text field has focus (the keyboard can be up) */
    editing?: boolean;
    /** the tallest layout viewport seen at this width — iOS sometimes shrinks innerHeight itself */
    baseHeight?: number;
    /** the last usable covered height at this viewport size */
    remembered?: number | null;
    /** an unusable reading must not be guessed into an inset (a hardware keyboard is in use) */
    noFallback?: boolean;
    /** window.scrollY — iOS may scroll the document instead of panning the visual viewport */
    scrollY?: number;
    /** this opening's iOS document scroll / pan was undone by the installer (scrollTo 0) */
    panUndone?: boolean;
}
/** pure: is this visual viewport reading something a keyboard can produce? */
export declare function plausibleReading(innerHeight: number, vvHeight: number, vvOffsetTop: number): boolean;
/** pure: the covered height for a usable viewport reading (exported for unit tests) */
export declare function keyboardInset(innerHeight: number, vvHeight: number, vvOffsetTop: number, scale?: number): number;
/** pure: what to publish for one reading — the inset plus the box the shell is pinned to */
export declare function readKeyboard(r: KbInput): KbReading;
/** a focused element that brings up the on-screen keyboard */
export declare function isEditable(el: Element | null): boolean;
/** pure: a key no iPad on-screen keyboard sends, so a hardware keyboard is attached.
 *  Tab and Shift are left out: the large iPad on-screen layouts have both. */
export declare function isHardwareKey(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>): boolean;
/** a tap here must not dismiss the keyboard: fields, controls, and the composer form around them */
export declare const KEEP_FOCUS: string;
/** 'hidden' = the page went to the background (or the installer was removed) with the guess still up */
export type KbFallbackEnd = 'blur' | 'tap' | 'hwkey' | 'vv' | 'hidden' | 'fold' | 'other';
/** detail of the `<prefix>-kb-fallback` window event: one fallback episode, from its first frame to its last */
export interface KbFallbackEpisode {
    ms: number;
    src: 'mem' | 'est';
    kb: number;
    end: KbFallbackEnd;
    /** visualViewport resize/scroll and window resize events during the episode */
    vv_ev: number;
    win_ev: number;
    /** keydowns during the episode, and whether the first carried a `code` (hardware keys do; never the key itself) */
    keys: number;
    k1_code: boolean | null;
}
/** for the composer's fold button — blur the field, which hides whatever keyboard is up.
 *  The page cannot see a keyboard go away while its height is a guess. */
export declare function foldKeyboard(win?: Window, { prefix }?: PrefixOptions): void;
/** test hook: forget the in-memory copy of the remembered heights */
export declare function resetKeyboardMemory(): void;
/** where the inset on <html> came from (for telemetry) */
export declare function keyboardSource(): KbSource;
/** Start tracking; returns the function that removes every listener. Without a visualViewport it does nothing. */
export declare function installKeyboardInset(win?: Window, { prefix }?: PrefixOptions): () => void;
