import { type Ref } from 'vue';
export interface BackSignal {
    readonly backCount: Readonly<Ref<number>>;
    /** the browser reported `online`; the app calls it when `listenOnline` is off */
    noteOnline(): void;
    /** a person asked to try again: counts even right after another signal */
    manualRetry(): void;
    stop(): void;
}
/**
 * Create one per app. Two signals within `dedupeMs` (online + visible on the same return) count once, unless the
 * browser was offline in between: a try made offline can only fail, so the `online` after it is a new chance.
 */
export declare function createBackSignal(opts?: {
    dedupeMs?: number;
    listenOnline?: boolean;
}): BackSignal;
