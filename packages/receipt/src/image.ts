import { decode } from 'fast-png';

/** One byte per pixel, 0 = black and 255 = white. */
export interface GrayImage {
  width: number;
  height: number;
  pixels: Uint8Array;
}

/** Printable width in dots: 58 mm paper prints 384 dots, 80 mm prints 576. */
export const PAPER_DOTS = { 58: 384, 80: 576 } as const;
export type PaperWidth = keyof typeof PAPER_DOTS;

/**
 * Reads a PNG (what the screen capture produces) into grayscale. Transparent pixels count as white paper,
 * so a receipt captured with a transparent background still prints black text on white.
 */
export function decodePngToGray(png: Uint8Array): GrayImage {
  const img = decode(png);
  const { width, height, channels, data, depth } = img;
  const max = depth === 16 ? 65535 : 255;
  const pixels = new Uint8Array(width * height);

  for (let i = 0; i < width * height; i++) {
    const o = i * channels;
    let luma: number;
    let alpha = 1;
    if (channels >= 3) {
      luma = 0.299 * data[o]! + 0.587 * data[o + 1]! + 0.114 * data[o + 2]!;
      if (channels === 4) alpha = data[o + 3]! / max;
    } else {
      luma = data[o]!;
      if (channels === 2) alpha = data[o + 1]! / max;
    }
    luma = (luma / max) * 255;
    pixels[i] = Math.round(luma * alpha + 255 * (1 - alpha));
  }
  return { width, height, pixels };
}

/** Box-filter resize to an exact width, keeping the shape. Averaging keeps thin Bangla strokes from vanishing. */
export function scaleToWidth(img: GrayImage, targetWidth: number): GrayImage {
  if (img.width === targetWidth) return img;
  const scale = targetWidth / img.width;
  const targetHeight = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8Array(targetWidth * targetHeight);

  for (let y = 0; y < targetHeight; y++) {
    const y0 = Math.floor(y / scale);
    const y1 = Math.max(y0 + 1, Math.min(img.height, Math.ceil((y + 1) / scale)));
    for (let x = 0; x < targetWidth; x++) {
      const x0 = Math.floor(x / scale);
      const x1 = Math.max(x0 + 1, Math.min(img.width, Math.ceil((x + 1) / scale)));
      let sum = 0;
      let n = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          sum += img.pixels[sy * img.width + sx]!;
          n++;
        }
      }
      out[y * targetWidth + x] = Math.round(sum / n);
    }
  }
  return { width: targetWidth, height: targetHeight, pixels: out };
}
