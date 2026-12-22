// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DRAFT_PUT_DEBOUNCE_MS, DRAFT_RETRY_MS, DRAFT_TYPING_GUARD_MS, createDraftUploader, shouldApplyRemoteDraft, type RemoteDraftCheck,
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

describe('createDraftUploader', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('one PUT per typing burst, with the latest text, after the pause', async () => {
    let text = ''
    const put = vi.fn(async () => undefined)
    const up = createDraftUploader(() => text, { put })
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
    const up = createDraftUploader(() => 'x', { put })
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
    const up = createDraftUploader(() => text, { put })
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
