// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { devClass, deviceOs, isIosStandalone, type StandaloneEnv } from '../src/standalone'

// Real UA × touch combos.
const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15'
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0.7444.77 Mobile/15E148 Safari/604.1'
const IPAD_MOBILE_UA = 'Mozilla/5.0 (iPad; CPU OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1'
const WINDOWS_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36'

const env = (o: Partial<StandaloneEnv> & { ua: string }): StandaloneEnv => ({ displayStandalone: false, platform: '', maxTouchPoints: 0, ...o })

describe('device class — navigator.standalone alone never means iOS', () => {
  it('Mac Safari "Add to Dock" app: navigator.standalone TRUE, touch 0 → mac_standalone, NO iOS strip', () => {
    const e = env({ ua: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 0, navStandalone: true, displayStandalone: true })
    expect(deviceOs(e)).toBe('macos')
    expect(isIosStandalone(e)).toBe(false)
    expect(devClass(e)).toBe('mac_standalone')
  })
  it('Mac Dock app reporting only display-mode → mac_standalone', () => {
    expect(devClass(env({ ua: MAC_SAFARI, platform: 'MacIntel', displayStandalone: true }))).toBe('mac_standalone')
  })
  it('iPad home-screen app with the desktop (Mac) UA + touch 5 → ios_standalone', () => {
    const e = env({ ua: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 5, navStandalone: true, displayStandalone: true })
    expect(deviceOs(e)).toBe('ios')
    expect(isIosStandalone(e)).toBe(true)
    expect(devClass(e)).toBe('ios_standalone')
  })
  it('iPad desktop-mode Safari TAB (Mac UA + touch, not installed) → ios_browser', () => {
    expect(devClass(env({ ua: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 5 }))).toBe('ios_browser')
  })
  it('iPad with the mobile UA, installed → ios_standalone', () => {
    expect(devClass(env({ ua: IPAD_MOBILE_UA, platform: 'iPad', maxTouchPoints: 5, navStandalone: true }))).toBe('ios_standalone')
  })
  it('iPhone home-screen app → ios_standalone; a Safari tab → ios_browser', () => {
    expect(devClass(env({ ua: IPHONE_SAFARI, platform: 'iPhone', maxTouchPoints: 5, navStandalone: true, displayStandalone: true }))).toBe('ios_standalone')
    expect(devClass(env({ ua: IPHONE_SAFARI, platform: 'iPhone', maxTouchPoints: 5, navStandalone: false }))).toBe('ios_browser')
  })
  it('iPhone Chrome tab (CriOS, "like Mac OS X" in the UA) → ios_browser, never macOS', () => {
    const e = env({ ua: IPHONE_CHROME, platform: 'iPhone', maxTouchPoints: 5 })
    expect(deviceOs(e)).toBe('ios')
    expect(devClass(e)).toBe('ios_browser')
  })
  it('Mac Chrome tab and a Mac Chrome installed PWA (touch 0)', () => {
    expect(devClass(env({ ua: MAC_CHROME, platform: 'MacIntel' }))).toBe('mac_browser')
    expect(devClass(env({ ua: MAC_CHROME, platform: 'MacIntel', displayStandalone: true }))).toBe('mac_standalone')
  })
  it('a touch-screen Mac-UA with ONE touch point stays macOS (only >1 means iPad)', () => {
    expect(deviceOs(env({ ua: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 1 }))).toBe('macos')
  })
  it('Windows / Android are neither', () => {
    expect(devClass(env({ ua: WINDOWS_CHROME, platform: 'Win32' }))).toBe('browser')
    expect(devClass(env({ ua: ANDROID_CHROME, platform: 'Linux armv8l', maxTouchPoints: 5, displayStandalone: true }))).toBe('other_standalone')
    expect(isIosStandalone(env({ ua: ANDROID_CHROME, maxTouchPoints: 5, displayStandalone: true }))).toBe(false)
  })
})
