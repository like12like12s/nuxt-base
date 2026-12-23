// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { IME_TAIL_MS, boxHeight, enterAction, joinDrafts, type EnterKey, type ImeMark } from '../src/composer'
import { composerKeys } from '../src/useComposer'

const none: ImeMark = { composing: false, endedAt: Number.NEGATIVE_INFINITY }
const key = (over: Partial<EnterKey> = {}): EnterKey => ({
  key: 'Enter', isComposing: false, keyCode: 13, timeStamp: 10_000, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...over,
})

describe('boxHeight', () => {
  it('the content decides while it fits the cap (touch: 44 + 5 × 24 = 164)', () => {
    expect(boxHeight(44, 164)).toBe(44)
    expect(boxHeight(44 + 4 * 24, 164)).toBe(140)
    expect(boxHeight(164, 164)).toBe(164)
  })
  it('at the cap the box stops: the rest scrolls inside', () => {
    expect(boxHeight(164 + 1, 164)).toBe(164)
    expect(boxHeight(400, 164)).toBe(164)
  })
  it('the compact row has its own cap (28 + 5 × 16 = 108)', () => {
    expect(boxHeight(108 + 16, 108)).toBe(108)
  })
  it('a reported overflow is added, but never past the cap', () => {
    expect(boxHeight(92, 164, 1)).toBe(93)
    expect(boxHeight(164, 164, 24)).toBe(164)
    expect(boxHeight(92, 164, -5)).toBe(92)
  })
  it('no cap declared (max-height none → NaN, or 0): the content decides alone', () => {
    expect(boxHeight(300, Number.NaN)).toBe(300)
    expect(boxHeight(300, 0)).toBe(300)
    expect(boxHeight(300, Number.NaN, 1)).toBe(301)
  })
})

describe('enterAction', () => {
  it('fine pointer: Enter sends', () => {
    expect(enterAction(key(), none, false)).toBe('send')
  })
  it('fine pointer: a modifier key makes it a plain newline', () => {
    for (const m of ['shiftKey', 'ctrlKey', 'metaKey', 'altKey'] as const) {
      expect(enterAction(key({ [m]: true }), none, false), m).toBe('default')
    }
  })
  it('coarse pointer (phone / tablet): Enter is a newline — the send button sends', () => {
    expect(enterAction(key(), none, true)).toBe('default')
    expect(enterAction(key({ shiftKey: true }), none, true)).toBe('default')
  })
  it('an IME commit never sends, whatever the pointer: composing flag, keyCode 229, both', () => {
    for (const coarse of [false, true]) {
      expect(enterAction(key({ isComposing: true }), none, coarse), `isComposing coarse=${coarse}`).toBe('ime')
      expect(enterAction(key({ keyCode: 229 }), none, coarse), `229 coarse=${coarse}`).toBe('ime')
      expect(enterAction(key({ keyCode: 229, isComposing: true }), none, coarse), `both coarse=${coarse}`).toBe('ime')
      expect(enterAction(key(), { composing: true, endedAt: Number.NEGATIVE_INFINITY }, coarse), `between start and end coarse=${coarse}`).toBe('ime')
    }
  })
  it('Safari hands the commit key over AFTER compositionend: an Enter stamped at or just after the end is still the IME', () => {
    const ended = { composing: false, endedAt: 5_000 }
    expect(enterAction(key({ timeStamp: 4_990 }), ended, false), 'the key was pressed just before the end event').toBe('ime')
    expect(enterAction(key({ timeStamp: 5_000 }), ended, false)).toBe('ime')
    expect(enterAction(key({ timeStamp: 5_000 + IME_TAIL_MS }), ended, false), 'the last stamp inside the window').toBe('ime')
  })
  it('...and the user`s own next Enter, past the window, is answered', () => {
    const ended = { composing: false, endedAt: 5_000 }
    expect(enterAction(key({ timeStamp: 5_000 + IME_TAIL_MS + 1 }), ended, false), 'fine: sends').toBe('send')
    expect(enterAction(key({ timeStamp: 5_000 + IME_TAIL_MS + 1 }), ended, true), 'coarse: newline').toBe('default')
  })
  it('a composition that never happened does not block anything', () => {
    expect(enterAction(key({ timeStamp: 0 }), none, false)).toBe('send')
  })
  it('any other key is left to the browser', () => {
    expect(enterAction(key({ key: 'a' }), none, false)).toBe('default')
    expect(enterAction(key({ key: 'Process', keyCode: 229 }), none, false)).toBe('ime')
  })
})

// the '/' menu's intercept runs only for keys that are not an IME's
describe('composerKeys intercept', () => {
  const key = (o: Partial<KeyboardEvent>) => ({ key: 'Enter', isComposing: false, keyCode: 13, timeStamp: 1000, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {}, ...o }) as unknown as KeyboardEvent
  it('a plain Enter: the menu takes it and nothing is sent', () => {
    let sent = 0
    const keys = composerKeys(() => { sent++ }, () => false, () => true)
    keys.keydown(key({}))
    expect(sent).toBe(0)
  })
  it("Safari's late commit Enter (after compositionend, not composing) never reaches the menu or sends", () => {
    let seen = 0
    let sent = 0
    const keys = composerKeys(() => { sent++ }, () => false, () => { seen++; return true })
    keys.compositionstart()
    keys.compositionend()
    keys.keydown(key({ timeStamp: performance.now() }))
    keys.keydown(key({ keyCode: 229, timeStamp: performance.now() + 10_000 }))
    expect(seen).toBe(0)
    expect(sent).toBe(0)
  })
  it('the menu passes (false) → Enter sends as before', () => {
    let sent = 0
    const keys = composerKeys(() => { sent++ }, () => false, () => false)
    keys.keydown(key({ timeStamp: performance.now() + 10_000 }))
    expect(sent).toBe(1)
  })
})

describe('joinDrafts', () => {
  it('keeps the order, adds nothing for a blank, never doubles the same text', () => {
    expect(joinDrafts('first', 'second')).toBe('first\nsecond')
    expect(joinDrafts('first \n', ' second ')).toBe('first\n second ')
    expect(joinDrafts('first', '  ')).toBe('first')
    expect(joinDrafts('', 'second')).toBe('second')
    expect(joinDrafts('sent', 'sent ')).toBe('sent ')
  })
})
