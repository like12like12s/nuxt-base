// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hideSignInNotice, showSignInNotice, signInUrl } from '../src/signInNotice'

const notices = () => document.querySelectorAll('[role=alert]')
afterEach(() => { hideSignInNotice(); vi.restoreAllMocks() })

describe('sign-in notice', () => {
  it('shows once however many requests fail, floats, and goes away', () => {
    showSignInNotice({ origin: 'https://app.example.com' })
    showSignInNotice({ origin: 'https://app.example.com' })
    expect(notices()).toHaveLength(1)
    expect((notices()[0] as HTMLElement).style.position).toBe('fixed')
    hideSignInNotice()
    expect(notices()).toHaveLength(0)
  })
  it('never leaves the page before the click, then reloads on the app address', () => {
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => {})
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => {})
    showSignInNotice({ origin: location.origin })
    expect(reload).not.toHaveBeenCalled()
    document.querySelector('button')!.click()
    expect(reload).toHaveBeenCalledOnce()
    expect(assign).not.toHaveBeenCalled()
  })
  it('opened by direct address, the button goes to the address behind SSO', () => {
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => {})
    showSignInNotice({ origin: 'https://app.example.com/' })
    document.querySelector('button')!.click()
    expect(assign.mock.calls[0]![0]).toMatch(/^https:\/\/app\.example\.com\//)
    expect(signInUrl('https://app.example.com/', { pathname: '/a', search: '?b=1', hash: '#c' })).toBe('https://app.example.com/a?b=1#c')
  })
  // last: "closed" lasts for the life of the page
  it('closed by the user, it does not come back with the next 401', () => {
    showSignInNotice({ origin: 'https://app.example.com' })
    document.querySelector<HTMLButtonElement>('[aria-label=Close]')!.click()
    showSignInNotice({ origin: 'https://app.example.com' })
    expect(notices()).toHaveLength(0)
  })
})
