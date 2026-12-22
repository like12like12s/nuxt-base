// Live safe-area resolution. An installed iPad web app INCONSISTENTLY extends under the system bars: innerHeight flips
// 970 (extended, under the 32px status zone) <-> 938 (already inset) BETWEEN ROUTES, while env(safe-area-inset-*)
// reports t32/b25 in BOTH states. Padding by env alone pads twice whenever the viewport is already inset.
//
// Detection is GEOMETRY:
//   fullH (landscape) = min(screen.w, screen.h); portrait = max(...) — seeded per orientation, then grown to the
//   largest innerHeight actually seen.
//   excludedTop    <=> fullH - ih ~ envTop        (iPad 970-938 = 32)
//   excludedBottom <=> fullH - ih ~ envBottom
//   both           <=> fullH - ih ~ envTop + envBottom
// A side that is already excluded must get ZERO padding. Only that zero-override is ever written
// (`--<prefix>-safe-top/bottom: 0px`) and removed again, never a positive value: the app's CSS reads
// `var(--app-safe-top, env(safe-area-inset-top))`, and a test may inject a positive value to emulate an inset.
// `.<prefix>-safe-top-0` on <html> = no top inset to pad (hide a status-bar strip).
import { DEFAULT_PREFIX, type PrefixOptions } from './names.js'
import { devClass, readStandaloneEnv } from './standalone.js'

export interface SafeInputs {
  ih: number
  iw: number
  sw: number
  sh: number
  envTop: number
  envBottom: number
  /** largest innerHeight seen in THIS orientation (seed with fullH) */
  maxSeen: number
}

export interface SafeOverrides {
  /** 0 = the viewport already excludes the top inset (pad must be zero) */
  topZero: boolean
  bottomZero: boolean
}

const near = (a: number, b: number) => Math.abs(a - b) <= 2

export function computeSafeOverrides(i: SafeInputs): SafeOverrides {
  if (i.envTop <= 0 && i.envBottom <= 0) return { topZero: false, bottomZero: false }
  const fullH = Math.max(i.maxSeen, 0)
  const gap = fullH - i.ih
  const topExcluded = i.envTop > 0 && (near(gap, i.envTop) || near(gap, i.envTop + i.envBottom))
  const bottomExcluded = i.envBottom > 0 && (near(gap, i.envBottom) || near(gap, i.envTop + i.envBottom))
  return { topZero: topExcluded, bottomZero: bottomExcluded }
}

/** env() can only be read through a probe element */
export function measureEnvInsets(): { top: number; bottom: number } {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;top:-9px;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)'
  document.documentElement.appendChild(probe)
  const cs = getComputedStyle(probe)
  const out = { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 }
  probe.remove()
  return out
}

const maxSeenByOrientation = new Map<boolean, number>()

/**
 * Install the live resolution: re-measure on resize / orientationchange /
 * visualViewport resize, and on every pokeSafeArea() (call it after each navigation: the
 * flip tracks the route). Dormant unless env() reports a real inset.
 */
export function startLiveSafeArea({ prefix = DEFAULT_PREFIX }: PrefixOptions = {}): void {
  if (typeof window === 'undefined') return
  const html = document.documentElement
  const TOP = `--${prefix}-safe-top`
  const BOTTOM = `--${prefix}-safe-bottom`
  const topZeroClass = `${prefix}-safe-top-0`
  let scheduled = 0
  let settledCheck = false
  // touch the DOM only on a REAL change — rewriting the
  // same class/property is style-recalc churn for nothing
  const setClass = (on: boolean) => {
    if (on !== html.classList.contains(topZeroClass)) html.classList.toggle(topZeroClass, on)
  }
  const setVar = (name: string, zero: boolean) => {
    const cur = html.style.getPropertyValue(name)
    if (zero && cur !== '0px') html.style.setProperty(name, '0px')
    else if (!zero && cur !== '') html.style.removeProperty(name)
  }
  const apply = () => {
    scheduled = 0
    const env = measureEnvInsets()
    // a test may inject the variables to emulate an inset; a resolver-written 0-override
    // counts too (it must not read as an injection on the next pass)
    const injected =
      html.style.getPropertyValue(TOP) !== '' && html.style.getPropertyValue(TOP) !== '0px' ||
      html.style.getPropertyValue(BOTTOM) !== '' && html.style.getPropertyValue(BOTTOM) !== '0px'
    const noEnv = env.top <= 0 && env.bottom <= 0
    // a resolved ZERO top inset must HIDE a status strip: both the excluded state (env>0
    // but the viewport already inset) and the `default` status bar (env is 0 everywhere)
    if (noEnv && !injected) {
      setClass(true)
      // after a resume env() briefly reports 0
      // and the real inset can arrive seconds later WITHOUT a resize event —
      // re-check so the excluded state resolves without user action. iOS
      // standalone ONLY: every other shell has no inset, so the timers would be
      // pure churn
      if (!settledCheck && devClass(readStandaloneEnv()) === 'ios_standalone') {
        settledCheck = true
        window.setTimeout(schedule, 1000)
        window.setTimeout(schedule, 3000)
      }
      return
    }
    setClass(false)
    // dormant without a real inset: NEVER touch the properties (an injected
    // emulation stays; a browser whose env() is 0 has nothing to resolve)
    if (noEnv) return
    settledCheck = false // a real inset is back; a future blip re-arms the checks
    const landscape = window.innerWidth > window.innerHeight
    const screenFull = landscape ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height)
    const maxSeen = Math.max(maxSeenByOrientation.get(landscape) ?? screenFull, window.innerHeight)
    maxSeenByOrientation.set(landscape, maxSeen)
    const o = computeSafeOverrides({
      ih: window.innerHeight, iw: window.innerWidth, sw: screen.width, sh: screen.height,
      envTop: env.top, envBottom: env.bottom, maxSeen,
    })
    // ONLY zero-overrides are ever written/removed — a positive env value keeps
    // coming from the CSS fallback, and an injected emulation is untouched
    setVar(TOP, o.topZero)
    setClass(o.topZero)
    setVar(BOTTOM, o.bottomZero)
  }
  const schedule = () => {
    if (scheduled) window.clearTimeout(scheduled)
    scheduled = window.setTimeout(apply, 120)
  }
  window.addEventListener('resize', schedule)
  window.addEventListener('orientationchange', schedule)
  window.visualViewport?.addEventListener('resize', schedule)
  onRouteApply = schedule
  apply()
}

/** set by startLiveSafeArea */
let onRouteApply: (() => void) | null = null
/** re-measure now — call it after every navigation (router.afterEach) */
export function pokeSafeArea(): void {
  onRouteApply?.()
}
