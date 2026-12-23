import { describe, expect, it } from 'vitest'
import { composerKeys, createDrafts, downscaleImage, installKeyboardInset } from '#imports'
import * as pkg from '@like12like12s/web-shared'
import * as source from '../../packages/web-shared/src/index'

// The layer hands out the package's own functions, never copies.
describe('web-shared through the layer', () => {
  it('the package name resolves to the repo source, not an installed copy', () => {
    expect(pkg.createDrafts).toBe(source.createDrafts)
  })
  it('auto-imports are the package exports', () => {
    expect(composerKeys).toBe(pkg.composerKeys)
    expect(createDrafts).toBe(pkg.createDrafts)
    expect(downscaleImage).toBe(pkg.downscale)
    expect(installKeyboardInset).toBe(pkg.installKeyboardInset)
  })
})
