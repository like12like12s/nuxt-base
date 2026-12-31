import { type MaybeRefOrGetter, type Ref } from 'vue';
/** a draft nobody came back to in a week is noise, not work */
export declare const DEFAULT_DRAFT_MAX_AGE_MS: number;
export interface DraftsOptions {
    /** localStorage key prefix, e.g. 'myapp_draft:' — nothing outside it is ever read, pruned or removed */
    prefix: string;
    maxAgeMs?: number;
}
/** One draft store. Create it once per app (a module of its own) and call pruneDrafts() at boot. */
export declare function createDrafts({ prefix, maxAgeMs }: DraftsOptions): {
    readDraft: <T = string>(key: string, now?: number) => T | undefined;
    readDraftAt: (key: string, now?: number) => number | undefined;
    writeDraft: (key: string, v: unknown, now?: number) => void;
    draftsUnder: <T = string>(scope: string, now?: number) => Record<string, T>;
    pruneDrafts: (now?: number) => number;
    useDraftText: (key: MaybeRefOrGetter<string>) => Ref<string>;
    usePersistedState: <T extends object>(key: string, init: () => T) => T;
    clearPersistedState: (key: string) => void;
    reset: () => void;
};
export type Drafts = ReturnType<typeof createDrafts>;
