// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { LONG_EDGE, clipboardFilesToAttach, fitLongEdge, htmlHasText, isImageFile, type ClipboardLike } from '../src/attachments'

describe('downscale target', () => {
  it('caps the long edge at 2000 keeping the aspect ratio', () => {
    expect(LONG_EDGE).toBe(2000)
    expect(fitLongEdge(4032, 3024)).toEqual({ w: 2000, h: 1500 })
    expect(fitLongEdge(3024, 4032)).toEqual({ w: 1500, h: 2000 })
    expect(fitLongEdge(3000, 1500)).toEqual({ w: 2000, h: 1000 })
  })
  it('never upscales a small image', () => {
    expect(fitLongEdge(800, 600)).toEqual({ w: 800, h: 600 })
    expect(fitLongEdge(2000, 10)).toEqual({ w: 2000, h: 10 })
  })
  it('keeps extreme panoramas at least 1px tall', () => {
    expect(fitLongEdge(40000, 1)).toEqual({ w: 2000, h: 1 })
  })
})

describe('accepts images only', () => {
  it('by mime type — except svg, which must keep its original bytes', () => {
    expect(isImageFile({ type: 'image/heic' })).toBe(true)
    expect(isImageFile({ type: 'image/png' })).toBe(true)
    expect(isImageFile({ type: 'image/svg+xml' })).toBe(false)
    expect(isImageFile({ type: 'application/pdf' })).toBe(false)
  })
  it('falls back to the extension when a picker gives no type', () => {
    expect(isImageFile({ type: '', name: 'IMG_0001.HEIC' })).toBe(true)
    expect(isImageFile({ type: '', name: 'notes.txt' })).toBe(false)
  })
})

describe('paste: spreadsheet cells land as text, not as a picture ()', () => {
  const png = () => new File([new Uint8Array([1, 2, 3])], 'image.png', { type: 'image/png' })
  const clip = (data: Record<string, string>, files: File[]): ClipboardLike => ({
    items: [
      ...Object.keys(data).map((type) => ({ kind: 'string', type, getAsFile: () => null })),
      ...files.map((f) => ({ kind: 'file', type: f.type, getAsFile: () => f })),
    ],
    getData: (type) => data[type] ?? '',
  })
  const EXCEL_HTML = '<html><head><style>td{mso-number-format:General}</style></head><body><!--StartFragment--><table><tr><td>Name</td><td>Qty</td></tr><tr><td>Apple</td><td>3</td></tr></table><!--EndFragment--></body></html>'

  it('Excel/Word/Numbers (TSV + HTML table + PNG of the range) → nothing attached, the text pastes', () => {
    expect(clipboardFilesToAttach(clip({ 'text/plain': 'Name\tQty\nApple\t3\n', 'text/html': EXCEL_HTML }, [png()]))).toEqual([])
  })
  it('a browser "Copy image" (HTML of a bare <img>, no text) → the image attaches', () => {
    const f = png()
    expect(clipboardFilesToAttach(clip({ 'text/html': '<html><body><!--StartFragment--><img src="https://x/y.png"/><!--EndFragment--></body></html>' }, [f]))).toEqual([f])
    // Safari also hands the image URL as plain text — still no visible HTML text
    expect(clipboardFilesToAttach(clip({ 'text/plain': 'https://x/y.png', 'text/html': '<img src="https://x/y.png">' }, [f]))).toEqual([f])
  })
  it('a screenshot (image only) and a Finder file copy (filename text, no HTML) → attach', () => {
    const f = png()
    expect(clipboardFilesToAttach(clip({}, [f]))).toEqual([f])
    expect(clipboardFilesToAttach(clip({ 'text/plain': 'image.png' }, [f]))).toEqual([f])
  })
  it('a non-image file always attaches, even next to text', () => {
    const pdf = new File([new Uint8Array([1])], 'a.pdf', { type: 'application/pdf' })
    expect(clipboardFilesToAttach(clip({ 'text/plain': 'a.pdf', 'text/html': '<p>a.pdf</p>' }, [pdf]))).toEqual([pdf])
  })
  it('plain text only → nothing; no clipboard / getData missing or throwing → safe', () => {
    expect(clipboardFilesToAttach(clip({ 'text/plain': 'hello' }, []))).toEqual([])
    expect(clipboardFilesToAttach(null)).toEqual([])
    const f = png()
    expect(clipboardFilesToAttach({ items: [{ kind: 'file', type: 'image/png', getAsFile: () => f }] })).toEqual([f])
    expect(clipboardFilesToAttach({ items: [{ kind: 'file', type: 'image/png', getAsFile: () => f }], getData: () => { throw new Error('denied') } })).toEqual([f])
  })
  it('blank text with an HTML table still counts as an image paste (no text to land)', () => {
    const f = png()
    expect(clipboardFilesToAttach(clip({ 'text/plain': ' \n', 'text/html': EXCEL_HTML }, [f]))).toEqual([f])
  })
  it('TSV + picture with NO html (an app clipboard without HTML) → the text still wins', () => {
    expect(clipboardFilesToAttach(clip({ 'text/plain': 'Name\tQty\nApple\t3' }, [png()]))).toEqual([])
  })
  it('a ">" inside a quoted attribute does not leak as text (Copy image still attaches)', () => {
    const f = png()
    expect(htmlHasText('<img alt="a>b" src="https://x/y.png">')).toBe(false)
    expect(clipboardFilesToAttach(clip({ 'text/plain': 'https://x/y.png', 'text/html': "<img alt='x>y' src=\"https://x/y.png\">" }, [f]))).toEqual([f])
  })
  it('htmlHasText ignores tags, comments, style blocks and &nbsp;', () => {
    expect(htmlHasText(EXCEL_HTML)).toBe(true)
    expect(htmlHasText('<style>p{color:red}</style><!-- x --><img src="a"><span>&nbsp;</span>')).toBe(false)
    expect(htmlHasText('')).toBe(false)
  })
})
