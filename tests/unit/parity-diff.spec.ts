import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs helper without types
import { diffDirs, diffImages } from '../../scripts/lib/parity-diff.mjs'

function solid(rgb: [number, number, number], width = 20, height = 10) {
  const p = new PNG({ width, height })
  for (let i = 0; i < p.data.length; i += 4) p.data.set([...rgb, 255], i)
  return p
}

describe('parity-shots diff', () => {
  it('identical images: nothing to report', () => {
    const { row, topPairs } = diffImages(solid([9, 9, 11]), solid([9, 9, 11]))
    expect(row).toMatchObject({ same: true, exactPx: 0, exactPct: 0, maxDelta: 0, changedPct: 0, heightDelta: 0 })
    expect(topPairs).toEqual([])
  })

  it.each([
    ['amber-400', [251, 191, 36], [255, 185, 0], 36],
    ['emerald-400', [52, 211, 153], [0, 212, 146], 52],
  ] as const)('the Tailwind 3 → 4 %s shift, which pixelmatch lets through, is reported', (_, v3, v4, maxDelta) => {
    const { row, topPairs } = diffImages(solid([...v3]), solid([...v4]))
    expect(row.changedPct).toBe(0)
    expect(row).toMatchObject({ exactPx: 200, exactPct: 100, maxDelta })
    expect(topPairs).toEqual([{ pair: `${v3.join(',')} > ${v4.join(',')}`, px: 200 }])
  })

  it('a one-step change in one pixel counts, and the diff image marks it', () => {
    const after = solid([9, 9, 11])
    after.data[4] = 10
    const { row, image } = diffImages(solid([9, 9, 11]), after)
    expect(row).toMatchObject({ exactPx: 1, maxDelta: 1 })
    expect([...image.data.subarray(4, 8)]).not.toEqual([...image.data.subarray(8, 12)])
  })

  it.each([['wider', 24, 10], ['taller', 20, 14]])('a page that only got %s is not the same', (_, width, height) => {
    const { row } = diffImages(solid([9, 9, 11]), solid([9, 9, 11], width, height))
    expect(row).toMatchObject({ same: false, exactPx: 0, widthDelta: width - 20, heightDelta: height - 10 })
  })

  it('counts an alpha-only change, and never rounds a change down to 0 %', () => {
    const after = solid([9, 9, 11], 1280, 900)
    after.data[3] = 254
    expect(diffImages(solid([9, 9, 11], 1280, 900), after).row).toMatchObject({ same: false, exactPx: 1, exactPct: 0.001 })
  })

  it('lists pages shot on one side only and unreadable files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nuxt-base-parity-'))
    try {
      const [a, b] = [join(dir, 'a'), join(dir, 'b')]
      const png = PNG.sync.write(solid([9, 9, 11]))
      mkdirSync(a); mkdirSync(b)
      for (const f of [join(a, 'both.png'), join(b, 'both.png'), join(a, 'old.png'), join(b, 'new.png'), join(a, 'bad.png')]) writeFileSync(f, png)
      writeFileSync(join(b, 'bad.png'), 'not a png')
      const rows = diffDirs(a, b).map((r: { row: object }) => r.row)
      expect(rows).toMatchObject([
        { file: 'bad.png', same: false, note: expect.stringContaining('not compared') },
        { file: 'both.png', same: true },
        { file: 'new.png', same: false, note: 'missing in before' },
        { file: 'old.png', same: false, note: 'missing in after' },
      ])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
