/**
 * Mean SSIM of two same-sized RGBA buffers on luma, using 8×8 windows (step 4). Used to decide
 * whether lossy WebP keeps screenshot text sharp (§3.3: keep lossy only if SSIM ≥ 0.98).
 */
export function ssim(a: Uint8ClampedArray, b: Uint8ClampedArray, width: number, height: number): number {
  if (a.length !== b.length || a.length !== width * height * 4) throw new Error("ssim: size mismatch");
  const luma = (p: Uint8ClampedArray) => {
    const out = new Float32Array(width * height);
    for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = 0.299 * p[i]! + 0.587 * p[i + 1]! + 0.114 * p[i + 2]!;
    return out;
  };
  const x = luma(a);
  const y = luma(b);
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  const W = 8;
  let total = 0;
  let n = 0;
  for (let top = 0; top + W <= height; top += 4) {
    for (let left = 0; left + W <= width; left += 4) {
      let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (let r = top; r < top + W; r++) {
        for (let c = left; c < left + W; c++) {
          const vx = x[r * width + c]!;
          const vy = y[r * width + c]!;
          sx += vx; sy += vy; sxx += vx * vx; syy += vy * vy; sxy += vx * vy;
        }
      }
      const N = W * W;
      const mx = sx / N, my = sy / N;
      const vx = sxx / N - mx * mx, vy = syy / N - my * my, cov = sxy / N - mx * my;
      total += ((2 * mx * my + C1) * (2 * cov + C2)) / ((mx * mx + my * my + C1) * (vx + vy + C2));
      n++;
    }
  }
  return n ? total / n : 1;
}

/** Long-edge downscale: never upscales. */
export function fitWithin(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export type PrepareStrategy = "photo" | "graphic" | "asis";
/** §3.3 table: photos → WebP q0.85; PNG screenshots/graphics → SSIM-checked WebP; GIF/SVG/documents as-is. */
export function strategyFor(mime: string): PrepareStrategy {
  if (mime === "image/png") return "graphic";
  if (["image/jpeg", "image/webp", "image/heic", "image/heif", "image/avif"].includes(mime)) return "photo";
  return "asis";
}

/** Keep the compressed version only if it saves at least 10%. */
export const worthIt = (original: number, compressed: number) => compressed <= original * 0.9;
