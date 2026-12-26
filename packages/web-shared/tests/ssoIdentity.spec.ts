import { describe, expect, it } from 'vitest'
import { createSsoIdentity, SSO_HOP_HEADER } from '../src/ssoIdentity'

const secret = 'a1'.repeat(32)
const who = createSsoIdentity(secret)
const via = (user?: string | string[], hop: string | string[] | undefined = secret) => ({ [SSO_HOP_HEADER]: hop, 'remote-user': user })

describe('createSsoIdentity', () => {
  it('names the user the proxy vouches for', () => {
    expect(who(via(' alice '))).toBe('alice')
  })
  it('believes nobody without the exact secret', () => {
    for (const hop of ['', secret.slice(1), `${secret}x`, `b${secret.slice(1)}`, [secret, secret]]) expect(who(via('alice', hop))).toBeNull()
    expect(who({ 'remote-user': 'alice' })).toBeNull()
  })
  it('a request through the proxy without a signed-in user is nobody', () => {
    for (const user of [undefined, '', '  ', 'alice, bob', ['alice']]) expect(who(via(user))).toBeNull()
  })
  it('stays shut when the secret is missing or too short, whatever is sent', () => {
    for (const s of [undefined, '', ' ', 'short']) expect(createSsoIdentity(s)({ [SSO_HOP_HEADER]: s, 'remote-user': 'alice' })).toBeNull()
  })
})
