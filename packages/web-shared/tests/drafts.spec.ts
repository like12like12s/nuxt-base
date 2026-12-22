// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { DEFAULT_DRAFT_MAX_AGE_MS, createDrafts } from '../src/drafts'

const PREFIX = 'x_draft:'
const { readDraft, writeDraft, draftsUnder, pruneDrafts, useDraftText, usePersistedState, clearPersistedState, reset } = createDrafts({ prefix: PREFIX })

beforeEach(() => {
  reset()
  localStorage.clear()
})

describe('createDrafts storage', () => {
  it('writes on change, an empty value removes the entry', () => {
    writeDraft('central', 'ครึ่งประโยค')
    expect(readDraft('central')).toBe('ครึ่งประโยค')
    writeDraft('central', '   ')
    expect(localStorage.getItem(PREFIX + 'central')).toBeNull()
  })

  it('a draft older than the max age is gone on read and on prune', () => {
    const now = 1_000_000_000_000
    writeDraft('old', 'x', now - DEFAULT_DRAFT_MAX_AGE_MS - 1)
    writeDraft('fresh', 'y', now)
    localStorage.setItem(PREFIX + 'junk', '{not json')
    localStorage.setItem('other_token', 'keep-me')
    expect(pruneDrafts(now)).toBe(2)
    expect(readDraft('fresh', now)).toBe('y')
    expect(localStorage.getItem('other_token'), 'never touches other keys').toBe('keep-me')
  })

  it('draftsUnder lists one scope only', () => {
    writeDraft('chat:s1', 'a')
    writeDraft('chat:s2', 'b')
    writeDraft('central', 'c')
    expect(draftsUnder('chat:')).toEqual({ s1: 'a', s2: 'b' })
  })

  it('storage that throws (Safari private mode) never breaks typing', () => {
    const setItem = vi.fn(() => { throw new Error('QuotaExceeded') })
    vi.stubGlobal('localStorage', { getItem: () => null, setItem, removeItem() {}, length: 0, key: () => null })
    const scope = effectScope()
    const t = scope.run(() => useDraftText('x'))!
    t.value = 'still typed'
    expect(t.value).toBe('still typed')
    expect(setItem).toHaveBeenCalled()
    scope.stop()
    vi.unstubAllGlobals()
  })
})

describe('useDraftText', () => {
  it('a new instance (= the page after a reload) starts from the stored text', () => {
    const s1 = effectScope()
    const a = s1.run(() => useDraftText('new-session:prompt'))!
    a.value = 'แก้ bug หน้า inbox'
    s1.stop()
    const s2 = effectScope()
    const b = s2.run(() => useDraftText('new-session:prompt'))!
    expect(b.value).toBe('แก้ bug หน้า inbox')
    s2.stop()
  })

  it('follows its key: each task keeps its own note, switching never erases the other', async () => {
    const key = ref('task:t1:note')
    const scope = effectScope()
    const t = scope.run(() => useDraftText(key))!
    t.value = 'note for t1'
    key.value = 'task:t2:note'
    await nextTick()
    expect(t.value).toBe('')
    t.value = 'note for t2'
    key.value = 'task:t1:note'
    await nextTick()
    expect(t.value).toBe('note for t1')
    expect(readDraft('task:t2:note')).toBe('note for t2')
    scope.stop()
  })
})

describe('usePersistedState', () => {
  it('one live object per key; persisted only while it differs from the blank state', () => {
    const a = usePersistedState('perm:r1', () => ({ denyOpen: false, reason: '' }))
    const b = usePersistedState('perm:r1', () => ({ denyOpen: false, reason: '' }))
    expect(a).toBe(b)
    a.reason = 'ไม่ใช่ไฟล์นี้'
    expect(readDraft<{ reason: string }>('perm:r1')?.reason).toBe('ไม่ใช่ไฟล์นี้')
    a.reason = ''
    expect(readDraft('perm:r1')).toBeUndefined()
    a.reason = 'x'
    clearPersistedState('perm:r1')
    expect(readDraft('perm:r1')).toBeUndefined()
    expect(usePersistedState('perm:r1', () => ({ denyOpen: false, reason: '' })).reason, 'cleared = a fresh object').toBe('')
  })
})

describe('two stores on one origin', () => {
  it('never see each other: reads, lists and prune stay inside the prefix', () => {
    const other = createDrafts({ prefix: 'y_draft:', maxAgeMs: 10 })
    writeDraft('k', 'mine', 1_000)
    other.writeDraft('k', 'theirs', 1_000)
    expect(other.pruneDrafts(2_000), 'its own max age, its own key').toBe(1)
    expect(readDraft('k', 2_000)).toBe('mine')
    expect(other.draftsUnder('', 2_000)).toEqual({})
  })
  it('an empty prefix is refused: prune would delete every key of the origin', () => {
    expect(() => createDrafts({ prefix: '' })).toThrow('prefix is required')
  })
})
