import type { CropRegion, TextTone } from '../types/translator';

/**
 * Pure pixel-level visual novel glyph erasure & background reconstruction.
 *
 * Strategy:
 * - For each normalized text region (ideally tight per-line `lines[].bounds`),
 *   estimate the local panel background luminance using a sliding horizontal/vertical
 *   window (high percentile for dark-on-light frosted boxes like SubaHibi;
 *   low percentile for light-on-dark boxes).
 * - Mask ONLY sharp glyph ink pixels (plus a 1-2px dilation to absorb anti-aliasing).
 * - Reconstruct masked pixels by iterative neighbor diffusion (peeling inward from
 *   untouched background pixels) so dress folds, clouds, sunset glows, hair, and
 *   translucent frosting remain intact underneath with ZERO black rectangle.
 * - Return an overlay RGBA buffer where ONLY the erased/reconstructed pixels are
 *   opaque (alpha = 255) and untouched pixels stay transparent (alpha = 0).
 */

export interface RgbaBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export function computeLuma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function detectTextToneFromPixels(
  src: RgbaBuffer,
  region: CropRegion
): TextTone {
  const { width, height, data } = src;
  const x0 = Math.max(0, Math.floor(region.x * width));
  const y0 = Math.max(0, Math.floor(region.y * height));
  const x1 = Math.min(width, Math.ceil((region.x + region.width) * width));
  const y1 = Math.min(height, Math.ceil((region.y + region.height) * height));

  if (x1 - x0 < 2 || y1 - y0 < 2) return 'dark';

  const lumas: number[] = [];
  const stepX = Math.max(1, Math.floor((x1 - x0) / 80));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 28));

  for (let y = y0; y < y1; y += stepY) {
    const rowOff = y * width;
    for (let x = x0; x < x1; x += stepX) {
      const i = (rowOff + x) * 4;
      lumas.push(computeLuma(data[i], data[i + 1], data[i + 2]));
    }
  }

  if (lumas.length === 0) return 'dark';
  lumas.sort((a, b) => a - b);
  const median = lumas[Math.floor(lumas.length * 0.5)];
  // Frosted light VN panels (like SubaHibi) have median luminance well above 115
  return median >= 115 ? 'dark' : 'light';
}

function clampPixelBounds(region: CropRegion, width: number, height: number, padPx: number) {
  const x0 = Math.max(0, Math.floor(region.x * width) - padPx);
  const y0 = Math.max(0, Math.floor(region.y * height) - padPx);
  const x1 = Math.min(width, Math.ceil((region.x + region.width) * width) + padPx);
  const y1 = Math.min(height, Math.ceil((region.y + region.height) * height) + padPx);
  return { x0, y0, x1, y1 };
}

/**
 * Generates a transparent-everywhere-else RGBA overlay containing reconstructed
 * background pixels ONLY over the original text strokes inside `regions`.
 */
