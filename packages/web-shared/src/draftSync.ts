// ONE composer draft per chat, shared live by every device of the user. Local typing still lands in the local drafts
// (localStorage, instant + offline) and goes to the server ~700 ms after typing stops; the server pushes it to the other
// devices that have the chat open (never back to this one). A remote draft replaces the local text unless this device is
// mid-typing in that chat: then the local text stays and its own next upload wins (newest write wins — no merge, no
// conflict banner). The transport is the app's: `put` and `get` below, and its own live channel for the receiving side.

import { DEFAULT_PREFIX, type PrefixOptions } from './names.js'

/** typing pause before the draft goes to the server */
export const DRAFT_PUT_DEBOUNCE_MS = 700
/** a composer typed in this recently (and still focused) keeps its text over a remote one */
export const DRAFT_TYPING_GUARD_MS = 1500
/** a PUT that failed (offline, server restart) is tried again after this long */
export const DRAFT_RETRY_MS = 5000

export interface RemoteDraftCheck {
  /** the chat's composer on this device has focus */
  focused: boolean
  /** ms epoch of this device's last local edit of the chat's draft (0 = none) */
  lastLocalEditAt: number
  /** a local edit not yet acknowledged by the server (waiting on the debounce, in flight or failed) */
  pending: boolean
  local: string
  remote: string
  now: number
}

/**
 * Apply-or-keep: a remote draft replaces the local text unless the local text
 * is the newer write — an edit still on its way to the server, or the user
 * typing in this very composer within the last DRAFT_TYPING_GUARD_MS.
 */
export function shouldApplyRemoteDraft(c: RemoteDraftCheck): boolean {
  if (c.remote === c.local) return false
  if (c.pending) return false
  if (c.focused && c.now - c.lastLocalEditAt < DRAFT_TYPING_GUARD_MS) return false
  return true
}

/** store `text` as the chat's draft on the server; keepalive = the page is going away (fetch keepalive) */
export type DraftPut = (id: string, text: string, keepalive?: boolean) => Promise<unknown>
/** the chat's draft as the server holds it now: an object also when it holds none (`{}`). A rejection counts as offline
 *  and is tried again, so a 404 for "no draft" must resolve */
export type DraftGet = (id: string) => Promise<{ text?: unknown }>

export interface DraftUploadDeps {
  put: DraftPut
  /** for an upload that a send overtook: the server's copy is emptied only if it still holds that text */
  get: DraftGet
  now?: () => number
  /** remote drafts were turned away while an upload was out: read the server's copy once now */
  settled?: (id: string) => void
  /** the server took an upload, stamped `at` (only when `put` answers a numeric `at`) */
  stored?: (id: string, at: number) => void
}

/** what one window of this browser tells the others about a chat's draft */
export type DraftWindowMsg =
  /** a LOCAL edit or a send's clear — never a draft taken from the server, which each window gets itself.
   *  order: two edits that cross on the way are settled the same in both windows, the higher wins */
  | { type: 'edit'; id: string; text: string; order: number }
  /** an upload reached the server, stamped `at`: anything older is not news */
  | { type: 'stored'; id: string; at: number }
  /** a composer send is over (taken or refused): the server's copy can be trusted again;
   *  at = when the server emptied the draft (absent after a refusal) */
  | { type: 'sent'; id: string; at?: number }

/**
 * Windows and tabs of one browser are ONE device: the server skips all of them when
 * one writes the draft, so they tell each other. No BroadcastChannel = no sharing
 * between windows; the next open or reconnect still reads the server.
 */
export function openDraftWindows(
  onMsg: (m: DraftWindowMsg) => void, { prefix = DEFAULT_PREFIX }: PrefixOptions = {},
): { post: (m: DraftWindowMsg) => void; close: () => void } {
  let ch: BroadcastChannel | null = null
  try {
    ch = new BroadcastChannel(`${prefix}-draft`)
    ch.onmessage = (e: MessageEvent) => {
      const m = e.data as DraftWindowMsg | null
      if (!m || typeof m.id !== 'string') return
      if ((m.type === 'sent' && (m.at == null || typeof m.at === 'number')) || (m.type === 'stored' && typeof m.at === 'number')
        || (m.type === 'edit' && typeof m.text === 'string' && typeof m.order === 'number')) onMsg(m)
    }
  } catch { /* not in this browser */ }
  return {
    post: (m) => { try { ch?.postMessage(m) } catch { /* closed */ } },
    close: () => { ch?.close(); ch = null },
  }
}

