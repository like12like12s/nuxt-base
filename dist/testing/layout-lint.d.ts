import type { Page } from '@playwright/test';
export declare const TOL = 1;
export declare const SCALE = 4;
export type Rule = 'row-height' | 'row-centre' | 'pad-asym' | 'pad-scale' | 'overflow' | 'lost-gap';
export declare const RULES: Rule[];
export interface Violation {
    rule: Rule;
    id: string;
    detail: string;
}
/** one interactive child of a flex row: its border box, vertical axis only */
export interface RowKid {
    id: string;
    top: number;
    height: number;
    skip?: Rule[];
}
/** a button/card's computed padding (px) */
export interface PadBox {
    id: string;
    kind: 'button' | 'card';
    top: number;
    right: number;
    bottom: number;
    left: number;
}
/**
 * a display:contents element: its computed vertical margins (px, the browser
 * drops them), the margin its parent gives its other children (space-y), and
 * how many of its stacked kids touch the kid above them (gap <= TOL)
 */
export interface ContentsBox {
    id: string;
    top: number;
    bottom: number;
    parentGap: number;
    touching: number;
}
/** a text box's content extent vs its client box (px, scrollWidth/Height vs clientWidth/Height) */
export interface TextBox {
    id: string;
    scrollW: number;
    clientW: number;
    scrollH: number;
    clientH: number;
    fontSize: number;
}
/**
 * Split a row's kids into visual lines (a wrapping flex row puts kids on
 * several lines; only kids that share a line are compared). Kids overlap
 * vertically = same line.
 */
export declare function lines(kids: RowKid[]): RowKid[][];
export declare function judgeRow(row: string, kids: RowKid[]): Violation[];
/** off the spacing scale: not a multiple of SCALE within half a pixel (sub-pixel zoom rounding) */
export declare function offScale(px: number, scale?: number): boolean;
export declare function judgePad(p: PadBox): Violation[];
/**
 * Vertical slack is half the font size: a tight line-height (leading-none)
 * lets the glyphs' ascent/descent stick out a pixel or two by design, while a
 * label that wrapped to a second line overflows by a whole line.
 */
export declare function judgeText(t: TextBox): Violation[];
export declare function judgeContents(c: ContentsBox): Violation[];
/** stable key for allowlists/baselines: rule + element id */
export declare const key: (v: Violation) => string;
type Skip = {
    skip?: Rule[];
};
interface Measured {
    rows: ({
        id: string;
        kids: RowKid[];
    } & Skip)[];
    pads: (PadBox & Skip)[];
    texts: (TextBox & Skip)[];
    contents: (ContentsBox & Skip)[];
}
/** `testId`: the attribute that names an element in a violation (Playwright's testIdAttribute) */
export declare function measureLayout(page: Page, testId?: string): Promise<Measured>;
/** every layout violation on the page as it is now */
export declare function layoutLint(page: Page, testId?: string): Promise<Violation[]>;
export interface LintResult {
    violations: Violation[];
    coverage: {
        rows: number;
        pads: number;
        texts: number;
    };
}
/**
 * Lint once the page holds still: data-driven parts (actions, filter chips,
 * cards) land after the first paint, so the GEOMETRY (not the verdict — two
 * empty verdicts agree before the data lands) is read until two reads 400ms
 * apart are identical, or `timeout` ms pass and the last read stands. The
 * coverage says how much was measured: a route that measured nothing proves nothing.
 */
export declare function settledLayoutLint(page: Page, timeout?: number, testId?: string): Promise<LintResult>;
export {};
