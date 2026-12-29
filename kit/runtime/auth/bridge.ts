// DO NOT EDIT — locked file from the nuxt-base kit (runtime/auth/bridge.ts). Its hash is recorded in .scaffold.json;
// `scaffold check` reports local edits and `scaffold update` overwrites them. Change it in the kit instead.
//
// The hop between the forward-auth proxy and the API, in a fullstack app: browser -> proxy -> UI server -> API.
// The API believes identity headers only together with the shared secret (`x-auth-proxy-secret`) — but the UI server
// is what the proxy talks to, and many forward-auth proxies add identity headers and no secret. So the UI server's
// /api proxy carries the bridge. For every request it forwards to the API:
//   1. whatever the client sent under an identity header name or as the secret is REMOVED — always, first
//   2. only when the request's TCP peer is the configured forward-auth proxy (AUTH_BRIDGE_TRUSTED_PROXIES) AND it
//      carries the proxy's own hop secret (AUTH_BRIDGE_HOP_SECRET in the header AUTH_BRIDGE_HOP_HEADER, default
//      `x-intzone-proxy-secret`) are the identity headers the proxy set passed on, and the secret (AUTH_PROXY_SECRET)
//      added. The hop secret is removed from every request, so it never reaches the API.
// The peer address alone is not enough: it names a whole host, and every other process on the proxy's host (or a
// container sharing its network) can call this server directly with forged identity headers. The hop secret is what
// only the proxy holds — the proxy strips any client copy and adds its own (IntZone: `int upstream-header`).
// So the secret reaches the API exactly when the request provably came through the proxy. All three settings are
// needed; with any missing nothing is ever passed on (fail closed) and the API sees an anonymous request, or the
// caller's own `Authorization: Bearer` service token, which is never touched.
// One identity per request: when the trusted proxy's request carries an identity header twice (pass `rawHeaders` to
// see that), or a user name / uid / email with a comma in it (what a repeated header is joined into), nothing is
// passed on and no secret is added — the API answers 401 instead of reading `alice, bob` as one subject.
// Self-contained (node:crypto + node:net only): it is copied into the UI server as is.
import { createHash, timingSafeEqual } from 'node:crypto'
import { BlockList, isIP } from 'node:net'

export const PROXY_SECRET_HEADER = 'x-auth-proxy-secret'
/** Where the forward-auth proxy puts its hop secret unless AUTH_BRIDGE_HOP_HEADER names another header. */
export const DEFAULT_HOP_HEADER = 'x-intzone-proxy-secret'

export const HEADER_PRESETS: Record<string, Record<string, string>> = {
  authentik: { username: 'x-authentik-username', uid: 'x-authentik-uid', email: 'x-authentik-email', name: 'x-authentik-name', groups: 'x-authentik-groups' },
  remote: { username: 'remote-user', email: 'remote-email', name: 'remote-name', groups: 'remote-groups' },
}

export class AuthBridgeConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AuthBridgeConfigError'
  }
}

// Headers that mean something else on every request (the same list as the API's src/kit/auth/proxy.ts): naming one
// as an identity header would forward whatever any client sent in it as "who this is".
export const NEVER_IDENTITY: ReadonlySet<string> = new Set(['authorization', 'cookie', 'host', 'user-agent', 'referer', 'origin', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'forwarded', 'traceparent', 'content-type'])

export interface AuthBridgeOptions {
  /** Addresses / CIDR ranges of the forward-auth proxy as THIS server sees the TCP peer. Empty = never pass on. */
  trustedProxies?: readonly string[]
  /** The secret the API expects (AUTH_PROXY_SECRET, >= 16 characters). Empty = never pass on. */
  secret?: string
  /** The secret only the forward-auth proxy sends on its hop to this server (>= 16 characters). Empty = never pass on. */
  hopSecret?: string
  /** The header the proxy sends `hopSecret` in. Default DEFAULT_HOP_HEADER. */
  hopHeader?: string
  /** Header preset of the proxy: `authentik` (default) or `remote` — the same value the API is configured with. */
  preset?: string
  /** Single header names that differ from the preset (AUTH_HEADER_USERNAME, …). */
  names?: Partial<Record<'username' | 'uid' | 'email' | 'name' | 'groups', string>>
  /** Told when a request from the trusted proxy is not vouched for because its identity is ambiguous (header name only). */
  onAmbiguous?: (header: string) => void
}

