// ONE composer draft per chat, shared live by every device of the user. Local typing still lands in the local drafts
// (localStorage, instant + offline) and goes to the server ~700 ms after typing stops; the server pushes it to the other
// devices that have the chat open (never back to this one). A remote draft replaces the local text unless this device is
// mid-typing in that chat: then the local text stays and its own next upload wins (newest write wins — no merge, no
// conflict banner). The transport is the app's: `put` below, and its own live channel for the receiving side.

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

type PutState = { timer: ReturnType<typeof setTimeout> | null; inFlight: boolean; again: boolean }

/**
 * The upload side: one debounced PUT per chat, the latest text only. `read`
 * gives the text to send at fire time (the store's current draft), so a burst
 * of keystrokes costs one request.
 */
export function createDraftUploader(read: (id: string) => string, deps: { put: DraftPut; now?: () => number }) {
  const { put } = deps
  const now = deps.now ?? Date.now
  const state = new Map<string, PutState>()
  const editedAt = new Map<string, number>()

  const st = (id: string): PutState => {
    let s = state.get(id)
    if (!s) { s = { timer: null, inFlight: false, again: false }; state.set(id, s) }
    return s
  }

  async function fire(id: string, keepalive = false): Promise<void> {
    const s = st(id)
    s.timer = null
    if (s.inFlight) { s.again = true; return }
    s.inFlight = true
    let ok = false
    try {
      await put(id, read(id), keepalive)
      ok = true
    } catch {
      ok = false
    } finally {
      s.inFlight = false
    }
    // typed again while the PUT was out: send the newer text now (it is the one in force)
    if (s.again) { s.again = false; void fire(id); return }
    if (!ok) { s.timer = setTimeout(() => void fire(id), DRAFT_RETRY_MS); return }
    if (!s.timer) state.delete(id)
  }

  return {
    /** a local edit: remember when, send it after the typing pause */
    edited(id: string): void {
      editedAt.set(id, now())
      const s = st(id)
      if (s.timer) clearTimeout(s.timer)
      s.timer = setTimeout(() => void fire(id), DRAFT_PUT_DEBOUNCE_MS)
    },
    /** an edit not yet stored on the server */
    pending(id: string): boolean {
      return state.has(id)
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
    /** the local edit no longer needs uploading (a send clears the draft server-side) */
    cancel(id: string): void {
      const s = state.get(id)
      if (!s) return
      if (s.timer) clearTimeout(s.timer)
      s.timer = null
      s.again = false
      if (!s.inFlight) state.delete(id)
    },
    /** test seam */
    reset(): void {
      for (const s of state.values()) if (s.timer) clearTimeout(s.timer)
      state.clear()
      editedAt.clear()
    },
  }
}
