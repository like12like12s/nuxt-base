// Server side (any runtime, no node imports): who a request is, when the app sits behind a forward-auth proxy.
//
// The proxy strips `Remote-*` and the hop header from every client request, asks the identity provider, then sets
// `Remote-User` and adds the hop secret on the way to the app. The app's port can also be reached directly, where
// anyone can type `Remote-User`: it is believed only together with the secret. Scripts keep the app's own token, this
// is an extra way in, never a replacement for that check.
//
// Cross-site requests are stopped at the proxy (it gives an identity to the app's own origin only).
/** Same name as the kit's runtime/auth/proxy.ts. */
export const SSO_HOP_HEADER = 'x-auth-proxy-secret'
export const SSO_USER_HEADER = 'remote-user'
/** Every header that must not travel on when the app itself forwards a request to another service. */
export const SSO_PRIVATE_HEADERS: readonly string[] = [SSO_HOP_HEADER, SSO_USER_HEADER, 'remote-groups', 'remote-email', 'remote-name', 'cookie']

const MIN_SECRET = 32

function sameSecret(given: string, secret: string): boolean {
  // Runs over the whole secret whatever was sent, so the time says nothing about how much of a guess was right.
  let diff = given.length ^ secret.length
  for (let i = 0; i < secret.length; i++) diff |= secret.charCodeAt(i) ^ (given.charCodeAt(i) || 0)
  return diff === 0
}

export type HeaderSource = Readonly<Record<string, string | readonly string[] | undefined>>

/**
 * `createSsoIdentity(process.env.SSO_HOP_SECRET)` → `(req.headers) => 'alice' | null`. Header names are lower-case, as
 * node gives them. No secret, or one shorter than 32 characters = nobody is ever signed in this way.
 */
export function createSsoIdentity(secret: string | undefined): (headers: HeaderSource) => string | null {
  const expected = secret?.trim() ?? ''
  if (expected.length < MIN_SECRET) return () => null
  return (headers) => {
    const hop = headers[SSO_HOP_HEADER]
    if (typeof hop !== 'string' || !sameSecret(hop, expected)) return null
    const user = headers[SSO_USER_HEADER]
    if (typeof user !== 'string') return null
    const name = user.trim()
    // A header sent twice arrives joined with a comma: two answers to "who is this" is no answer.
    return name && !name.includes(',') ? name : null
  }
}
