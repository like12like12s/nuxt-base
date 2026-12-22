import { describe, expect, it } from 'vitest'
import { composerKeys, createDrafts, downscaleImage, installKeyboardInset } from '#imports'
import * as pkg from '../../packages/web-shared/src/index'

// The layer hands out the package's own functions, never copies.
describe('web-shared through the layer', () => {
  it('auto-imports are the package exports', () => {
    expect(composerKeys).toBe(pkg.composerKeys)
    expect(createDrafts).toBe(pkg.createDrafts)
    expect(downscaleImage).toBe(pkg.downscale)
    expect(installKeyboardInset).toBe(pkg.installKeyboardInset)
  })
})
