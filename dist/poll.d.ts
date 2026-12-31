export interface Poll {
    start(): void;
    stop(): void;
    /** Run now and keep the cadence (e.g. an event said the data changed). Answers what the body returned; null when
     * the poll is stopped or the page is hidden. */
    kick(): unknown;
}
export interface PollOptions {
    /** also run at `start()` */
    immediate?: boolean;
    /** gap before the next run, from the number of runs so far, instead of the fixed interval */
    backoff?: (runs: number) => number;
}
/** While `fn()` is true a poll does not run by itself on return: the app catches up with `kickAllPolls` instead. */
export declare function setPollVisSkip(fn: () => boolean): void;
/** Run every started poll now and wait for the ones that return a promise. */
export declare function kickAllPolls(): Promise<void>;
/** A failing body (thrown or rejected) never stops the cadence. */
export declare function createPoll(body: () => unknown, ms: number, opts?: PollOptions): Poll;
