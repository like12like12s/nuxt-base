// Unsent input that outlives the page. Every free-text field the user can lose work in writes through here on each
// change, so a full document load (notification tap, iOS evicting the PWA, an update reload) or a component unmount (a
// card leaving a virtual list, a route change) gives the text back. localStorage only — a draft never leaves the device.
import { effectScope, reactive, ref, toValue, watch, type EffectScope, type MaybeRefOrGetter, type Ref } from 'vue'
import { lsDel, lsGet, lsSet } from './storage.js'

/** a draft nobody came back to in a week is noise, not work */
export const DEFAULT_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60_000

export interface DraftsOptions {
  /** localStorage key prefix, e.g. 'myapp_draft:' — nothing outside it is ever read, pruned or removed */
  prefix: string
  maxAgeMs?: number
}

type Entry = { v: unknown; at: number }

function parse(raw: string | null): Entry | null {
  if (!raw) return null
  try {
    const e = JSON.parse(raw) as Entry
    return e && typeof e === 'object' && typeof e.at === 'number' && 'v' in e ? e : null
  } catch { return null }
}

function storageKeys(): string[] {
  try {
    const out: string[] = []
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k) out.push(k) }
    return out
  } catch { return [] }
}

type Held = { state: object; scope: EffectScope }

/** One draft store. Create it once per app (a module of its own) and call pruneDrafts() at boot. */
export function createDrafts({ prefix, maxAgeMs = DEFAULT_DRAFT_MAX_AGE_MS }: DraftsOptions) {
  // an empty prefix would make pruneDrafts() treat every localStorage key of the origin as a draft and delete it
  if (!prefix) throw new Error('createDrafts: prefix is required')

  function readDraft<T = string>(key: string, now = Date.now()): T | undefined {
    const e = parse(lsGet(prefix + key))
    if (!e) return undefined
    if (now - e.at > maxAgeMs) { lsDel(prefix + key); return undefined }
    return e.v as T
  }

  /** when the stored draft was last written (ms epoch), undefined when none / expired */
  function readDraftAt(key: string, now = Date.now()): number | undefined {
    const e = parse(lsGet(prefix + key))
    return e && now - e.at <= maxAgeMs ? e.at : undefined
  }

  /** an empty value removes the entry — a sent/cleared field leaves nothing behind */
  function writeDraft(key: string, v: unknown, now = Date.now()): void {
    if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) { lsDel(prefix + key); return }
    lsSet(prefix + key, JSON.stringify({ v, at: now } satisfies Entry))
  }

  /** every live draft under `scope:` (e.g. 'chat:'), keyed by the rest of the key */
  function draftsUnder<T = string>(scope: string, now = Date.now()): Record<string, T> {
    const out: Record<string, T> = {}
    for (const k of storageKeys()) {
      if (!k.startsWith(prefix + scope)) continue
      const v = readDraft<T>(k.slice(prefix.length), now)
      if (v !== undefined) out[k.slice(prefix.length + scope.length)] = v
    }
    return out
  }

  /** boot: drop drafts older than maxAgeMs (and unreadable ones) */
  function pruneDrafts(now = Date.now()): number {
    let n = 0
    for (const k of storageKeys()) {
      if (!k.startsWith(prefix)) continue
      const e = parse(lsGet(k))
      if (!e || now - e.at > maxAgeMs) { lsDel(k); n++ }
    }
    return n
  }

  /**
   * A text ref that is its persisted draft: starts from the stored text, writes
   * on every change, follows a key that changes (another task, another session).
   * Clear it by setting '' once the text was sent.
   */
  function useDraftText(key: MaybeRefOrGetter<string>): Ref<string> {
    const text = ref(readDraft<string>(toValue(key)) ?? '')
    let current = toValue(key)
    watch(() => toValue(key), (k) => { current = k; text.value = readDraft<string>(k) ?? '' })
    // sync: a keystroke is on disk before anything can unload the page
    watch(text, (v) => { if (current) writeDraft(current, v) }, { flush: 'sync' })
    return text
  }

  // ---- card state (ask / permission): one live object per key, so a card that
  // leaves the chat's virtual window and comes back finds its input still there
  const held = new Map<string, Held>()

  /**
   * Reactive state shared by every mount of the same key and persisted while it
   * differs from `init()`. The object lives until clearPersistedState(key) — call
   * that once the answer is sent (the card is resolved).
   */
  function usePersistedState<T extends object>(key: string, init: () => T): T {
    const hit = held.get(key)
    if (hit) return hit.state as T
    const blank = JSON.stringify(init())
    const stored = readDraft<T>(key)
    const state = reactive({ ...init(), ...(stored && typeof stored === 'object' ? stored : {}) }) as T
    const scope = effectScope(true)
    scope.run(() => watch(state, (s) => {
      const json = JSON.stringify(s)
      writeDraft(key, json === blank ? undefined : JSON.parse(json))
    }, { deep: true, flush: 'sync' }))
    held.set(key, { state, scope })
    return state
  }

  function clearPersistedState(key: string): void {
    const h = held.get(key)
    if (h) { h.scope.stop(); held.delete(key) }
    writeDraft(key, undefined)
  }

  /** test seam: forget the live card states (= a page reload); what is stored stays */
  function reset(): void {
    for (const h of held.values()) h.scope.stop()
    held.clear()
  }

  return { readDraft, readDraftAt, writeDraft, draftsUnder, pruneDrafts, useDraftText, usePersistedState, clearPersistedState, reset }
}

export type Drafts = ReturnType<typeof createDrafts>
