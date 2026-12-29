// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { DEFAULT_HOP_HEADER, PROXY_SECRET_HEADER, authBridgeFromEnv, createAuthBridge } from '../../server/kit/auth-bridge'

// The /api proxy of this UI is the only way a browser reaches the API. What it lets through decides who the API
// believes: identity headers count only when the request came from the forward-auth proxy (its TCP peer AND the hop
// secret only the proxy holds), and then — only then — the secret the API expects is added.
// See server/routes/api/[...path].ts.
const SECRET = 'bridge-secret-for-tests-0123456789'
const HOP = 'hop-secret-for-tests-0123456789ab'
const PROXY = '192.0.2.10'
const ENV = { AUTH_BRIDGE_TRUSTED_PROXIES: PROXY, AUTH_PROXY_SECRET: SECRET, AUTH_BRIDGE_HOP_SECRET: HOP }
const identity = () => ({ 'x-authentik-username': 'alice', 'x-authentik-uid': 'uid-alice', 'x-authentik-groups': 'app-admins', accept: 'application/json' })
// What the proxy itself sends: the identity plus its hop secret.
const viaProxy = <T extends Record<string, string | string[]>>(headers: T): T & Record<string, string> => ({ ...headers, [DEFAULT_HOP_HEADER]: HOP })

