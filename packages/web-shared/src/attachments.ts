// Files into a composer: what a paste should attach, and an on-device downscale so a phone photo goes from ~5 MB to a
// few hundred KB before it leaves the device. The upload itself is the app's.

export const LONG_EDGE = 2000
export const JPEG_QUALITY = 0.85

export interface Downscaled {
  blob: Blob
  w: number
  h: number
}

/** target size for a w×h image so the long edge is at most `edge` (never upscales) */
export function fitLongEdge(w: number, h: number, edge = LONG_EDGE): { w: number; h: number } {
  const long = Math.max(w, h)
  if (!long || long <= edge) return { w, h }
  const k = edge / long
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

export function isImageFile(f: { type: string; name?: string }): boolean {
  // an svg is image/* but must go as a plain FILE: the canvas would rasterize it and lose
  // the original bytes
  if (f.type) return f.type.startsWith('image/') && f.type !== 'image/svg+xml'
  // some pickers hand over an empty type — trust the extension then
  return /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp)$/i.test(f.name ?? '')
}

/** the slice of a ClipboardEvent's DataTransfer the paste decision reads */
export interface ClipboardLike {
  items?: ArrayLike<{ kind: string; type: string; getAsFile(): File | null }> | null
  getData?: (type: string) => string
}

/** does this clipboard HTML show any text? (an Excel range = a <table> of
 *  cells; a browser "Copy image" = a lone <img> with no text at all) */
export function htmlHasText(html: string): boolean {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(style|script|head|title|xml)\b[\s\S]*?<\/\1\s*>/gi, '')
    // a quoted attribute may hold '>' (alt="a>b") — it must not end the tag
    .replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, '')
    .replace(/&nbsp;|&#160;/gi, ' ')
  return /\S/.test(text)
}

/** the files a paste should attach — [] lets the browser paste the text.
 *  Excel / Word / Numbers put a PICTURE of the copied range on the clipboard
 *  next to its text (TSV + HTML): the text is what the user meant, so when
 *  the clipboard carries visible text in its HTML, or tab-separated cells,
 *  the image is ignored.
 *  A Finder/Explorer file copy (filename text, no HTML) and a web "Copy image"
 *  (HTML of a bare <img>) still attach. A non-image file always attaches. */
export function clipboardFilesToAttach(dt: ClipboardLike | null | undefined): File[] {
  const files = Array.from(dt?.items ?? [])
    .filter((it) => it.kind === 'file' && it.type && it.type !== 'text/plain')
    .map((it) => it.getAsFile())
    .filter((f): f is File => Boolean(f))
  if (!files.length) return []
  const read = (type: string) => { try { return dt?.getData?.(type) ?? '' } catch { return '' } }
  const plain = read('text/plain')
  // TSV (a tab in the text) counts even with no HTML — some app clipboards
  // (iOS, Numbers) may hand over only text + picture; a filename or an image
  // URL never carries a tab
  const textWins = files.every((f) => isImageFile(f)) && /\S/.test(plain) && (plain.includes('\t') || htmlHasText(read('text/html')))
  return textWins ? [] : files
}

async function decode(file: Blob, onDecodeFallback?: (reason: string) => void): Promise<{ src: CanvasImageSource; w: number; h: number; close: () => void }> {
  // createImageBitmap honours EXIF orientation (iOS photos come out upright)
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
      return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() }
    } catch (e) {
      onDecodeFallback?.(String((e as Error)?.message ?? e))
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}

/** decode → draw at ≤ LONG_EDGE → JPEG. Rejects when this device cannot decode the image (heic on Chrome, tiff):
 *  attach the original bytes as a file then. `onDecodeFallback`: createImageBitmap failed and <img> is tried next */
export async function downscale(file: Blob, { onDecodeFallback }: { onDecodeFallback?: (reason: string) => void } = {}): Promise<Downscaled> {
  const img = await decode(file, onDecodeFallback)
  try {
    const { w, h } = fitLongEdge(img.w, img.h)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no 2d context')
    // JPEG has no alpha — transparent PNG pixels would turn black
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img.src, 0, 0, w, h)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', JPEG_QUALITY))
    if (!blob) throw new Error('encode failed')
    return { blob, w, h }
  } finally {
    img.close()
  }
}