export type RequestHeaders = Record<string, string | string[] | undefined>

export interface AuthBridge {
  /**
   * Rewrites `headers` (lower-case keys, as Node gives them) in place. Returns whether the request was vouched for.
   * `rawHeaders` (Node's `req.rawHeaders`: name, value, name, value …) lets it see an identity header that was sent
   * twice — Node joins those into one value before anyone else can tell.
   */
  (headers: RequestHeaders, peer: string | undefined, rawHeaders?: readonly string[]): boolean
  /** How it is set up — for the boot log, never a secret. */
  describe(): { active: boolean; trustedProxies: number; secret: boolean; hopSecret: boolean; hopHeader: string; headers: string[] }
}

const csv = (value: string | undefined): string[] => (value ?? '').split(',').map((part) => part.trim()).filter(Boolean)
const HEADER_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/
// Headers HTTP itself (or every client) uses: the bridge deletes the hop header from every request, so naming one of
// these would break or rewrite ordinary traffic.
const NEVER_HOP: ReadonlySet<string> = new Set(['accept', 'accept-encoding', 'accept-language', 'connection', 'content-encoding', 'content-length', 'expect', 'keep-alive', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade'])
const digest = (value: string) => createHash('sha256').update(value).digest()
// Compared through a digest: no timing tells how much of a guess was right, or its length.
const safeEqual = (a: string, b: string): boolean => timingSafeEqual(digest(a), digest(b))

function matcher(entries: readonly string[]): (address: string | undefined) => boolean {
  const list = new BlockList()
  for (const entry of entries) {
    const [address = '', ...rest] = entry.split('/')
    const prefix = rest.length ? rest.join('/') : undefined
    const family = isIP(address)
    if (!family) throw new AuthBridgeConfigError(`AUTH_BRIDGE_TRUSTED_PROXIES: "${entry}" is not an IP address or CIDR range`)
    const type = family === 4 ? 'ipv4' : 'ipv6'
    if (prefix === undefined) list.addAddress(address, type)
    else {
      // Number('') is 0, and /0 trusts every address: the prefix must be digits, and all there is after the first slash (t6199).
      const bits = /^\d+$/.test(prefix) ? Number(prefix) : -1
      if (bits < 0 || bits > (family === 4 ? 32 : 128)) throw new AuthBridgeConfigError(`AUTH_BRIDGE_TRUSTED_PROXIES: "${entry}" has an invalid prefix length`)
      list.addSubnet(address, bits, type)
    }
  }
  return (address) => {
    if (!address) return false
    // An IPv4 peer on a dual-stack socket shows up as ::ffff:a.b.c.d
    const plain = address.startsWith('::ffff:') && isIP(address.slice(7)) === 4 ? address.slice(7) : address
    const family = isIP(plain)
    return family !== 0 && list.check(plain, family === 4 ? 'ipv4' : 'ipv6')
  }
}

export function createAuthBridge(options: AuthBridgeOptions = {}): AuthBridge {
  const preset = (options.preset?.trim() || 'authentik').toLowerCase()
  if (!Object.hasOwn(HEADER_PRESETS, preset)) throw new AuthBridgeConfigError(`AUTH_HEADER_PRESET: "${options.preset}" is not a preset (${Object.keys(HEADER_PRESETS).join(', ')})`)
  const names: Record<string, string> = { ...HEADER_PRESETS[preset] }
  for (const [part, given] of Object.entries(options.names ?? {})) {
    const name = given?.trim().toLowerCase()
    if (!name) continue
    if (!HEADER_NAME.test(name) || NEVER_IDENTITY.has(name) || name === PROXY_SECRET_HEADER) throw new AuthBridgeConfigError(`AUTH_HEADER_${part.toUpperCase()}: "${given}" cannot be used as an identity header`)
    names[part] = name
  }
  const passOn = new Set(Object.values(names))
  // Removed from every request, trusted or not, unless it is one of the names the proxy is configured to use: the
  // names of every preset — a client must not be able to reach the API with ANY of them.
  const known = new Set([...Object.values(HEADER_PRESETS).flatMap((set) => Object.values(set)), ...passOn])

  const hopHeader = options.hopHeader?.trim().toLowerCase() || DEFAULT_HOP_HEADER
  // The value is not echoed: an operator who swapped two settings would otherwise print the secret into the log.
  if (!HEADER_NAME.test(hopHeader) || NEVER_IDENTITY.has(hopHeader) || NEVER_HOP.has(hopHeader) || hopHeader === PROXY_SECRET_HEADER || known.has(hopHeader)) throw new AuthBridgeConfigError('AUTH_BRIDGE_HOP_HEADER cannot carry the hop secret (a plain header name: letters, digits, dashes; not an identity, secret or HTTP header)')
  // Both names are removed from every request: a hop secret never travels on to the API.
  const hopHeaders = new Set([hopHeader, DEFAULT_HOP_HEADER])
  for (const name of passOn) if (hopHeaders.has(name)) throw new AuthBridgeConfigError(`AUTH_HEADER_*: "${name}" carries the hop secret, not an identity`)

  const entries = [...(options.trustedProxies ?? [])].map((entry) => entry.trim()).filter(Boolean)
  const secret = options.secret?.trim() ?? ''
  if (secret && secret.length < 16) throw new AuthBridgeConfigError('AUTH_PROXY_SECRET must be at least 16 characters')
  const hopSecret = options.hopSecret?.trim() ?? ''
  if (hopSecret && hopSecret.length < 16) throw new AuthBridgeConfigError('AUTH_BRIDGE_HOP_SECRET must be at least 16 characters')
  if (hopSecret && hopSecret === secret) throw new AuthBridgeConfigError('AUTH_BRIDGE_HOP_SECRET must differ from AUTH_PROXY_SECRET (the proxy must not hold the secret the API trusts)')
  const fromProxy = entries.length ? matcher(entries) : () => false
  const active = entries.length > 0 && secret.length > 0 && hopSecret.length > 0

  // The parts that say WHO it is: one value each, and never a comma (a repeated header is joined with one).
  const subjectParts = new Set([names.username, names.uid, names.email].filter((name): name is string => !!name))
  const ambiguous = (headers: RequestHeaders, rawHeaders: readonly string[] | undefined): string | null => {
    const seen = new Map<string, number>()
    for (let i = 0; i < (rawHeaders?.length ?? 0); i += 2) {
      const name = rawHeaders![i]!.toLowerCase()
      if (passOn.has(name)) seen.set(name, (seen.get(name) ?? 0) + 1)
    }
    for (const [header, value] of Object.entries(headers)) {
      const name = header.toLowerCase()
      if (!passOn.has(name) || value === undefined) continue
      if (Array.isArray(value) || (seen.get(name) ?? 0) > 1) return name
      if (subjectParts.has(name) && value.includes(',')) return name
    }
    return null
  }

  // Exactly one value, equal to the hop secret. A repeated header arrives joined (or as a list) and never matches.
  const carriesHopSecret = (headers: RequestHeaders): boolean => {
    const values = Object.entries(headers).filter(([header]) => header.toLowerCase() === hopHeader).map(([, value]) => value)
    return values.length === 1 && typeof values[0] === 'string' && safeEqual(values[0], hopSecret)
  }

  const bridge = ((headers: RequestHeaders, peer: string | undefined, rawHeaders?: readonly string[]): boolean => {
    let trusted = active && fromProxy(peer) && carriesHopSecret(headers)
    if (trusted) {
      const header = ambiguous(headers, rawHeaders)
      if (header) {
        trusted = false // strip everything below, vouch for nothing
        options.onAmbiguous?.(header)
      }
    }
    for (const header of Object.keys(headers)) {
      const name = header.toLowerCase()
      if (name === PROXY_SECRET_HEADER || hopHeaders.has(name)) delete headers[header]
      else if (known.has(name) && !(trusted && passOn.has(name))) delete headers[header]
    }
    if (trusted) headers[PROXY_SECRET_HEADER] = secret
    return trusted
  }) as AuthBridge
  bridge.describe = () => ({ active, trustedProxies: entries.length, secret: secret.length > 0, hopSecret: hopSecret.length > 0, hopHeader, headers: [...passOn] })
  return bridge
}

/**
 * The bridge from the UI server's environment: AUTH_BRIDGE_TRUSTED_PROXIES, AUTH_PROXY_SECRET, AUTH_BRIDGE_HOP_SECRET,
 * AUTH_BRIDGE_HOP_HEADER, AUTH_HEADER_PRESET and
 * AUTH_HEADER_USERNAME / _UID / _EMAIL / _NAME / _GROUPS. A setting that cannot be used does not stop the UI from
 * serving pages: the bridge then passes nothing on (every identity header and the secret are still removed), and says
 * so once through `report`.
 */
export function authBridgeFromEnv(env: Record<string, string | undefined> = process.env, report: (message: string) => void = (message) => console.error(message)): AuthBridge {
  const options: AuthBridgeOptions = {
    onAmbiguous: (header) => report(`auth bridge: the request from the forward-auth proxy carries ${header} more than once (or with a comma in it) — its identity is not passed on to the API`),
    trustedProxies: csv(env.AUTH_BRIDGE_TRUSTED_PROXIES),
    secret: env.AUTH_PROXY_SECRET,
    hopSecret: env.AUTH_BRIDGE_HOP_SECRET,
    hopHeader: env.AUTH_BRIDGE_HOP_HEADER,
    preset: env.AUTH_HEADER_PRESET,
    names: { username: env.AUTH_HEADER_USERNAME, uid: env.AUTH_HEADER_UID, email: env.AUTH_HEADER_EMAIL, name: env.AUTH_HEADER_NAME, groups: env.AUTH_HEADER_GROUPS },
  }
  try {
    const bridge = createAuthBridge(options)
    const { active, trustedProxies, secret, hopSecret } = bridge.describe()
    const set = [trustedProxies > 0 && 'AUTH_BRIDGE_TRUSTED_PROXIES', secret && 'AUTH_PROXY_SECRET', hopSecret && 'AUTH_BRIDGE_HOP_SECRET'].filter(Boolean)
    if (!active && set.length) report(`auth bridge: off — it needs ALL of AUTH_BRIDGE_TRUSTED_PROXIES, AUTH_PROXY_SECRET and AUTH_BRIDGE_HOP_SECRET (set: ${set.join(', ')}); identities from the proxy are not passed on to the API`)
    return bridge
  } catch (error) {
    report(`auth bridge: off — ${error instanceof Error ? error.message : String(error)}; identities from the proxy are not passed on to the API`)
    // Fail closed: strip everything, vouch for nothing — also the names this configuration meant to use (a hop header
    // or identity header the checks refused), else the proxy's hop secret or a client's copy of a custom identity
    // header would reach the API. Names that mean something on every request (Authorization, …) stay untouched.
    const off = createAuthBridge({})
    const extra = new Set([options.hopHeader, ...Object.values(options.names ?? {})].map((name) => name?.trim().toLowerCase() ?? '').filter((name) => name && !NEVER_IDENTITY.has(name) && !NEVER_HOP.has(name)))
    const strip = ((headers: RequestHeaders, peer: string | undefined, rawHeaders?: readonly string[]): boolean => {
      for (const header of Object.keys(headers)) if (extra.has(header.toLowerCase())) delete headers[header]
      return off(headers, peer, rawHeaders)
    }) as AuthBridge
    strip.describe = off.describe
    return strip
  }
}
