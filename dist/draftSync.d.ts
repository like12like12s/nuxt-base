/** typing pause before the draft goes to the server */
export declare const DRAFT_PUT_DEBOUNCE_MS = 700;
/** a composer typed in this recently (and still focused) keeps its text over a remote one */
export declare const DRAFT_TYPING_GUARD_MS = 1500;
/** a PUT that failed (offline, server restart) is tried again after this long */
export declare const DRAFT_RETRY_MS = 5000;
export interface RemoteDraftCheck {
    /** the chat's composer on this device has focus */
    focused: boolean;
    /** ms epoch of this device's last local edit of the chat's draft (0 = none) */
    lastLocalEditAt: number;
    /** a local edit not yet acknowledged by the server (waiting on the debounce, in flight or failed) */
    pending: boolean;
    local: string;
    remote: string;
    now: number;
}
/**
 * Apply-or-keep: a remote draft replaces the local text unless the local text
 * is the newer write — an edit still on its way to the server, or the user
 * typing in this very composer within the last DRAFT_TYPING_GUARD_MS.
 */
export declare function shouldApplyRemoteDraft(c: RemoteDraftCheck): boolean;
/** store `text` as the chat's draft on the server; keepalive = the page is going away (fetch keepalive) */
export type DraftPut = (id: string, text: string, keepalive?: boolean) => Promise<unknown>;
/**
 * The upload side: one debounced PUT per chat, the latest text only. `read`
 * gives the text to send at fire time (the store's current draft), so a burst
 * of keystrokes costs one request.
 */
export declare function createDraftUploader(read: (id: string) => string, deps: {
    put: DraftPut;
    now?: () => number;
}): {
    /** a local edit: remember when, send it after the typing pause */
    edited(id: string): void;
    /** an edit not yet stored on the server */
    pending(id: string): boolean;
    lastEditAt(id: string): number;
    /** back online: a failed PUT goes now instead of at its retry tick.
     *  keepalive: the page is going away (pagehide) — the request outlives it */
    flush(keepalive?: boolean): void;
    /** the local edit no longer needs uploading (a send clears the draft server-side) */
    cancel(id: string): void;
    /** test seam */
    reset(): void;
};
