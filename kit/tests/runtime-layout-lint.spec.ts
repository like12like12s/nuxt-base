// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { judgeContents, judgePad, judgeRow, judgeText, lines, offScale } from '../runtime/testing/layout-lint'

// The thresholds of the layout lint (runtime/testing/layout-lint.ts)
describe('judgeRow', () => {
  it('passes siblings within 1px', () => {
    expect(judgeRow('r', [{ id: 'a', top: 10, height: 36 }, { id: 'b', top: 10.5, height: 36.8 }])).toEqual([])
  })
  it('flags a 36px button beside 44px ones (height and centre)', () => {
    const v = judgeRow('hdr', [{ id: 'chip', top: 0, height: 44 }, { id: 'new', top: 4, height: 36 }])
    expect(v.map((x) => x.rule)).toEqual(['row-height'])
    const off = judgeRow('hdr', [{ id: 'chip', top: 0, height: 44 }, { id: 'new', top: 0, height: 36 }])
    expect(off.map((x) => x.rule)).toEqual(['row-height', 'row-centre'])
    expect(off[0].detail).toBe('heights chip=44 new=36')
  })
  it('flags equal heights at different centres', () => {
    expect(judgeRow('r', [{ id: 'a', top: 0, height: 32 }, { id: 'b', top: 3, height: 32 }]).map((x) => x.rule)).toEqual(['row-centre'])
  })
  it('compares only kids on the same wrapped line', () => {
    const kids = [{ id: 'a', top: 0, height: 28 }, { id: 'b', top: 0, height: 28 }, { id: 'c', top: 40, height: 36 }]
    expect(lines(kids).map((l) => l.map((k) => k.id))).toEqual([['a', 'b'], ['c']])
    expect(judgeRow('r', kids)).toEqual([])
  })
  it('a kid opted out of row-height still counts for row-centre', () => {
    const kids = [{ id: 'title', top: 0, height: 48, skip: ['row-height' as const] }, { id: 'a', top: 8, height: 32 }, { id: 'b', top: 8, height: 32 }]
    expect(judgeRow('r', kids)).toEqual([])
    kids[0].top = 6
    expect(judgeRow('r', kids).map((x) => x.rule)).toEqual(['row-centre'])
  })
})

describe('judgePad', () => {
  const pad = (top: number, right: number, bottom: number, left: number) => ({ id: 'x', kind: 'button' as const, top, right, bottom, left })
  it('passes symmetric on-scale padding (0 counts as on scale)', () => {
    expect(judgePad(pad(8, 12, 8, 12))).toEqual([])
    expect(judgePad(pad(0, 16, 0, 16))).toEqual([])
  })
  it('flags left≠right and top≠bottom beyond 1px', () => {
    expect(judgePad(pad(0, 12, 0, 10)).map((v) => v.rule)).toEqual(['pad-asym', 'pad-scale'])
    expect(judgePad(pad(4, 12, 8, 12)).map((v) => v.rule)).toEqual(['pad-asym'])
  })
  it('flags off-scale sides and names them', () => {
    const v = judgePad(pad(2, 8, 2, 8))
    expect(v.map((x) => x.rule)).toEqual(['pad-scale'])
    expect(v[0].detail).toContain('top/bottom not on the 4px scale')
  })
  it('offScale tolerates sub-pixel rounding only', () => {
    expect(offScale(12.4)).toBe(false)
    expect(offScale(11.6)).toBe(false)
    expect(offScale(10)).toBe(true)
    expect(offScale(6)).toBe(true)
  })
})

describe('judgeText', () => {
  const box = (scrollW: number, clientW: number, scrollH: number, clientH: number) => ({ id: 't', scrollW, clientW, scrollH, clientH, fontSize: 12 })
  it('passes text that fits (1px rounding allowed)', () => {
    expect(judgeText(box(101, 100, 16, 16))).toEqual([])
  })
  it('flags text wider than its box', () => {
    expect(judgeText(box(140, 100, 16, 16)).map((v) => v.rule)).toEqual(['overflow'])
  })
  it('allows a tight line-height glyph overhang but flags a wrapped second line', () => {
    expect(judgeText(box(30, 30, 12, 10))).toEqual([]) // leading-none 10px tick label
    expect(judgeText(box(80, 80, 40, 36))).toEqual([]) // a 4px overhang is within half the 12px font
    expect(judgeText(box(80, 80, 48, 36)).map((v) => v.rule)).toEqual(['overflow']) // label wrapped in an h-9 button
  })
})

describe('judgeContents', () => {
  const box = (top: number, bottom: number, parentGap = 0, touching = 0) => ({ id: 'c', top, bottom, parentGap, touching })
  it('passes a display:contents wrapper with no margin (sub-pixel allowed)', () => {
    expect(judgeContents(box(0, 0))).toEqual([])
    expect(judgeContents(box(0.5, 1))).toEqual([])
  })
  it('flags a margin the browser drops: a parent space-y-2 on a contents fieldset', () => {
    expect(judgeContents(box(0, 8, 8)).map((v) => v.rule)).toEqual(['lost-gap'])
    expect(judgeContents(box(8, 0)).map((v) => v.rule)).toEqual(['lost-gap'])
  })
  it('flags stacked kids that touch under a spacing parent', () => {
    expect(judgeContents(box(0, 0, 12, 2)).map((v) => v.rule)).toEqual(['lost-gap'])
  })
  it('passes touching kids when the parent spaces nothing, and spaced kids under a spacing parent', () => {
    expect(judgeContents(box(0, 0, 0, 3))).toEqual([]) // a row wrapper (Tooltip span, inline group) under a plain parent
    expect(judgeContents(box(0, 0, 12, 0))).toEqual([])
  })
})
