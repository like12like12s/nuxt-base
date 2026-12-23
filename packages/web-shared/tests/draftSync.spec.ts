// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DRAFT_PUT_DEBOUNCE_MS, DRAFT_RETRY_MS, DRAFT_TYPING_GUARD_MS, createDraftUploader, openDraftWindows, shouldApplyRemoteDraft, type DraftWindowMsg, type RemoteDraftCheck,
} from '../src/draftSync'

const base: RemoteDraftCheck = { focused: false, lastLocalEditAt: 0, pending: false, local: 'old', remote: 'new', now: 10_000 }

describe('shouldApplyRemoteDraft', () => {
  it('takes the remote text when this device is not typing in that chat', () => {
    expect(shouldApplyRemoteDraft(base)).toBe(true)
    // focused but idle past the guard: the other device's edit shows here
    expect(shouldApplyRemoteDraft({ ...base, focused: true, lastLocalEditAt: base.now - DRAFT_TYPING_GUARD_MS })).toBe(true)
    // typed recently but the composer lost focus (sent elsewhere, switched chat)
    expect(shouldApplyRemoteDraft({ ...base, focused: false, lastLocalEditAt: base.now - 10 })).toBe(true)
    // a send on the other device clears it here too
    expect(shouldApplyRemoteDraft({ ...base, remote: '' })).toBe(true)
  })

  it('keeps the local text while the user is typing here (focused + edited < 1.5 s)', () => {
    expect(shouldApplyRemoteDraft({ ...base, focused: true, lastLocalEditAt: base.now - DRAFT_TYPING_GUARD_MS + 1 })).toBe(false)
  })

  it('keeps the local text while a local edit is not on the server yet', () => {
    expect(shouldApplyRemoteDraft({ ...base, pending: true })).toBe(false)
  })

  it('the same text is no change', () => {
    expect(shouldApplyRemoteDraft({ ...base, remote: 'old' })).toBe(false)
  })
})

const noGet = async (): Promise<never> => { throw new Error('not expected') }

describe('createDraftUploader', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('one PUT per typing burst, with the latest text, after the pause', async () => {
    let text = ''
    const put = vi.fn(async () => undefined)
    const up = createDraftUploader(() => text, { put, get: noGet })
    for (const t of ['h', 'he', 'hel', 'hello']) { text = t; up.edited('s1'); await vi.advanceTimersByTimeAsync(200) }
    expect(put).not.toHaveBeenCalled()
    expect(up.pending('s1')).toBe(true)
    await vi.advanceTimersByTimeAsync(DRAFT_PUT_DEBOUNCE_MS)
    expect(put).toHaveBeenCalledTimes(1)
    expect(put).toHaveBeenCalledWith('s1', 'hello', false)
    expect(up.pending('s1')).toBe(false)
  })

  it('a failed PUT stays pending and is tried again; flush sends it at once', async () => {
    const put = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const up = createDraftUploader(() => 'x', { put, get: noGet })
    up.edited('s1')
    await vi.advanceTimersByTimeAsync(DRAFT_PUT_DEBOUNCE_MS)
    expect(put).toHaveBeenCalledTimes(1)
    expect(up.pending('s1')).toBe(true) // a remote draft must not overwrite the unsent local one
    up.flush()
    await vi.advanceTimersByTimeAsync(0)
    expect(put).toHaveBeenCalledTimes(2)
    expect(up.pending('s1')).toBe(false)
    await vi.advanceTimersByTimeAsync(DRAFT_RETRY_MS * 2)
    expect(put).toHaveBeenCalledTimes(2)
  })

  it('typing while a PUT is out sends the newer text right after it', async () => {
    let text = 'a'
    let release: () => void = () => {}
    const put = vi.fn().mockImplementationOnce(() => new Promise<void>((r) => { release = r })).mockResolvedValue(undefined)
    const up = createDraftUploader(() => text, { put, get: noGet })
    up.edited('s1')
    await vi.advanceTimersByTimeAsync(DRAFT_PUT_DEBOUNCE_MS)
    text = 'ab'
    up.edited('s1')
    await vi.advanceTimersByTimeAsync(DRAFT_PUT_DEBOUNCE_MS) // fires while the first is in flight
    expect(put).toHaveBeenCalledTimes(1)
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(put).toHaveBeenCalledTimes(2)
    expect(put).toHaveBeenLastCalledWith('s1', 'ab', false)
  })
})

