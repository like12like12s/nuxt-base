// Composer box rules — pure, no DOM (the DOM side is useComposer).

/** Two unsent texts in one box, in the order they were written: a blank one adds nothing,
 *  and one the box already holds is not doubled. */
export function joinDrafts(first: string, second: string): string {
  if (!first.trim()) return second
  if (!second.trim()) return first
  if (second.trim() === first.trim()) return second
  return `${first.replace(/\s+$/, '')}\n${second}`
}

/** How long after a composition ended an Enter still counts as the IME's commit key (see enterAction). */
export const IME_TAIL_MS = 100

/**
 * The height an auto-growing box takes for content that needs `want` px (scrollHeight +
 * border), under the cap its CSS declares as max-height (NaN or ≤ 0 = no cap).
 * `over` is an overflow the browser still reports once that height is set: a sub-pixel
 * line height can round the wrong way and clip a fraction of the last line, so that
 * much is added — never past the cap, where the box is meant to scroll inside.
 */
export function boxHeight(want: number, max: number, over = 0): number {
  const cap = Number.isFinite(max) && max > 0 ? max : Infinity
  return Math.min(want + Math.max(0, over), cap)
}

/** the key belongs to an IME (see enterAction for the three signs + Safari's late Enter) */
export function imeKey(ev: Pick<EnterKey, 'isComposing' | 'keyCode' | 'timeStamp'>, ime: ImeMark): boolean {
  return ime.composing || Boolean(ev.isComposing) || ev.keyCode === 229 || ev.timeStamp <= ime.endedAt + IME_TAIL_MS
}

/** 'default' = leave the key to the browser (a newline for Enter; nothing is sent) */
export type EnterAction = 'send' | 'default' | 'ime'

/** what the box knows about an IME composition in progress (compositionstart → compositionend) */
export interface ImeMark {
  composing: boolean
  /** performance.now() of the last compositionend; -Infinity when there was none */
  endedAt: number
}

/** an Enter keydown as the rule reads it */
export interface EnterKey {
  key: string
  isComposing?: boolean
  keyCode?: number
  timeStamp: number
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}

/**
 * What an Enter pressed in a composer box does.
 *
 *   fine pointer  → Enter sends; Shift/Ctrl/Meta/Alt+Enter is a newline
 *   coarse pointer (phone / tablet) → Enter is a newline, the send button sends:
 *                   the key is the keyboard's own "return" key, easy to hit while typing
 *   (both: the browser's own action — the caller only steps in for 'send')
 *   an IME's commit key → nothing: it belongs to the IME (a Thai/Japanese keyboard
 *                   committing marked text must never send a half-typed message)
 *
 * The commit key is recognised three ways: the box is between compositionstart and
 * compositionend, the event says it is composing, or it carries keyCode 229 (the
 * engines' "an input method took this key"). Safari also hands that SAME keydown
 * over AFTER compositionend, already flagged not composing — so an Enter whose own
 * time stamp lies within IME_TAIL_MS of the end of a composition is still the IME's.
 */
export function enterAction(ev: EnterKey, ime: ImeMark, coarsePointer: boolean): EnterAction {
  if (imeKey(ev, ime)) return 'ime'
  if (ev.key !== 'Enter' || coarsePointer || ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey) return 'default'
  return 'send'
}
