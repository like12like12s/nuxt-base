/** Same name as the kit's runtime/auth/proxy.ts. */
export declare const SSO_HOP_HEADER = "x-auth-proxy-secret";
export declare const SSO_USER_HEADER = "remote-user";
/** Every header that must not travel on when the app itself forwards a request to another service. */
export declare const SSO_PRIVATE_HEADERS: readonly string[];
export type HeaderSource = Readonly<Record<string, string | readonly string[] | undefined>>;
/**
 * `createSsoIdentity(process.env.SSO_HOP_SECRET)` → `(req.headers) => 'alice' | null`. Header names are lower-case, as
 * node gives them. No secret, or one shorter than 32 characters = nobody is ever signed in this way.
 */
export declare function createSsoIdentity(secret: string | undefined): (headers: HeaderSource) => string | null;
