import { describe, it, expect, vi } from 'vitest'
import { toAuthUser, useAuth, useToast, useAppConfig } from '#imports'

describe('useAuth (hook point, disabled by default)', () => {
  it('is ready immediately and anonymous when disabled', async () => {
    const a = useAuth()
    expect(a.enabled).toBe(false)
    expect(a.ready).toBe(true)
    expect(a.user).toBeNull()
    await a.load()
    expect(a.isAuthenticated).toBe(false)
  })
})

describe('useToast', () => {
  it('shows then clears a message', () => {
    vi.useFakeTimers()
    const t = useToast()
    t.show('hi', 100)
    expect(t.message).toBe('hi')
    vi.advanceTimersByTime(150)
    expect(t.message).toBe('')
    vi.useRealTimers()
  })
  it('a newer message from another component keeps its full time', () => {
    vi.useFakeTimers()
    useToast().show('first', 100)
    vi.advanceTimersByTime(80)
    const other = useToast()
    other.show('second', 100)
    vi.advanceTimersByTime(80)
    expect(other.message).toBe('second')
    vi.advanceTimersByTime(30)
    expect(other.message).toBe('')
    vi.useRealTimers()
  })
  it('an action stays longer, is held on request, closes the toast when run and goes with the next message', () => {
    vi.useFakeTimers()
    const t = useToast()
    const run = vi.fn()
    t.show('Moved', { action: { label: 'Undo', run } })
    vi.advanceTimersByTime(5000)
    expect(t.action?.label).toBe('Undo')
    t.action!.hold(true)
    vi.advanceTimersByTime(60_000)
    expect(t.message).toBe('Moved')
    t.action!.hold(false)
    t.action!.run()
    expect(run).toHaveBeenCalledOnce()
    expect([t.message, t.action]).toEqual(['', null])
    t.show('Moved', { action: { label: 'Undo', run } })
    t.show('Saved')
    expect(t.action).toBeNull()
    vi.advanceTimersByTime(2600)
    expect(t.message).toBe('')
    vi.useRealTimers()
  })
})

describe('app.config defaults', () => {
  it('exposes nuxtBase site/auth defaults merged with the playground overrides', () => {
    const c = useAppConfig().nuxtBase
    expect(c.site.name).toBe('nuxt-base playground')
    expect(c.auth.meEndpoint).toBe('/api/_me')
  })
})

describe('toAuthUser (what /me answers -> the user)', () => {
  it('reads the layer\'s own shape', () => {
    expect(toAuthUser({ id: 'u1', name: 'Alice', email: 'a@example.com', groups: ['staff'] })).toEqual({ id: 'u1', name: 'Alice', email: 'a@example.com', groups: ['staff'] })
  })
  it('reads the kit API envelope: { data: { subject, name, email, roles } }', () => {
    expect(toAuthUser({ data: { subject: 'uid-1', name: 'Alice', email: null, roles: ['editor'], kind: 'user' } })).toEqual({ id: 'uid-1', name: 'Alice', roles: ['editor'] })
    expect(toAuthUser({ data: { subject: 'service:9', name: null, roles: [] } })).toEqual({ id: 'service:9', name: 'service:9', roles: [] })
  })
  it('nothing usable = anonymous', () => {
    for (const body of [null, undefined, '', {}, { data: null }, { data: {} }, { name: 'no id' }, 204]) expect(toAuthUser(body)).toBeNull()
  })
})
