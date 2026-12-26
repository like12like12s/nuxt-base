export interface SignInNoticeOptions {
    /** The app's address behind SSO, `https://app.example.com`. Opened anywhere else (direct IP), the button goes there. */
    origin: string;
    message?: string;
    action?: string;
    close?: string;
}
/** Where the button leads: a page load is what starts the login, on the address that has one. */
export declare function signInUrl(origin: string, here?: Pick<Location, 'pathname' | 'search' | 'hash'>): string;
/** Call on every 401; a second call while it is shown does nothing. */
export declare function showSignInNotice(options: SignInNoticeOptions): void;
/** Takes it away, e.g. when a request that got the 401 succeeds again. */
export declare function hideSignInNotice(): void;