describe('a send overtakes an upload that is still out', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  /** an upload of 'sent text' is out, then the send empties the box */
  async function overtaken(serverText: string) {
    let text = 'sent text'
    let end: { ok: () => void; fail: () => void } = { ok() {}, fail() {} }
    const put = vi.fn((_id: string, _text: string): Promise<unknown> => Promise.resolve({ at: 400 }))
    put.mockImplementationOnce(() => new Promise((ok, no) => { end = { ok: () => ok({ at: 300 }), fail: () => no(new Error('offline')) } }))
    const get = vi.fn(async () => ({ text: serverText }))
    const settled = vi.fn()
    const stored = vi.fn()
    const up = createDraftUploader(() => text, { put, get, settled, stored })
    up.edited('s1')
    await vi.advanceTimersByTimeAsync(DRAFT_PUT_DEBOUNCE_MS)
    text = ''
    up.cancel('s1')
    const type = (t: string) => { text = t; up.edited('s1') }
    return { up, put, get, settled, stored, end, type }
  }

  it.each(['ok', 'fail'] as const)('the sent text it left on the server is emptied (upload: %s), then the chat reads once', async (how) => {
    const u = await overtaken('sent text')
    u.end[how]()
    await vi.advanceTimersByTimeAsync(DRAFT_RETRY_MS * 2)
    expect(u.put.mock.calls.map((c) => c[1])).toEqual(['sent text', ''])
    expect(u.settled.mock.calls).toEqual([['s1']])
    expect(u.stored).toHaveBeenLastCalledWith('s1', 400)
    expect(u.up.pending('s1')).toBe(false)
  })

  it('what another device wrote since is left alone', async () => {
    const u = await overtaken('next, from the phone')
    u.end.ok()
    await vi.advanceTimersByTimeAsync(DRAFT_RETRY_MS * 2)
    expect(u.put).toHaveBeenCalledTimes(1)
    expect(u.settled).toHaveBeenCalledTimes(1)
  })

  it('text typed after the send is what goes up', async () => {
    const u = await overtaken('sent text')
    u.type('the next message')
    u.end.ok()
    await vi.advanceTimersByTimeAsync(DRAFT_RETRY_MS * 2)
    expect(u.put.mock.calls.at(-1)![1]).toBe('the next message')
    expect(u.get).not.toHaveBeenCalled()
  })

  it.each(['get', 'put'] as const)('a cleanup that fails once (%s) still empties the sent text at the retry', async (which) => {
    const u = await overtaken('sent text')
    u[which].mockRejectedValueOnce(new Error('offline'))
    u.end.ok()
    await vi.advanceTimersByTimeAsync(0)
    expect(u.up.pending('s1')).toBe(true)
    expect(u.settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(DRAFT_RETRY_MS)
    expect(u.get).toHaveBeenCalledTimes(2)
    expect(u.put.mock.calls.at(-1)![1]).toBe('')
    expect(u.settled).toHaveBeenCalledTimes(1)
  })

  it('text typed while the server copy is being read goes up with that answer, whoever wrote there', async () => {
    const u = await overtaken('')
    let answer: (v: { text: string }) => void = () => {}
    u.get.mockImplementationOnce(() => new Promise((ok) => { answer = ok }))
    u.end.ok()
    await vi.advanceTimersByTimeAsync(0)
    u.type('the next message')
    answer({ text: 'from the phone' })
    await vi.advanceTimersByTimeAsync(0)
    expect(u.put.mock.calls.map((c) => c[1])).toEqual(['sent text', 'the next message'])
  })

  it('an ordinary upload asks for no extra read, and only a numeric stamp is passed on', async () => {
    const put = vi.fn().mockResolvedValueOnce({ at: 7 }).mockResolvedValue({ at: 'soon' })
    const settled = vi.fn()
    const stored = vi.fn()
    const up = createDraftUploader(() => 'x', { put, get: noGet, settled, stored })
    for (let i = 0; i < 2; i++) { up.edited('s1'); await vi.advanceTimersByTimeAsync(DRAFT_PUT_DEBOUNCE_MS) }
    expect(put).toHaveBeenCalledTimes(2)
    expect(stored.mock.calls).toEqual([['s1', 7]])
    expect(settled).not.toHaveBeenCalled()
    up.reset()
    expect(up.edits('s1')).toBe(0)
  })

  it('superseded by another window: the waiting upload is dropped and counts as an edit', async () => {
    const put = vi.fn(async () => undefined)
    const up = createDraftUploader(() => 'mine', { put, get: noGet })
    up.edited('s1')
    const { superseded } = up
    superseded('s1')
    await vi.advanceTimersByTimeAsync(DRAFT_RETRY_MS)
    expect(put).not.toHaveBeenCalled()
    expect(up.edits('s1')).toBe(2)
  })
})

describe('openDraftWindows', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('talks on the channel of its prefix, ignores junk, and close stops it', () => {
    const made: Array<{ name: string; onmessage: ((e: { data: unknown }) => void) | null; sent: unknown[]; closed: boolean }> = []
    vi.stubGlobal('BroadcastChannel', class {
      onmessage = null
      sent: unknown[] = []
      closed = false
      constructor(public name: string) { made.push(this) }
      postMessage(m: unknown) { this.sent.push(m) }
      close() { this.closed = true }
    })
    const got: DraftWindowMsg[] = []
    const w = openDraftWindows((m) => got.push(m), { prefix: 'zz' })
    openDraftWindows(() => {})
    expect(made.map((c) => c.name)).toEqual(['zz-draft', 'app-draft'])
    const good: DraftWindowMsg[] = [{ type: 'edit', id: 's1', text: 'a', order: 1 }, { type: 'stored', id: 's1', at: 5 }, { type: 'sent', id: 's1' }]
    for (const data of [null, 'x', { type: 'sent' }, { type: 'edit', id: 's1' }, { type: 'stored', id: 's1' }, { type: 'sent', id: 's1', at: 'x' }, { type: 'other', id: 's1' }, ...good]) made[0]!.onmessage!({ data })
    expect(got).toEqual(good)
    w.post(good[2]!)
    expect(made[0]!.sent).toEqual([good[2]])
    w.close()
    expect(made[0]!.closed).toBe(true)
    expect(() => w.post(good[2]!)).not.toThrow()
  })

  it('a browser without BroadcastChannel: nothing is shared, nothing throws', () => {
    vi.stubGlobal('BroadcastChannel', undefined)
    const w = openDraftWindows(() => {})
    expect(() => { w.post({ type: 'sent', id: 's1' }); w.close() }).not.toThrow()
  })
})
