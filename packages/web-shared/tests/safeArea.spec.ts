// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { computeSafeOverrides } from '../src/safeArea'

// iPad standalone landscape:
// innerHeight flips 970 (webview EXTENDS under the bars) ↔ 938 (already inset)
// between routes while env() reports t32/b25 in both — the regression pins the
// REAL telemetry numbers for both states, plus the iPhone and both-excluded
// shapes, so the double-padding can never come back unnoticed.

const ipad = { iw: 1408, sw: 970, sh: 1408 } // screen is portrait-locked
const iphone = { iw: 440, sw: 440, sh: 956 } // portrait, top notch 62 / home 34

describe('computeSafeOverrides', () => {
  it('iPad EXTENDED (ih 970): env insets are real — pad by them (no zero override)', () => {
    const o = computeSafeOverrides({ ...ipad, ih: 970, envTop: 32, envBottom: 25, maxSeen: 970 })
    expect(o).toEqual({ topZero: false, bottomZero: false })
  })

  it('iPad ALREADY INSET (ih 938): 970−938 = 32 = envTop — the top pad must be ZERO (the double-pad bug)', () => {
    const o = computeSafeOverrides({ ...ipad, ih: 938, envTop: 32, envBottom: 25, maxSeen: 970 })
    expect(o).toEqual({ topZero: true, bottomZero: false })
  })

  it('iPhone session (ih 894): 956−894 = 62 = envTop only — top zeroed, bottom KEEPS its 34', () => {
    const o = computeSafeOverrides({ ...iphone, ih: 894, envTop: 62, envBottom: 34, maxSeen: 956 })
    expect(o).toEqual({ topZero: true, bottomZero: false })
  })

  it('both sides already inset (ih = fullH − t − b): both zeroed', () => {
    const o = computeSafeOverrides({ ...iphone, ih: 956 - 62 - 34, envTop: 62, envBottom: 34, maxSeen: 956 })
    expect(o).toEqual({ topZero: true, bottomZero: true })
  })

  it('bottom-only inset (ih = fullH − b): bottom zeroed, top keeps env', () => {
    const o = computeSafeOverrides({ ...ipad, ih: 970 - 25, envTop: 32, envBottom: 25, maxSeen: 970 })
    expect(o).toEqual({ topZero: false, bottomZero: true })
  })

  it('a windowed app (ih far below fullH): nothing matches — env padding stands', () => {
    const o = computeSafeOverrides({ ...ipad, ih: 800, envTop: 32, envBottom: 25, maxSeen: 970 })
    expect(o).toEqual({ topZero: false, bottomZero: false })
  })

  it('no env insets at all (desktop / Chromium e2e): never touches anything', () => {
    const o = computeSafeOverrides({ ...ipad, ih: 938, envTop: 0, envBottom: 0, maxSeen: 970 })
    expect(o).toEqual({ topZero: false, bottomZero: false })
  })

  // the REAL device sequence — cold launch EXTENDED, resume
  // with an env-0 blip (env briefly reports 0 → dormant), then the inset returns
  // while the viewport is already excluded, then back to extended. The overrides
  // must end up right at every step.
  it('sequence: cold 970 → resume 938 (env-0 blip) → 938+t32 → back to 970', () => {
    const ipad = { iw: 1408, sw: 970, sh: 1408 }
    // cold launch: extended, keep env
    expect(computeSafeOverrides({ ...ipad, ih: 970, envTop: 32, envBottom: 25, maxSeen: 970 }))
      .toEqual({ topZero: false, bottomZero: false })
    // resume blip: env reports 0 — the resolver is DORMANT (no env, nothing to
    // resolve); computeSafeOverrides mirrors that by changing nothing
    expect(computeSafeOverrides({ ...ipad, ih: 938, envTop: 0, envBottom: 0, maxSeen: 970 }))
      .toEqual({ topZero: false, bottomZero: false })
    // inset returns while the viewport stays excluded: zero the top
    expect(computeSafeOverrides({ ...ipad, ih: 938, envTop: 32, envBottom: 25, maxSeen: 970 }))
      .toEqual({ topZero: true, bottomZero: false })
    // back to extended (resize after resume): overrides clear
    expect(computeSafeOverrides({ ...ipad, ih: 970, envTop: 32, envBottom: 25, maxSeen: 970 }))
      .toEqual({ topZero: false, bottomZero: false })
  })

  it('maxSeen grows with the viewport: the extended state teaches the detector fullH', () => {
    // first seen inset (938) with only the screen seed — still detected via the seed
    const first = computeSafeOverrides({ ...ipad, ih: 938, envTop: 32, envBottom: 25, maxSeen: 970 })
    expect(first.topZero).toBe(true)
  })
})
