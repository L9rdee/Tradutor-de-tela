import type { CropRegion } from '../types/translator';

export const DEFAULT_VN_REGION: CropRegion = {
  x: 0.03,
  y: 0.655,
  width: 0.94,
  height: 0.275,
};

export const REGION_PRESETS: Array<{ id: string; label: string; region: CropRegion }> = [
  {
    id: 'subahibi-4x3',
    label: 'SubaHibi (4:3)',
    region: { x: 0.03, y: 0.655, width: 0.94, height: 0.275 },
  },
  {
    id: 'below-nameplate',
    label: 'Abaixo do Nome',
    region: { x: 0.05, y: 0.692, width: 0.9, height: 0.115 },
  },
  {
    id: 'bottom-box',
    label: 'Caixa Inferior',
    region: { x: 0.04, y: 0.61, width: 0.92, height: 0.34 },
  },
  {
    id: 'nvl-full',
    label: 'Modo NVL',
    region: { x: 0.08, y: 0.12, width: 0.84, height: 0.78 },
  },
  {
    id: 'top-choice',
    label: 'Escolhas / Centro',
    region: { x: 0.18, y: 0.28, width: 0.64, height: 0.42 },
  },
  {
    id: 'full-screen',
    label: 'Tela Cheia',
    region: { x: 0, y: 0, width: 1, height: 1 },
  },
];

export function clampRegion(region: CropRegion, minSize = 0.05): CropRegion {
  const safeMin = Math.max(0.03, Math.min(0.5, minSize));
  const width = Math.max(safeMin, Math.min(1, Number.isFinite(region.width) ? region.width : 0.88));
  const height = Math.max(safeMin, Math.min(1, Number.isFinite(region.height) ? region.height : 0.24));
  const x = Math.max(0, Math.min(1 - width, Number.isFinite(region.x) ? region.x : 0));
  const y = Math.max(0, Math.min(1 - height, Number.isFinite(region.y) ? region.y : 0));
  return {
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
    width: Math.round(width * 1000) / 1000,
    height: Math.round(height * 1000) / 1000,
  };
}

export function normalizeRect(
  startX: number,
  startY: number,
  endX: number,
  endY: number
): CropRegion {
  const x1 = Math.max(0, Math.min(1, startX));
  const y1 = Math.max(0, Math.min(1, startY));
  const x2 = Math.max(0, Math.min(1, endX));
  const y2 = Math.max(0, Math.min(1, endY));

  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);

  return clampRegion({ x: left, y: top, width, height }, 0.06);
}

/**
 * Projects normalized text bounds returned by Gemini for a cropped image back into
 * full-stage normalized [0..1] coordinates.
 */
export function projectSubRegionToStage(
  cropRegion: CropRegion,
  subBounds: CropRegion
): CropRegion {
  const safeCrop = clampRegion(cropRegion);
  const safeSub = clampRegion(subBounds, 0.04);
  return clampRegion(
    {
      x: safeCrop.x + safeSub.x * safeCrop.width,
      y: safeCrop.y + safeSub.y * safeCrop.height,
      width: safeSub.width * safeCrop.width,
      height: safeSub.height * safeCrop.height,
    },
    0.04
  );
}

export function regionToPixelRect(
  region: CropRegion,
  sourceWidth: number,
  sourceHeight: number
): { sx: number; sy: number; sw: number; sh: number } {
  const safe = clampRegion(region);
  const sw = Math.max(1, Math.round(safe.width * sourceWidth));
  const sh = Math.max(1, Math.round(safe.height * sourceHeight));
  const sx = Math.max(0, Math.min(sourceWidth - sw, Math.round(safe.x * sourceWidth)));
  const sy = Math.max(0, Math.min(sourceHeight - sh, Math.round(safe.y * sourceHeight)));
  return { sx, sy, sw, sh };
}

/**
 * Computes the rendered image/video rectangle inside an object-contain container
 * so overlay coordinates always align 1:1 with the game frame (4:3, 16:10, 16:9).
 */
export function computeContainedRect(
  containerW: number,
  containerH: number,
  mediaW: number,
  mediaH: number
): { left: number; top: number; width: number; height: number } {
  if (containerW <= 0 || containerH <= 0 || mediaW <= 0 || mediaH <= 0) {
    return { left: 0, top: 0, width: containerW, height: containerH };
  }
  const containerAspect = containerW / containerH;
  const mediaAspect = mediaW / mediaH;
  if (mediaAspect > containerAspect) {
    const width = containerW;
    const height = containerW / mediaAspect;
    return { left: 0, top: (containerH - height) / 2, width, height };
  }
  const height = containerH;
  const width = containerH * mediaAspect;
  return { left: (containerW - width) / 2, top: 0, width, height };
}

/**
 * Downsampled luminance signature for fast, noise-tolerant dialogue-box change detection.
 * Computes mean absolute luminance difference in percentage (0..100).
 */
