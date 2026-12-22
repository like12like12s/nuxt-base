// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lsDel, lsGet, lsSet } from '../src/storage'

describe('storage (try/catch wrappers)', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.unstubAllGlobals() })

  it('round-trips values', () => {
    lsSet('k', 'v')
    expect(lsGet('k')).toBe('v')
    lsDel('k')
    expect(lsGet('k')).toBeNull()
  })

  it('survives localStorage throwing (Safari private mode)', () => {
    const boom = vi.fn(() => { throw new DOMException('quota') })
    vi.stubGlobal('localStorage', { setItem: boom, getItem: boom, removeItem: boom })
    expect(() => lsSet('k', 'v')).not.toThrow()
    expect(lsGet('k')).toBeNull()
    expect(() => lsDel('k')).not.toThrow()
    expect(boom).toHaveBeenCalledTimes(3)
  })
})
