// Compares two screenshots for parity-shots.mjs. pixelmatch's threshold 0.1 tolerates a whole palette redraw
// (Tailwind 3 → 4 amber-400 251,191,36 → 255,185,0 counts as 0 changed pixels), so the exact comparison is the
// proof and the tolerant number only says how much of it is more than a tint (t7092).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import pixelmatch from 'pixelmatch'
import { PNG } from 'pngjs'

// Never rounds a real change down to 0.
const pct = (n, total) => n ? Math.max(0.001, +(100 * n / total).toFixed(3)) : 0

/** @param {PNG} A @param {PNG} B  Pixels are compared in the area both images cover; `same` also needs equal sizes. */
export function diffImages(A, B) {
  const w = Math.min(A.width, B.width), h = Math.min(A.height, B.height), total = w * h
  const crop = (p) => { const o = new PNG({ width: w, height: h }); PNG.bitblt(p, o, 0, 0, w, h, 0, 0); return o.data }
  const a = crop(A), b = crop(B)
  const pairs = new Map()
  let exactPx = 0, maxDelta = 0
  for (let i = 0; i < a.length; i += 4) {
    let delta = 0
    for (let c = 0; c < 4; c++) delta = Math.max(delta, Math.abs(a[i + c] - b[i + c]))
    if (!delta) continue
    exactPx++
    if (delta > maxDelta) maxDelta = delta
    const key = `${a[i]},${a[i + 1]},${a[i + 2]} > ${b[i]},${b[i + 1]},${b[i + 2]}`
    pairs.set(key, (pairs.get(key) ?? 0) + 1)
  }
  const image = new PNG({ width: w, height: h })
  const changedPx = pixelmatch(a, b, undefined, w, h, { threshold: 0.1 })
  pixelmatch(a, b, image.data, w, h, { threshold: 0, includeAA: true })
  return {
    row: {
      same: exactPx === 0 && A.width === B.width && A.height === B.height,
      before: `${A.width}x${A.height}`, after: `${B.width}x${B.height}`, widthDelta: B.width - A.width, heightDelta: B.height - A.height,
      exactPx, exactPct: pct(exactPx, total), maxDelta, changedPct: pct(changedPx, total),
    },
    // The commonest colour pairs: a palette shift is a few pairs with many pixels, moved text is many pairs with few.
    topPairs: [...pairs].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([pair, px]) => ({ pair, px })),
    image,
  }
}

/** Every PNG of either directory gets a result: a page shot on one side only, or an unreadable file, is never `same`. */
export function diffDirs(beforeDir, afterDir) {
  const files = [...new Set([...readdirSync(beforeDir), ...readdirSync(afterDir)])].filter((f) => f.endsWith('.png')).sort()
  return files.map((file) => {
    const [a, b] = [join(beforeDir, file), join(afterDir, file)]
    if (!existsSync(a) || !existsSync(b)) return { row: { file, same: false, note: `missing in ${existsSync(a) ? 'after' : 'before'}` } }
    try {
      const { row, topPairs, image } = diffImages(PNG.sync.read(readFileSync(a)), PNG.sync.read(readFileSync(b)))
      return { row: { file, ...row }, topPairs, image }
    } catch (e) { return { row: { file, same: false, note: `not compared: ${e.message}` } } }
  })
}
