// Which device + shell are we in? navigator.standalone only says "installed", never "iOS": it is ALSO true in macOS
// Safari "Add to Dock" web apps, so on its own it would give a Mac the iOS status-bar layout. The OS comes from the UA
// plus touch:
//   iOS     = iPhone/iPad/iPod UA, OR a Mac UA with maxTouchPoints > 1
//             (iPadOS desktop-mode Safari reports "Macintosh"/MacIntel)
//   macOS   = a Mac UA with maxTouchPoints <= 1
export interface StandaloneEnv {
  /** navigator.standalone — true in iOS home-screen apps AND macOS Dock apps */
  navStandalone?: boolean
  /** matchMedia('(display-mode: standalone)').matches */
  displayStandalone: boolean
  ua: string
  platform: string
  maxTouchPoints: number
}

export type DeviceOs = 'ios' | 'macos' | 'other'
export type DevClass = 'ios_standalone' | 'ios_browser' | 'mac_standalone' | 'mac_browser' | 'other_standalone' | 'browser'

const isMacUa = (e: StandaloneEnv): boolean => /Macintosh|Mac OS X/.test(e.ua) || e.platform === 'MacIntel'

export function deviceOs(e: StandaloneEnv): DeviceOs {
  // "like Mac OS X" sits in every iPhone UA — check the iOS tokens first
  if (/iPad|iPhone|iPod/.test(e.ua)) return 'ios'
  if (isMacUa(e)) return e.maxTouchPoints > 1 ? 'ios' : 'macos'
  return 'other'
}

/** installed (home screen / Dock / PWA window), whatever the OS */
export function isInstalled(e: StandaloneEnv): boolean {
  return e.navStandalone === true || e.displayStandalone
}

export function isIosStandalone(e: StandaloneEnv): boolean {
  return deviceOs(e) === 'ios' && isInstalled(e)
}

export function devClass(e: StandaloneEnv): DevClass {
  const os = deviceOs(e)
  const inst = isInstalled(e)
  if (os === 'ios') return inst ? 'ios_standalone' : 'ios_browser'
  if (os === 'macos') return inst ? 'mac_standalone' : 'mac_browser'
  return inst ? 'other_standalone' : 'browser'
}

export type IosFamily = 'iphone' | 'ipad'
/** iPhone vs iPad — iPadOS desktop-mode Safari reports a Mac UA, so after
 *  deviceOs() said "ios" anything that is not an iPhone/iPod UA is an iPad. */
export function iosFamily(e: StandaloneEnv): IosFamily {
  return /iPhone|iPod/.test(e.ua) ? 'iphone' : 'ipad'
}

export function readStandaloneEnv(): StandaloneEnv {
  return {
    navStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
    displayStandalone: Boolean(window.matchMedia?.('(display-mode: standalone)').matches),
    ua: navigator.userAgent,
    platform: navigator.platform ?? '',
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
  }
}