export function computeFrameDiffPercent(
  prevRgba: Uint8ClampedArray | number[],
  nextRgba: Uint8ClampedArray | number[],
  sampleStride = 4
): number {
  if (!prevRgba || !nextRgba || prevRgba.length !== nextRgba.length || prevRgba.length < 4) {
    return 100;
  }

  const pixelStep = Math.max(1, sampleStride) * 4;
  let totalDelta = 0;
  let samples = 0;

  for (let i = 0; i <= prevRgba.length - 4; i += pixelStep) {
    const lPrev = 0.299 * prevRgba[i] + 0.587 * prevRgba[i + 1] + 0.114 * prevRgba[i + 2];
    const lNext = 0.299 * nextRgba[i] + 0.587 * nextRgba[i + 1] + 0.114 * nextRgba[i + 2];
    totalDelta += Math.abs(lNext - lPrev);
    samples += 1;
  }

  if (samples === 0) return 0;
  return Math.round(((totalDelta / samples) / 255) * 1000) / 10;
}

/**
 * High-contrast text-change detector: measures fraction of pixels whose luminance
 * shifted sharply (>22 levels), ignoring gentle CG lighting fades, clouds, or blinks.
 */
export function computeTextAwareDiffPercent(
  prevRgba: Uint8ClampedArray | number[],
  nextRgba: Uint8ClampedArray | number[],
  sampleStride = 2,
  jumpThreshold = 22
): number {
  if (!prevRgba || !nextRgba || prevRgba.length !== nextRgba.length || prevRgba.length < 4) {
    return 100;
  }

  const pixelStep = Math.max(1, sampleStride) * 4;
  let changed = 0;
  let samples = 0;

  for (let i = 0; i <= prevRgba.length - 4; i += pixelStep) {
    const lPrev = 0.299 * prevRgba[i] + 0.587 * prevRgba[i + 1] + 0.114 * prevRgba[i + 2];
    const lNext = 0.299 * nextRgba[i] + 0.587 * nextRgba[i + 1] + 0.114 * nextRgba[i + 2];
    if (Math.abs(lNext - lPrev) >= jumpThreshold) {
      changed += 1;
    }
    samples += 1;
  }

  if (samples === 0) return 0;
  return Math.round((changed / samples) * 1000) / 10;
}

export function shouldTriggerAutoTranslate(params: {
  diffPercent: number;
  thresholdPercent: number;
  elapsedSinceLastMs: number;
  minIntervalMs: number;
  isBusy: boolean;
}): boolean {
  if (params.isBusy) return false;
  if (params.elapsedSinceLastMs < params.minIntervalMs) return false;
  return params.diffPercent >= params.thresholdPercent;
}

export type AutoGateDecision =
  | { action: 'idle' }
  | { action: 'wait_stable' }
  | { action: 'translate' };

/**
 * Smart VN auto-translate state machine:
 * - Waits for typewriter text reveals / screen fades to finish stabilizing
 *   before calling the translation API (prevents half-line garbage).
 */
export function evaluateAutoFrameStep(params: {
  diffFromLastTranslated: number;
  diffFromPending: number;
  thresholdPercent: number;
  stabilityTolerancePercent: number;
  pendingElapsedMs: number;
  requiredStableMs: number;
  elapsedSinceLastTranslateMs: number;
  minIntervalMs: number;
  isBusy: boolean;
  hasPending: boolean;
}): AutoGateDecision {
  if (params.isBusy) return { action: 'idle' };

  if (params.diffFromLastTranslated < params.thresholdPercent) {
    return { action: 'idle' };
  }

  // First time seeing this change, or text is still animating/typing
  if (!params.hasPending || params.diffFromPending >= params.stabilityTolerancePercent) {
    return { action: 'wait_stable' };
  }

  // Text stayed stable long enough and cooldown elapsed -> translate!
  if (
    params.pendingElapsedMs >= params.requiredStableMs &&
    params.elapsedSinceLastTranslateMs >= params.minIntervalMs
  ) {
    return { action: 'translate' };
  }

  return { action: 'wait_stable' };
}

/**
 * Compares two transcribed dialogue lines ignoring smart quotes, spaces, and minor OCR punctuation.
 */
export function isSameDialogueText(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[“”"'‘’「」『』()（）\[\]【】.,!?…:;—–\-_\s]+/g, '')
      .trim();
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  return na === nb;
}

/**
 * Estimates the largest readable font size (12px..preferredPx) so translated VN text
 * fits comfortably inside a bounded dialogue crop box without clipping or overflow.
 */
export function computeAutoFitFontSize(params: {
  textLength: number;
  boxWidthPx: number;
  boxHeightPx: number;
  preferredPx: number;
  hasExtraLines?: boolean;
}): number {
  const minPx = 12;
  const maxPx = Math.max(minPx, Math.min(34, params.preferredPx));
  const textLen = Math.max(1, params.textLength);
  const availW = Math.max(160, params.boxWidthPx - 36);
  const reserveHeight = params.hasExtraLines ? 44 : 18;
  const availH = Math.max(28, params.boxHeightPx - reserveHeight);

  for (let size = Math.round(maxPx); size >= minPx; size -= 1) {
    const charsPerLine = Math.max(12, Math.floor(availW / (size * 0.56)));
    const lines = Math.ceil(textLen / charsPerLine);
    const neededHeight = lines * (size * 1.38);
    if (neededHeight <= availH) {
      return size;
    }
  }
  return minPx;
}
