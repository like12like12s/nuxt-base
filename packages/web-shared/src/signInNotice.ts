// "Session expired, sign in again": the one answer of an app behind SSO to a 401 on its own API. It floats over the page
// (nothing moves) and never reloads by itself, so unsent text stays until the user chooses to go.
export interface SignInNoticeOptions {
  /** The app's address behind SSO, `https://app.example.com`. Opened anywhere else (direct IP), the button goes there. */
  origin: string
  message?: string
  action?: string
  close?: string
}

const ID = 'app-sign-in-notice'
// Closed by the user: stays away until the next page load, or every poll of an app with some open routes would bring it back.
let closed = false

/** Where the button leads: a page load is what starts the login, on the address that has one. */
export function signInUrl(origin: string, here: Pick<Location, 'pathname' | 'search' | 'hash'> = location): string {
  return `${origin.replace(/\/+$/, '')}${here.pathname}${here.search}${here.hash}`
}

/** Call on every 401; a second call while it is shown does nothing. */
export function showSignInNotice(options: SignInNoticeOptions): void {
  if (typeof document === 'undefined' || closed || document.getElementById(ID)) return
  const box = document.createElement('div')
  box.id = ID
  box.setAttribute('role', 'alert')
  box.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(1rem + env(safe-area-inset-bottom,0px));z-index:2147483000;'
    + 'display:flex;align-items:center;gap:.75rem;box-sizing:border-box;max-width:calc(100vw - 2rem);padding:.5rem .5rem .5rem 1rem;'
    + 'border:1px solid rgb(63 63 70);border-radius:.75rem;background:rgb(24 24 27);color:rgb(244 244 245);'
    + 'font-size:.875rem;line-height:1.25rem;box-shadow:0 10px 30px rgb(0 0 0 / .5)'
  const text = document.createElement('span')
  text.textContent = options.message ?? 'Session expired'
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = options.action ?? 'Sign in again'
  button.style.cssText = 'flex:none;min-height:2.75rem;padding:0 1rem;border:0;border-radius:.5rem;background:rgb(244 244 245);color:rgb(24 24 27);font:inherit;font-weight:500;cursor:pointer'
  button.addEventListener('click', () => {
    // assign() to the same address with a #hash would only scroll
    if (location.origin === new URL(options.origin).origin) location.reload()
    else location.assign(signInUrl(options.origin))
  })
  const close = document.createElement('button')
  close.type = 'button'
  close.setAttribute('aria-label', options.close ?? 'Close')
  close.title = options.close ?? 'Close'
  close.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>'
  close.style.cssText = 'flex:none;display:grid;place-items:center;width:2.75rem;height:2.75rem;margin-left:-.5rem;padding:0;border:0;background:none;color:rgb(161 161 170);cursor:pointer'
  close.addEventListener('click', () => { closed = true; hideSignInNotice() })
  box.append(text, button, close)
  document.body.append(box)
}

/** Takes it away, e.g. when a request that got the 401 succeeds again. */
export function hideSignInNotice(): void {
  if (typeof document !== 'undefined') document.getElementById(ID)?.remove()
}
