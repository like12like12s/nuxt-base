import type { Page } from '@playwright/test';
export interface LayoutShiftOptions {
    /** name -> CSS selector, first match; a list = the first selector that matches anything */
    anchors?: Record<string, string | string[]>;
    /** names in `anchors` that may be off screen; any other one missing fails the check (a typo would prove nothing) */
    optional?: readonly string[];
    /** the main column's selector(s); default `main` */
    main?: string | string[];
    /** fewer anchors on screen than this = the check proves nothing, so it fails; default 2 */
    minAnchors?: number;
}
/** Run `trigger` (show / hide / change an element) and throw, listing every anchor that moved, resized or vanished. */
export declare function expectNoLayoutShift(page: Page, trigger: () => Promise<unknown>, opts?: LayoutShiftOptions): Promise<void>;