describe('auth bridge', () => {
  const bridge = createAuthBridge({ trustedProxies: [PROXY, '198.51.100.0/24'], secret: SECRET, hopSecret: HOP })

  it('from the forward-auth proxy: the identity is passed on, the secret is added, the hop secret is removed', () => {
    const headers: Record<string, string> = viaProxy(identity())
    expect(bridge(headers, PROXY)).toBe(true)
    expect(headers).toEqual({ ...identity(), [PROXY_SECRET_HEADER]: SECRET })
    expect(bridge(viaProxy(identity()), '::ffff:198.51.100.77')).toBe(true) // a CIDR range, an IPv4 peer on a dual-stack socket
  })

  it('from anyone else: identity headers, a guessed (or even the right) secret and hop secret never reach the API', () => {
    for (const peer of ['203.0.113.5', '127.0.0.1', undefined, '']) {
      const headers: Record<string, string> = { ...viaProxy(identity()), [PROXY_SECRET_HEADER]: SECRET, authorization: 'Bearer kit_abc' }
      expect(bridge(headers, peer), String(peer)).toBe(false)
      expect(headers).toEqual({ accept: 'application/json', authorization: 'Bearer kit_abc' }) // a service token is the caller's own business
    }
  })

  // The peer address is a whole host: another process on the proxy's host reaches this server from the same address.
  it('from the proxy address without the hop secret (or with a wrong / repeated one): nothing is passed on', () => {
    for (const hop of [undefined, 'guess', `${HOP}x`, [HOP, HOP], `${HOP}, ${HOP}`, '']) {
      const headers: Record<string, string | string[]> = { 'remote-user': 'owner', ...identity(), [PROXY_SECRET_HEADER]: SECRET }
      if (hop !== undefined) headers[DEFAULT_HOP_HEADER] = hop
      expect(bridge(headers, PROXY), JSON.stringify(hop)).toBe(false)
      expect(headers).toEqual({ accept: 'application/json' })
    }
  })

  it('a client-sent secret is replaced, never forwarded — also through the proxy', () => {
    const headers: Record<string, string> = { ...viaProxy(identity()), [PROXY_SECRET_HEADER]: 'guess' }
    bridge(headers, PROXY)
    expect(headers[PROXY_SECRET_HEADER]).toBe(SECRET)
    const upper: Record<string, string> = { 'X-Auth-Proxy-Secret': 'guess', 'X-Authentik-Username': 'mallory', 'X-Intzone-Proxy-Secret': HOP }
    bridge(upper, '203.0.113.5')
    expect(upper).toEqual({})
  })

  it('header preset `remote`: Remote-* is passed on; the names of the other preset are removed even from the proxy', () => {
    const remote = createAuthBridge({ trustedProxies: [PROXY], secret: SECRET, hopSecret: HOP, preset: 'remote' })
    const headers: Record<string, string> = viaProxy({ 'remote-user': 'alice', 'remote-groups': 'app-admins', 'remote-email': 'a@example.com', 'x-authentik-username': 'mallory' })
    expect(remote(headers, PROXY)).toBe(true)
    expect(headers).toEqual({ 'remote-user': 'alice', 'remote-groups': 'app-admins', 'remote-email': 'a@example.com', [PROXY_SECRET_HEADER]: SECRET })
    const spoofed: Record<string, string> = viaProxy({ 'remote-user': 'mallory', 'remote-groups': 'app-admins' })
    expect(remote(spoofed, '203.0.113.5')).toBe(false)
    expect(spoofed).toEqual({})
    // and with the default preset a client cannot smuggle Remote-* through either
    const other: Record<string, string> = viaProxy({ 'remote-user': 'mallory', ...identity() })
    bridge(other, PROXY)
    expect(other).not.toHaveProperty('remote-user')
  })

  it('one identity per request: a repeated identity header, or a user name with a comma, is not passed on', () => {
    const repeated: Record<string, string> = viaProxy({ 'x-authentik-username': 'alice, bob', accept: 'application/json' })
    expect(bridge(repeated, PROXY, ['X-Authentik-Username', 'alice', 'X-Authentik-Username', 'bob', 'Accept', 'application/json'])).toBe(false)
    expect(repeated).toEqual({ accept: 'application/json' })
    const comma: Record<string, string> = viaProxy({ 'x-authentik-username': 'alice, bob' })
    expect(bridge(comma, PROXY)).toBe(false)
    expect(comma).toEqual({})
  })

  it('needs ALL three settings: with one missing nothing is passed on (fail closed), and it says so', () => {
    const partial = [
      { AUTH_BRIDGE_TRUSTED_PROXIES: PROXY, AUTH_PROXY_SECRET: SECRET },
      { AUTH_BRIDGE_TRUSTED_PROXIES: PROXY, AUTH_BRIDGE_HOP_SECRET: HOP },
      { AUTH_PROXY_SECRET: SECRET, AUTH_BRIDGE_HOP_SECRET: HOP },
      { AUTH_BRIDGE_TRUSTED_PROXIES: PROXY },
      {},
    ]
    for (const env of partial) {
      const said: string[] = []
      const off = authBridgeFromEnv(env, (message) => said.push(message))
      const headers: Record<string, string> = { ...viaProxy(identity()), [PROXY_SECRET_HEADER]: SECRET }
      expect(off(headers, PROXY)).toBe(false)
      expect(headers).toEqual({ accept: 'application/json' })
      expect(said.length).toBe(Object.keys(env).length ? 1 : 0)
      expect(said.join('\n')).not.toContain(HOP)
    }
  })

  it('a setting that cannot be used turns the bridge off instead of trusting something else', () => {
    const bad = [
      { ...ENV, AUTH_BRIDGE_TRUSTED_PROXIES: 'proxy.internal' },
      { ...ENV, AUTH_BRIDGE_TRUSTED_PROXIES: `${PROXY}/` }, // an empty prefix is not /0
      { ...ENV, AUTH_PROXY_SECRET: 'short' },
      { ...ENV, AUTH_BRIDGE_HOP_SECRET: 'short' },
      { ...ENV, AUTH_BRIDGE_HOP_SECRET: SECRET }, // the proxy must not hold the API's secret
      { ...ENV, AUTH_BRIDGE_HOP_HEADER: 'remote-user' },
      { ...ENV, AUTH_HEADER_PRESET: 'nope' },
    ]
    for (const env of bad) {
      const said: string[] = []
      const off = authBridgeFromEnv(env, (message) => said.push(message))
      const headers: Record<string, string> = viaProxy(identity())
      expect(off(headers, PROXY)).toBe(false)
      expect(headers).toEqual({ accept: 'application/json' })
      expect(said.join('\n')).toMatch(/^auth bridge: off — /)
      expect(said.join('\n')).not.toContain(SECRET)
      expect(said.join('\n')).not.toContain(HOP)
    }
  })

  // Off after a config error: what the configuration named as hop / identity headers is still removed, so neither the
  // proxy's hop secret nor a client's copy of a custom identity header reaches the API.
  it('turned off by a bad setting, it still removes the hop header and custom identity headers it was given', () => {
    const cases: [Record<string, string>, Record<string, string>][] = [
      [{ ...ENV, AUTH_PROXY_SECRET: 'short', AUTH_BRIDGE_HOP_HEADER: 'x-proxy-hop' }, { 'x-proxy-hop': HOP }],
      [{ ...ENV, AUTH_BRIDGE_HOP_HEADER: 'X_Proxy_Hop' }, { x_proxy_hop: HOP }], // a name the bridge refuses
      [{ ...ENV, AUTH_HEADER_PRESET: 'nope', AUTH_HEADER_USERNAME: 'x-my-user' }, { 'x-my-user': 'mallory' }],
    ]
    for (const [env, sent] of cases) {
      const said: string[] = []
      const off = authBridgeFromEnv(env, (message) => said.push(message))
      const headers: Record<string, string> = { ...sent, accept: 'application/json', authorization: 'Bearer kit_abc' }
      expect(off(headers, PROXY), JSON.stringify(env)).toBe(false)
      expect(headers).toEqual({ accept: 'application/json', authorization: 'Bearer kit_abc' })
      expect(said.join('\n')).toMatch(/^auth bridge: off — /)
      expect(said.join('\n')).not.toContain(HOP)
    }
    // a header HTTP needs on every request cannot be the hop header (it would be deleted from all traffic)
    for (const name of ['content-length', 'Transfer-Encoding', 'connection', 'accept']) {
      expect(() => createAuthBridge({ trustedProxies: [PROXY], secret: SECRET, hopSecret: HOP, hopHeader: name }), name).toThrow(/AUTH_BRIDGE_HOP_HEADER/)
    }
    // the secret pasted into the header setting is never echoed
    const said: string[] = []
    authBridgeFromEnv({ ...ENV, AUTH_BRIDGE_HOP_HEADER: `${HOP}${HOP}` }, (message) => said.push(message))
    expect(said.join('\n')).not.toContain(HOP)
    // an identity header may not be the hop header
    expect(() => createAuthBridge({ trustedProxies: [PROXY], secret: SECRET, hopSecret: HOP, hopHeader: 'x-proxy-hop', names: { username: DEFAULT_HOP_HEADER } })).toThrow(/carries the hop secret/)
  })

  it('from the environment: all three settings, the preset and a hop header of its own', () => {
    const on = authBridgeFromEnv({ ...ENV, AUTH_BRIDGE_TRUSTED_PROXIES: `${PROXY}, 198.51.100.0/24`, AUTH_HEADER_PRESET: 'remote', AUTH_BRIDGE_HOP_HEADER: 'X-Proxy-Hop' }, () => { throw new Error('nothing to report') })
    expect(on.describe()).toEqual({ active: true, trustedProxies: 2, secret: true, hopSecret: true, hopHeader: 'x-proxy-hop', headers: ['remote-user', 'remote-email', 'remote-name', 'remote-groups'] })
    const headers: Record<string, string> = { 'remote-user': 'alice', 'x-proxy-hop': HOP }
    expect(on(headers, PROXY)).toBe(true)
    expect(headers).toEqual({ 'remote-user': 'alice', [PROXY_SECRET_HEADER]: SECRET })
    expect(on(viaProxy({ 'remote-user': 'alice' }), PROXY)).toBe(false) // only the configured header counts (the default one is still removed)
  })
})
