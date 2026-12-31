export interface SseEvent {
    event: string;
    data: string;
}
/** Split buffered SSE text into complete events; `rest` is the trailing partial frame. */
export declare function parseSseFrames(buffer: string): {
    events: SseEvent[];
    rest: string;
};
/**
 * Read an SSE stream until it ends or `signal` aborts; no event arrives after the abort. True = the server closed the
 * stream normally or the caller aborted, false = the connection failed or answered non-2xx (the caller falls back). A throwing `onEvent` cancels the stream and rejects
 * with that error. Goes through `window.fetch`, so an app that wraps it to add a token needs no `headers`.
 */
export declare function readSse(url: string, onEvent: (e: SseEvent) => void, signal: AbortSignal, headers?: Record<string, string>): Promise<boolean>;
