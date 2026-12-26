import { type PrefixOptions } from './names.js';
/** an element (and its subtree) where the page may still be pinched */
export declare const ZOOM_FREE_SELECTOR = "[data-zoom-free]";
/** the class <html> carries while the page is zoomed */
export declare const zoomedClass: (prefix?: string) => string;
/** iOS reports exactly 1 at rest; a scale above this is a zoomed page */
export declare const ZOOM_EPS = 0.01;
/** pure: is the page zoomed at this visual-viewport scale? (no scale = no zoom) */
export declare function pageZoomed(scale: number | null | undefined): boolean;
/** pure: does this event's target sit inside the one zoom-free zone? */
export declare function isZoomFree(target: EventTarget | null | undefined): boolean;
/** what the lock needs from window.visualViewport (a fake is enough in tests) */
export interface ZoomLockView {
    scale: number;
    addEventListener(type: 'resize', fn: () => void): void;
    removeEventListener(type: 'resize', fn: () => void): void;
}
/**
 * Install the lock on `doc`. Returns the function that removes it.
 * `view` defaults to the window's visualViewport; without one the page is never
 * "zoomed" and the lock never lifts (desktop browsers: nothing can pinch there).
 */
export declare function installZoomLock(doc?: Document, view?: ZoomLockView | null, { prefix }?: PrefixOptions): () => void;