export function buildErasedGlyphOverlay(
  src: RgbaBuffer,
  regions: CropRegion[],
  toneOverride?: TextTone,
  options?: {
    dilateRadius?: number;
    maxPasses?: number;
    padPx?: number;
  }
): { data: Uint8ClampedArray; erasedPixelCount: number; tone: TextTone } {
  const { width, height, data } = src;
  const out = new Uint8ClampedArray(width * height * 4);
  if (width <= 0 || height <= 0 || regions.length === 0) {
    return { data: out, erasedPixelCount: 0, tone: toneOverride || 'dark' };
  }

  const tone: TextTone = toneOverride || detectTextToneFromPixels(src, regions[0]);
  const dilateRadius = options?.dilateRadius ?? (width >= 960 ? 2 : 1);
  const maxPasses = options?.maxPasses ?? 9;
  const padPx = options?.padPx ?? (width >= 960 ? 4 : 3);

  let totalErased = 0;

  for (const rawRegion of regions) {
    if (!rawRegion || rawRegion.width <= 0.01 || rawRegion.height <= 0.01) continue;
    const { x0, y0, x1, y1 } = clampPixelBounds(rawRegion, width, height, padPx);
    const rw = x1 - x0;
    const rh = y1 - y0;
    if (rw < 4 || rh < 4) continue;

    // 1. Copy local RGB + compute luminance
    const size = rw * rh;
    const rBuf = new Float32Array(size);
    const gBuf = new Float32Array(size);
    const bBuf = new Float32Array(size);
    const lBuf = new Float32Array(size);

    for (let ly = 0; ly < rh; ly++) {
      const sy = y0 + ly;
      const srcRow = sy * width;
      const locRow = ly * rw;
      for (let lx = 0; lx < rw; lx++) {
        const si = (srcRow + x0 + lx) * 4;
        const r = data[si];
        const g = data[si + 1];
        const b = data[si + 2];
        const li = locRow + lx;
        rBuf[li] = r;
        gBuf[li] = g;
        bBuf[li] = b;
        lBuf[li] = computeLuma(r, g, b);
      }
    }

    // 2. Estimate smooth local panel background luminance per pixel
    // Using a quick sparse grid of local quantiles (every 4px) bilinearly sampled
    const bgGridStep = 6;
    const gw = Math.max(1, Math.ceil(rw / bgGridStep) + 1);
    const gh = Math.max(1, Math.ceil(rh / bgGridStep) + 1);
    const bgGrid = new Float32Array(gw * gh);
    const sampleRadiusX = Math.max(10, Math.min(28, Math.round(rw * 0.08)));
    const sampleRadiusY = Math.max(8, Math.min(20, Math.round(rh * 0.45)));
    const tmp: number[] = [];

    for (let gy = 0; gy < gh; gy++) {
      const cy = Math.min(rh - 1, gy * bgGridStep);
      const sy0 = Math.max(0, cy - sampleRadiusY);
      const sy1 = Math.min(rh - 1, cy + sampleRadiusY);
      for (let gx = 0; gx < gw; gx++) {
        const cx = Math.min(rw - 1, gx * bgGridStep);
        const sx0 = Math.max(0, cx - sampleRadiusX);
        const sx1 = Math.min(rw - 1, cx + sampleRadiusX);
        tmp.length = 0;
        const stepX = Math.max(1, Math.floor((sx1 - sx0) / 9));
        const stepY = Math.max(1, Math.floor((sy1 - sy0) / 7));
        for (let py = sy0; py <= sy1; py += stepY) {
          const row = py * rw;
          for (let px = sx0; px <= sx1; px += stepX) {
            tmp.push(lBuf[row + px]);
          }
        }
        tmp.sort((a, b) => a - b);
        // For dark text on frosted light panel: 75th percentile safely lands on the panel, not ink!
        // For light text on dark panel: 25th percentile safely lands on the dark panel!
        const q = tone === 'dark' ? 0.78 : 0.22;
        bgGrid[gy * gw + gx] = tmp[Math.min(tmp.length - 1, Math.floor(tmp.length * q))];
      }
    }

    const getLocalBg = (lx: number, ly: number): number => {
      const fx = lx / bgGridStep;
      const fy = ly / bgGridStep;
      const gx0 = Math.min(gw - 1, Math.floor(fx));
      const gy0 = Math.min(gh - 1, Math.floor(fy));
      const gx1 = Math.min(gw - 1, gx0 + 1);
      const gy1 = Math.min(gh - 1, gy0 + 1);
      const tx = fx - gx0;
      const ty = fy - gy0;
      const v00 = bgGrid[gy0 * gw + gx0];
      const v10 = bgGrid[gy0 * gw + gx1];
      const v01 = bgGrid[gy1 * gw + gx0];
      const v11 = bgGrid[gy1 * gw + gx1];
      const top = v00 + (v10 - v00) * tx;
      const bot = v01 + (v11 - v01) * tx;
      return top + (bot - top) * ty;
    };

    // 3. Detect crisp ink glyph strokes (also gently catches subtle halo inside dark/light bounds)
    const rawMask = new Uint8Array(size);
    for (let ly = 0; ly < rh; ly++) {
      const row = ly * rw;
      for (let lx = 0; lx < rw; lx++) {
        const li = row + lx;
        const luma = lBuf[li];
        const bgLuma = getLocalBg(lx, ly);
        if (tone === 'dark') {
          // Strong contrast drop OR dark ink relative to local frosted panel
          if ((bgLuma - luma >= 24 && luma < 175) || bgLuma - luma >= 42) {
            rawMask[li] = 1;
          }
        } else {
          // Bright white/light ink over dark VN panel
          if ((luma - bgLuma >= 24 && luma > 105) || luma - bgLuma >= 42) {
            rawMask[li] = 1;
          }
        }
      }
    }

    // Check density — avoid erasing an entire solid art photo by accident
    let rawCount = 0;
    for (let i = 0; i < size; i++) rawCount += rawMask[i];
    if (rawCount === 0) continue;
    // Allow generous text density in small tight line boxes, skip pathological >68% fill
    if (rawCount / size > 0.68) continue;

    // 4. Dilate mask to swallow anti-aliasing + faint outline halo touching each letter
    const mask = new Uint8Array(size);
    for (let ly = 0; ly < rh; ly++) {
      const ry0 = Math.max(0, ly - dilateRadius);
      const ry1 = Math.min(rh - 1, ly + dilateRadius);
      for (let lx = 0; lx < rw; lx++) {
        if (!rawMask[ly * rw + lx]) continue;
        const rx0 = Math.max(0, lx - dilateRadius);
        const rx1 = Math.min(rw - 1, lx + dilateRadius);
        for (let ny = ry0; ny <= ry1; ny++) {
          const nRow = ny * rw;
          for (let nx = rx0; nx <= rx1; nx++) {
            mask[nRow + nx] = 1;
          }
        }
      }
    }

    // Track original dilated mask for output compositing & final subtle smoothing
    const origMask = mask.slice();
    const known = new Uint8Array(size);
    for (let i = 0; i < size; i++) known[i] = mask[i] ? 0 : 1;

    // 5. Fast iterative inward diffusion from unmasked background pixels
    const nextKnown: number[] = [];
    const offsets: Array<[number, number, number]> = [
      [-1, 0, 1.0],
      [1, 0, 1.0],
      [0, -1, 1.25], // Slightly favor vertical panel continuity across horizontal lines
      [0, 1, 1.25],
      [-1, -1, 0.7],
      [1, -1, 0.7],
      [-1, 1, 0.7],
      [1, 1, 0.7],
    ];

    for (let pass = 0; pass < maxPasses; pass++) {
      nextKnown.length = 0;
      for (let ly = 0; ly < rh; ly++) {
        const row = ly * rw;
        for (let lx = 0; lx < rw; lx++) {
          const li = row + lx;
          if (known[li]) continue;

          let sr = 0;
          let sg = 0;
          let sb = 0;
          let sw = 0;
          for (let k = 0; k < offsets.length; k++) {
            const [dx, dy, w] = offsets[k];
            const nx = lx + dx;
            const ny = ly + dy;
            if (nx < 0 || nx >= rw || ny < 0 || ny >= rh) continue;
            const ni = ny * rw + nx;
            if (!known[ni]) continue;
            sr += rBuf[ni] * w;
            sg += gBuf[ni] * w;
            sb += bBuf[ni] * w;
            sw += w;
          }

          if (sw > 0) {
            rBuf[li] = sr / sw;
            gBuf[li] = sg / sw;
            bBuf[li] = sb / sw;
            nextKnown.push(li);
          }
        }
      }

      if (nextKnown.length === 0) break;
      for (let i = 0; i < nextKnown.length; i++) known[nextKnown[i]] = 1;
    }

    // Fallback for any huge deep interior blob still unfilled: fill with local bg shade
    for (let ly = 0; ly < rh; ly++) {
      const row = ly * rw;
      for (let lx = 0; lx < rw; lx++) {
        const li = row + lx;
        if (!known[li]) {
          const bg = getLocalBg(lx, ly);
          rBuf[li] = bg;
          gBuf[li] = bg;
          bBuf[li] = Math.min(255, bg + (tone === 'dark' ? 4 : 0));
          known[li] = 1;
        }
      }
    }

    // 6. One gentle feather pass ONLY over erased glyph pixels so gradients melt seamlessly
    const srBuf = rBuf.slice();
    const sgBuf = gBuf.slice();
    const sbBuf = bBuf.slice();
    for (let ly = 1; ly < rh - 1; ly++) {
      const row = ly * rw;
      for (let lx = 1; lx < rw - 1; lx++) {
        const li = row + lx;
        if (!origMask[li]) continue;
        rBuf[li] =
          (srBuf[li] * 2 +
            srBuf[li - 1] +
            srBuf[li + 1] +
            srBuf[li - rw] +
            srBuf[li + rw]) /
          6;
        gBuf[li] =
          (sgBuf[li] * 2 +
            sgBuf[li - 1] +
            sgBuf[li + 1] +
            sgBuf[li - rw] +
            sgBuf[li + rw]) /
          6;
        bBuf[li] =
          (sbBuf[li] * 2 +
            sbBuf[li - 1] +
            sbBuf[li + 1] +
            sbBuf[li - rw] +
            sbBuf[li + rw]) /
          6;
      }
    }

    // 7. Write ONLY erased pixels to the transparent overlay buffer
    for (let ly = 0; ly < rh; ly++) {
      const dstRow = (y0 + ly) * width;
      const locRow = ly * rw;
      for (let lx = 0; lx < rw; lx++) {
        const li = locRow + lx;
        if (!origMask[li]) continue;
        const di = (dstRow + x0 + lx) * 4;
        out[di] = Math.max(0, Math.min(255, Math.round(rBuf[li])));
        out[di + 1] = Math.max(0, Math.min(255, Math.round(gBuf[li])));
        out[di + 2] = Math.max(0, Math.min(255, Math.round(bBuf[li])));
        out[di + 3] = 255;
        totalErased += 1;
      }
    }
  }

  return { data: out, erasedPixelCount: totalErased, tone };
}
