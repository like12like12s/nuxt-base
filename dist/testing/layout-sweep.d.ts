import type { Locator, Page } from '@playwright/test';
export type SweepRule = 'h-overflow' | 'clip' | 'overlap' | 'lone-icon' | 'touch' | 'tooltip' | 'coverage';
export interface SweepHit {
    rule: SweepRule;
    sel: string;
    detail: string;
}
export interface SweepResult {
    hits: SweepHit[];
    coverage: Record<'scrollers' | 'texts' | 'controls', number>;
}
export declare const TOUCH_MIN = 44;
export interface SweepOptions {
    /** a touch device: controls need a TOUCH_MIN hit area */
    coarse: boolean;
    /** CSS selector: controls outside it are not measured (a per-feature spec's region) */
    scope?: string;
    /** the boxes that must not scroll sideways, besides the document and every page-sized scroller; default `main` */
    containers?: string;
    /** the attribute that names an element in a hit; default `data-testid` */
    testId?: string;
}
export declare function measureSweep(page: Page, opts: SweepOptions): Promise<SweepResult>;
/**
 * What a tap on `target` really gets: the unbroken run of pixels through its middle, across
 * and down, that resolve to it or a child. The touch rule reads CSS boxes; this also sees an area
 * hidden under a neighbour or clipped by a parent. `through`: a selector of overlays that hand a tap to what lies
 * under them (a drawer's edge strip), looked through.
 */
export declare function tapArea(target: Locator, through?: string): Promise<{
    w: number;
    h: number;
}>;
/** measure once the page holds still: two reads 400ms apart agree, or `timeout` passes */
export declare function settledSweep(page: Page, opts: SweepOptions, timeout?: number): Promise<SweepResult>;
/**
 * Hover a sample of the [data-tooltip] triggers in `scopes` (CSS selectors: the first and last `perScope` of each, the
 * edge ones are the ones a bubble can hang past) and check that each role=tooltip bubble stays inside the window and,
 * with `pane` (selector of a split pane), inside the pane its trigger sits in.
 */
export declare function tooltipChecks(page: Page, scopes: string[], perScope?: number, pane?: string): Promise<{
    hits: SweepHit[];
    checked: number;
}>;
