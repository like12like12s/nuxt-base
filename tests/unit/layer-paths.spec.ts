// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { isLayerPath, layerChanges } from '../../scripts/lib/layer-paths.mjs'

// Which changes make scripts/layer-app-typecheck.mjs scaffold an app and typecheck it (t3426).
describe('layer paths', () => {
  it('counts what an extending app picks up', () => {
    for (const p of ['app/components/Select.vue', 'server/api/me.get.ts', 'shared/utils/x.ts', 'modules/theme.ts', 'packages/web-shared/src/drafts.ts', 'public/favicon.svg', 'nuxt.config.ts', 'package.json', 'package-lock.json'])
      expect(isLayerPath(p), p).toBe(true)
  })
  it('ignores the kit, tests, playground, docs and nested look-alikes', () => {
    for (const p of ['kit/runtime/ui/x.vue', 'tests/unit/a.spec.ts', 'playground/nuxt.config.ts', 'README.md', '.memory/docs/x.md', 'kit/tests/fixtures/app/x.vue', 'appendix/x.ts', 'packages/web-shared/tests/a.spec.ts'])
      expect(isLayerPath(p), p).toBe(false)
  })
  it('dedupes and sorts', () => {
    expect(layerChanges(['nuxt.config.ts', 'README.md', 'app/a.vue', 'app/a.vue'])).toEqual(['app/a.vue', 'nuxt.config.ts'])
  })
})