type PutState = {
  timer: ReturnType<typeof setTimeout> | null
  inFlight: boolean
  again: boolean
  /** the text of the upload now out */
  out: string
  /** the text of an upload that was still out when a send emptied the draft */
  sent: string | null
  /** remote drafts were turned away meanwhile: the chat reads the server's copy once at the end */
  recheck?: boolean
}

/**
 * The upload side: one debounced PUT per chat, the latest text only. `read`
 * gives the text to send at fire time (the store's current draft), so a burst
 * of keystrokes costs one request.
 */
export function createDraftUploader(read: (id: string) => string, deps: DraftUploadDeps) {
  const { put, get } = deps
  const now = deps.now ?? Date.now
  const state = new Map<string, PutState>()
  const editedAt = new Map<string, number>()
  const editCount = new Map<string, number>()

  const st = (id: string): PutState => {
    let s = state.get(id)
    if (!s) { s = { timer: null, inFlight: false, again: false, out: '', sent: null }; state.set(id, s) }
    return s
  }

  async function fire(id: string, keepalive = false): Promise<void> {
    const s = st(id)
    s.timer = null
    if (s.inFlight) { s.again = true; return }
    s.inFlight = true
    let ok = false
    // taken here: a send during THIS upload leaves its own
    const late = s.sent
    s.sent = null
    try {
      // a send emptied the draft while an upload was out: empty the server's copy only
      // if it still holds that upload — another device may have written its own since
      const sent = read(id) ? null : late
      const skip = sent !== null && (await get(id)).text !== sent
      s.out = read(id)
      if (!skip || s.out) {
        const at = (await put(id, s.out, keepalive) as { at?: unknown } | undefined)?.at
        if (typeof at === 'number') deps.stored?.(id, at)
      }
      ok = true
    } catch {
      ok = false
      s.sent ??= late
    } finally {
      s.inFlight = false
    }
    // typed again while the PUT was out: send the newer text now (it is the one in force)
    if (s.again) { s.again = false; void fire(id); return }
    if (!ok) { s.timer = setTimeout(() => void fire(id), DRAFT_RETRY_MS); return }
    if (!s.timer) {
      state.delete(id)
      if (s.recheck) deps.settled?.(id)
    }
  }

  /** the local edit no longer needs uploading (a send clears the draft server-side).
   *  An upload already out cannot be called back and may reach the server after
   *  that clear, bringing the sent text back: once it is done the server's copy is
   *  checked and emptied if so. */
  function cancel(id: string): void {
    const s = state.get(id)
    if (!s) return
    if (s.timer) clearTimeout(s.timer)
    s.timer = null
    s.again = s.inFlight
    if (s.inFlight) { s.sent = s.out; s.recheck = true }
    if (!s.inFlight) state.delete(id)
  }

  return {
    /** a local edit: remember when, send it after the typing pause */
    edited(id: string): void {
      editedAt.set(id, now())
      editCount.set(id, (editCount.get(id) ?? 0) + 1)
      const s = st(id)
      if (s.timer) clearTimeout(s.timer)
      s.timer = setTimeout(() => void fire(id), DRAFT_PUT_DEBOUNCE_MS)
    },
    /** an edit not yet stored on the server */
    pending(id: string): boolean {
      return state.has(id)
    },
    /** how many local edits so far: tells whether one happened since an earlier look */
    edits(id: string): number {
      return editCount.get(id) ?? 0
    },
    lastEditAt(id: string): number {
      return editedAt.get(id) ?? 0
    },
    /** back online: a failed PUT goes now instead of at its retry tick.
     *  keepalive: the page is going away (pagehide) — the request outlives it */
    flush(keepalive = false): void {
      for (const [id, s] of state) {
        if (s.inFlight) continue
        if (s.timer) clearTimeout(s.timer)
        void fire(id, keepalive)
      }
    },
    cancel,
    /** another window of this browser holds the newer edit and uploads it: nothing of
     *  this window's goes up, and a read asked before now is older than that text */
    superseded(id: string): void {
      editCount.set(id, (editCount.get(id) ?? 0) + 1)
      cancel(id)
    },
    /** test seam */
    reset(): void {
      for (const s of state.values()) if (s.timer) clearTimeout(s.timer)
      state.clear()
      editedAt.clear()
      editCount.clear()
    },
  }
}
