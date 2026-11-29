/// <reference lib="webworker" />
import { fitWithin, ssim, strategyFor, worthIt } from "./ssim";

/**
 * Prepares a file for upload (§3.3). Runs inside a Web Worker (OffscreenCanvas) so large photos never
 * freeze the UI; also usable on the main thread. Never returns something larger than the original.
 */
export interface Prepared {
  blob: Blob;
  mime: string;
  name: string;
  width?: number;
  height?: number;
  thumb?: Blob;
  originalBytes: number;
  sha256: string;
  result: "webp" | "lossless" | "original";
}

const MAX_EDGE = 2560;
const THUMB_EDGE = 480;

async function encode(bitmap: ImageBitmap, w: number, h: number, quality: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, w, h);
  return canvas.convertToBlob({ type: "image/webp", quality });
}

/** Pixels of a centred crop (≤ 512 px) of an image drawn at w×h. */
async function crop(src: ImageBitmap, w: number, h: number): Promise<{ data: Uint8ClampedArray; cw: number; ch: number }> {
  const cw = Math.min(512, w);
  const ch = Math.min(512, h);
  const canvas = new OffscreenCanvas(cw, ch);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, -Math.floor((w - cw) / 2), -Math.floor((h - ch) / 2), w, h);
  return { data: ctx.getImageData(0, 0, cw, ch).data, cw, ch };
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const webpName = (name: string) => `${name.replace(/\.[^.]+$/, "") || "image"}.webp`;

export async function prepareFile(file: File, opts: { original?: boolean } = {}): Promise<Prepared> {
  const base = { name: file.name || "file", mime: file.type || "application/octet-stream", originalBytes: file.size };
  const strategy = strategyFor(base.mime);
  let bitmap: ImageBitmap | null = null;
  if (strategy !== "asis" || base.mime === "image/gif") {
    // EXIF orientation applied; decoding drops EXIF (incl. GPS). HEIC often can't be decoded → original.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  }
  const dims = bitmap ? { width: bitmap.width, height: bitmap.height } : {};
  let thumb: Blob | undefined;
  if (bitmap) {
    const t = fitWithin(bitmap.width, bitmap.height, THUMB_EDGE);
    thumb = await encode(bitmap, t.width, t.height, 0.75).catch(() => undefined);
  }
  const keepOriginal = async (): Promise<Prepared> => {
    bitmap?.close();
    return { ...base, ...dims, blob: file, thumb, sha256: await sha256Hex(file), result: "original" };
  };
  if (!bitmap || strategy === "asis" || opts.original) return keepOriginal();

  const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_EDGE);
  let out: Blob;
  let result: Prepared["result"] = "webp";
  if (strategy === "photo") {
    out = await encode(bitmap, width, height, 0.85);
  } else {
    out = await encode(bitmap, width, height, 0.92);
    // Text must stay sharp: compare a 512 px crop of the lossy result against the source.
    const decoded = await createImageBitmap(out);
    const [a, b] = await Promise.all([crop(bitmap, width, height), crop(decoded, width, height)]);
    decoded.close();
    if (ssim(a.data, b.data, a.cw, a.ch) < 0.98) {
      out = await encode(bitmap, width, height, 1); // quality 1 = lossless WebP in Chromium
      result = "lossless";
    }
  }
  if (!worthIt(file.size, out.size)) return keepOriginal();
  bitmap.close();
  return { ...base, name: webpName(base.name), mime: "image/webp", width, height, blob: out, thumb, sha256: await sha256Hex(out), result };
}
