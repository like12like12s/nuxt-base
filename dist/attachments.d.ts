export declare const LONG_EDGE = 2000;
export declare const JPEG_QUALITY = 0.85;
export interface Downscaled {
    blob: Blob;
    w: number;
    h: number;
}
/** target size for a w×h image so the long edge is at most `edge` (never upscales) */
export declare function fitLongEdge(w: number, h: number, edge?: number): {
    w: number;
    h: number;
};
export declare function isImageFile(f: {
    type: string;
    name?: string;
}): boolean;
/** the slice of a ClipboardEvent's DataTransfer the paste decision reads */
export interface ClipboardLike {
    items?: ArrayLike<{
        kind: string;
        type: string;
        getAsFile(): File | null;
    }> | null;
    getData?: (type: string) => string;
}
/** does this clipboard HTML show any text? (an Excel range = a <table> of
 *  cells; a browser "Copy image" = a lone <img> with no text at all) */
export declare function htmlHasText(html: string): boolean;
/** the files a paste should attach — [] lets the browser paste the text.
 *  Excel / Word / Numbers put a PICTURE of the copied range on the clipboard
 *  next to its text (TSV + HTML): the text is what the user meant, so when
 *  the clipboard carries visible text in its HTML, or tab-separated cells,
 *  the image is ignored.
 *  A Finder/Explorer file copy (filename text, no HTML) and a web "Copy image"
 *  (HTML of a bare <img>) still attach. A non-image file always attaches. */
export declare function clipboardFilesToAttach(dt: ClipboardLike | null | undefined): File[];
/** decode → draw at ≤ LONG_EDGE → JPEG. Rejects when this device cannot decode the image (heic on Chrome, tiff):
 *  attach the original bytes as a file then. `onDecodeFallback`: createImageBitmap failed and <img> is tried next */
export declare function downscale(file: Blob, { onDecodeFallback }?: {
    onDecodeFallback?: (reason: string) => void;
}): Promise<Downscaled>;
