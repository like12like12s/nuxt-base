import type { SseEvent } from './sse.js';
/** `paused` = the page is hidden; `down` = no connection now, another try follows; `polling` = the fallback runs */
export type LiveState = 'stopped' | 'paused' | 'connecting' | 'up' | 'down' | 'polling';
export interface LiveChannelOptions {
    url: string | (() => string);
    onEvent: (e: SseEvent) => void;
    /** named events to listen to, besides the unnamed ones (`message`) */
    events?: readonly string[];
    /** The stream counts as up only once this event arrived (it reaches `onEvent` too): a proxy that buffers opens the
     * stream and delivers nothing. Without it such a stream looks up. */
    helloEvent?: string;
    /** no `helloEvent` this long after connecting (or after a drop, while the browser retries) = a failure */
    helloMs?: number;
    /** Up. `again` = anything but the first try right after `start()` (it was up before, waited for the page to be shown,
     * or failed first): events may have been missed, load the data once. */
    onOpen?: (again: boolean) => void;
    onState?: (state: LiveState) => void;
    /** the fallback; runs at once, then `pollMs` after each run ended */
    poll?: () => unknown;
    pollMs?: number;
    /** failures in a row before `poll` takes over (until the page is shown again, the network returns, or `restart()`) */
    failsBeforePoll?: number;
    /** wait before try number `fails + 1` after the server refused the stream */
    retryMs?: (fails: number) => number;
}
export interface LiveChannel {
    start(): void;
    stop(): void;
    /** drop the connection and open a new one (the url changed) */
    restart(): void;
    state(): LiveState;
}
export declare function createLiveChannel(opts: LiveChannelOptions): LiveChannel;
