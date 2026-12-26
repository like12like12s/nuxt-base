// Unsent input that outlives the page. Every free-text field the user can lose work in writes through here on each
// change, so a full document load (notification tap, iOS evicting the PWA, an update reload) or a component unmount (a
// card leaving a virtual list, a route change) gives the text back. localStorage only — a draft never leaves the device.
import { effectScope, reactive, ref, toValue, watch } from 'vue';
import { lsDel, lsGet, lsSet } from './storage.js';
/** a draft nobody came back to in a week is noise, not work */
export const DEFAULT_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60000;
function parse(raw) {
    if (!raw)
        return null;
    try {
        const e = JSON.parse(raw);
        return e && typeof e === 'object' && typeof e.at === 'number' && 'v' in e ? e : null;
    }
    catch {
        return null;
    }
}
function storageKeys() {
    try {
        const out = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k)
                out.push(k);
        }
        return out;
    }
    catch {
        return [];
    }
}
/** One draft store. Create it once per app (a module of its own) and call pruneDrafts() at boot. */
export function createDrafts({ prefix, maxAgeMs = DEFAULT_DRAFT_MAX_AGE_MS }) {
    // an empty prefix would make pruneDrafts() treat every localStorage key of the origin as a draft and delete it
    if (!prefix)
        throw new Error('createDrafts: prefix is required');
    function readDraft(key, now = Date.now()) {
        const e = parse(lsGet(prefix + key));
        if (!e)
            return undefined;
        if (now - e.at > maxAgeMs) {
            lsDel(prefix + key);
            return undefined;
        }
        return e.v;
    }
    /** when the stored draft was last written (ms epoch), undefined when none / expired */
    function readDraftAt(key, now = Date.now()) {
        const e = parse(lsGet(prefix + key));
        return e && now - e.at <= maxAgeMs ? e.at : undefined;
    }
    /** an empty value removes the entry — a sent/cleared field leaves nothing behind */
    function writeDraft(key, v, now = Date.now()) {
        if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) {
            lsDel(prefix + key);
            return;
        }
        lsSet(prefix + key, JSON.stringify({ v, at: now }));
    }
    /** every live draft under `scope:` (e.g. 'chat:'), keyed by the rest of the key */
    function draftsUnder(scope, now = Date.now()) {
        const out = {};
        for (const k of storageKeys()) {
            if (!k.startsWith(prefix + scope))
                continue;
            const v = readDraft(k.slice(prefix.length), now);
            if (v !== undefined)
                out[k.slice(prefix.length + scope.length)] = v;
        }
        return out;
    }
    /** boot: drop drafts older than maxAgeMs (and unreadable ones) */
    function pruneDrafts(now = Date.now()) {
        let n = 0;
        for (const k of storageKeys()) {
            if (!k.startsWith(prefix))
                continue;
            const e = parse(lsGet(k));
            if (!e || now - e.at > maxAgeMs) {
                lsDel(k);
                n++;
            }
        }
        return n;
    }
    /**
     * A text ref that is its persisted draft: starts from the stored text, writes
     * on every change, follows a key that changes (another task, another session).
     * Clear it by setting '' once the text was sent.
     */
    function useDraftText(key) {
        const text = ref(readDraft(toValue(key)) ?? '');
        let current = toValue(key);
        watch(() => toValue(key), (k) => { current = k; text.value = readDraft(k) ?? ''; });
        // sync: a keystroke is on disk before anything can unload the page
        watch(text, (v) => { if (current)
            writeDraft(current, v); }, { flush: 'sync' });
        return text;
    }
    // ---- card state (ask / permission): one live object per key, so a card that
    // leaves the chat's virtual window and comes back finds its input still there
    const held = new Map();
    /**
     * Reactive state shared by every mount of the same key and persisted while it
     * differs from `init()`. The object lives until clearPersistedState(key) — call
     * that once the answer is sent (the card is resolved).
     */
    function usePersistedState(key, init) {
        const hit = held.get(key);
        if (hit)
            return hit.state;
        const blank = JSON.stringify(init());
        const stored = readDraft(key);
        const state = reactive({ ...init(), ...(stored && typeof stored === 'object' ? stored : {}) });
        const scope = effectScope(true);
        scope.run(() => watch(state, (s) => {
            const json = JSON.stringify(s);
            writeDraft(key, json === blank ? undefined : JSON.parse(json));
        }, { deep: true, flush: 'sync' }));
        held.set(key, { state, scope });
        return state;
    }
    function clearPersistedState(key) {
        const h = held.get(key);
        if (h) {
            h.scope.stop();
            held.delete(key);
        }
        writeDraft(key, undefined);
    }
    /** test seam: forget the live card states (= a page reload); what is stored stays */
    function reset() {
        for (const h of held.values())
            h.scope.stop();
        held.clear();
    }
    return { readDraft, readDraftAt, writeDraft, draftsUnder, pruneDrafts, useDraftText, usePersistedState, clearPersistedState, reset };
}
