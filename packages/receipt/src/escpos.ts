import type { GrayImage } from './image';

const ESC = 0x1b;
const GS = 0x1d;

export interface EscPosOptions {
  /** Pixels darker than this print as black dots. */
  threshold?: number;
  /** Blank lines fed after the receipt so the text clears the tear bar. */
  feedLines?: number;
  /** Rows per raster command. Small bands suit the tiny buffers of cheap printers. */
  bandRows?: number;
}

/** Packs a grayscale image into 1 bit per dot, leftmost dot in the top bit, 1 = black. Rows are padded to whole bytes. */
export function packRaster(img: GrayImage, threshold = 160): { bytesPerRow: number; data: Uint8Array } {
  const bytesPerRow = Math.ceil(img.width / 8);
  const data = new Uint8Array(bytesPerRow * img.height);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.pixels[y * img.width + x]! < threshold) {
        data[y * bytesPerRow + (x >> 3)]! |= 0x80 >> (x & 7);
      }
    }
  }
  return { bytesPerRow, data };
}

/**
 * The bytes for a receipt printed as a picture: initialise, then the image in bands (GS v 0), then feed.
 * Printing Bangla as graphics works on every printer, including the many with no Bangla font.
 */
export function encodeEscPos(img: GrayImage, opts: EscPosOptions = {}): Uint8Array {
  const { threshold = 160, feedLines = 4, bandRows = 64 } = opts;
  const { bytesPerRow, data } = packRaster(img, threshold);

  const parts: Uint8Array[] = [Uint8Array.of(ESC, 0x40)]; // ESC @: reset the printer

  for (let y = 0; y < img.height; y += bandRows) {
    const rows = Math.min(bandRows, img.height - y);
    // GS v 0 m xL xH yL yH: m = 0 normal density; x = bytes per row, y = rows, both little endian
    parts.push(Uint8Array.of(GS, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8, rows & 0xff, rows >> 8));
    parts.push(data.subarray(y * bytesPerRow, (y + rows) * bytesPerRow));
  }

  parts.push(Uint8Array.of(ESC, 0x64, feedLines)); // ESC d n: print and feed n lines
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/** Splits bytes into pieces for a printer with a small buffer, so a long receipt is not dropped mid-print. */
export function chunkBytes(bytes: Uint8Array, size = 512): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.subarray(i, i + size));
  return out;
}
