import { type PrefixOptions } from './names.js';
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
/** the chat's draft as the server holds it now: an object also when it holds none (`{}`). A rejection counts as offline
 *  and is tried again, so a 404 for "no draft" must resolve */
export type DraftGet = (id: string) => Promise<{
    text?: unknown;
}>;
export interface DraftUploadDeps {
    put: DraftPut;
    /** for an upload that a send overtook: the server's copy is emptied only if it still holds that text */
    get: DraftGet;
    now?: () => number;
    /** remote drafts were turned away while an upload was out: read the server's copy once now */
    settled?: (id: string) => void;
    /** the server took an upload, stamped `at` (only when `put` answers a numeric `at`) */
    stored?: (id: string, at: number) => void;
}
/** what one window of this browser tells the others about a chat's draft */
export type DraftWindowMsg = 
/** a LOCAL edit or a send's clear — never a draft taken from the server, which each window gets itself.
 *  order: two edits that cross on the way are settled the same in both windows, the higher wins */
{
    type: 'edit';
    id: string;
    text: string;
    order: number;
}
/** an upload reached the server, stamped `at`: anything older is not news */
 | {
    type: 'stored';
    id: string;
    at: number;
}
/** a composer send is over (taken or refused): the server's copy can be trusted again;
 *  at = when the server emptied the draft (absent after a refusal) */
 | {
    type: 'sent';
    id: string;
    at?: number;
};
/**
 * Windows and tabs of one browser are ONE device: the server skips all of them when
 * one writes the draft, so they tell each other. No BroadcastChannel = no sharing
 * between windows; the next open or reconnect still reads the server.
 */
export declare function openDraftWindows(onMsg: (m: DraftWindowMsg) => void, { prefix }?: PrefixOptions): {
    post: (m: DraftWindowMsg) => void;
    close: () => void;
};
/**
 * The upload side: one debounced PUT per chat, the latest text only. `read`
 * gives the text to send at fire time (the store's current draft), so a burst
 * of keystrokes costs one request.
 */
export declare function createDraftUploader(read: (id: string) => string, deps: DraftUploadDeps): {
    /** a local edit: remember when, send it after the typing pause */
    edited(id: string): void;
    /** an edit not yet stored on the server */
    pending(id: string): boolean;
    /** how many local edits so far: tells whether one happened since an earlier look */
    edits(id: string): number;
    lastEditAt(id: string): number;
    /** back online: a failed PUT goes now instead of at its retry tick.
     *  keepalive: the page is going away (pagehide) — the request outlives it */
    flush(keepalive?: boolean): void;
    cancel: (id: string) => void;
    /** another window of this browser holds the newer edit and uploads it: nothing of
     *  this window's goes up, and a read asked before now is older than that text */
    superseded(id: string): void;
    /** test seam */
    reset(): void;
};
