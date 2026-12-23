import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampRegion,
  computeAutoFitFontSize,
  computeContainedRect,
  computeFrameDiffPercent,
  computeTextAwareDiffPercent,
  evaluateAutoFrameStep,
  isSameDialogueText,
  normalizeRect,
  projectSubRegionToStage,
  regionToPixelRect,
  shouldTriggerAutoTranslate,
} from './frameDiff';

test('clampRegion keeps coordinates within unit bounds and enforces min size', () => {
  const clamped = clampRegion({ x: 0.95, y: -0.2, width: 0.02, height: 1.5 });
  assert.equal(clamped.width, 0.05);
  assert.equal(clamped.height, 1);
  assert.equal(clamped.x, 0.95);
  assert.equal(clamped.y, 0);
});

test('normalizeRect handles dragging from bottom-right to top-left', () => {
  const rect = normalizeRect(0.9, 0.85, 0.1, 0.65);
  assert.equal(rect.x, 0.1);
  assert.equal(rect.y, 0.65);
  assert.equal(rect.width, 0.8);
  assert.equal(rect.height, 0.2);
});

test('projectSubRegionToStage maps detected textBounds inside a crop back to full stage', () => {
  const crop = { x: 0.04, y: 0.6, width: 0.92, height: 0.35 };
  const sub = { x: 0.05, y: 0.2, width: 0.9, height: 0.4 };
  const projected = projectSubRegionToStage(crop, sub);
  assert.equal(projected.x, 0.086);
  assert.equal(projected.y, 0.67);
  assert.equal(projected.width, 0.828);
  assert.equal(projected.height, 0.14);
});

test('computeContainedRect preserves 4:3 SubaHibi aspect inside 16:10 stage', () => {
  const rect = computeContainedRect(960, 600, 1280, 960);
  assert.equal(rect.height, 600);
  assert.equal(rect.width, 800);
  assert.equal(rect.left, 80);
  assert.equal(rect.top, 0);
});

test('regionToPixelRect converts normalized box into valid pixel coordinates', () => {
  const px = regionToPixelRect({ x: 0.1, y: 0.7, width: 0.8, height: 0.25 }, 1280, 720);
  assert.deepEqual(px, { sx: 128, sy: 504, sw: 1024, sh: 180 });
});

test('computeFrameDiffPercent and computeTextAwareDiffPercent ignore gentle lighting shifts', () => {
  const base = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255, 100, 100, 100, 255, 100, 100, 100, 255]);
  const gentleShift = new Uint8ClampedArray([112, 112, 112, 255, 112, 112, 112, 255, 112, 112, 112, 255, 112, 112, 112, 255]);
  const whiteText = new Uint8ClampedArray([255, 255, 255, 255, 100, 100, 100, 255, 255, 255, 255, 255, 100, 100, 100, 255]);

  assert.equal(computeFrameDiffPercent(base, base, 1), 0);
  assert.equal(computeTextAwareDiffPercent(base, gentleShift, 1, 22), 0);
  assert.equal(computeTextAwareDiffPercent(base, whiteText, 1, 22), 50);
});

test('evaluateAutoFrameStep waits for typewriter reveal stability before translating', () => {
  // Initial idle state
  assert.deepEqual(
    evaluateAutoFrameStep({
      diffFromLastTranslated: 0.5,
      diffFromPending: 0,
      thresholdPercent: 3,
      stabilityTolerancePercent: 1.2,
      pendingElapsedMs: 0,
      requiredStableMs: 420,
      elapsedSinceLastTranslateMs: 3000,
      minIntervalMs: 1600,
      isBusy: false,
      hasPending: false,
    }),
    { action: 'idle' }
  );

  // Mid-typewriter reveal (still changing vs pending)
  assert.deepEqual(
    evaluateAutoFrameStep({
      diffFromLastTranslated: 8,
      diffFromPending: 4.5,
      thresholdPercent: 3,
      stabilityTolerancePercent: 1.2,
      pendingElapsedMs: 600,
      requiredStableMs: 420,
      elapsedSinceLastTranslateMs: 3000,
      minIntervalMs: 1600,
      isBusy: false,
      hasPending: true,
    }),
    { action: 'wait_stable' }
  );

  // Stabilized after reveal completes -> translate!
  assert.deepEqual(
    evaluateAutoFrameStep({
      diffFromLastTranslated: 8,
      diffFromPending: 0.2,
      thresholdPercent: 3,
      stabilityTolerancePercent: 1.2,
      pendingElapsedMs: 500,
      requiredStableMs: 420,
      elapsedSinceLastTranslateMs: 2000,
      minIntervalMs: 1600,
      isBusy: false,
      hasPending: true,
    }),
    { action: 'translate' }
  );
});

test('isSameDialogueText ignores quotes, punctuation, and whitespace differences', () => {
  assert.equal(
    isSameDialogueText(
      '“I never got this message before, but now I’m getting it too.”',
      '"I never got this message before but now Im getting it too"'
    ),
    true
  );
  assert.equal(
    isSameDialogueText('Good morning.', 'See you tomorrow.'),
    false
  );
});

test('shouldTriggerAutoTranslate enforces busy lock, interval debounce, and threshold', () => {
  assert.equal(
    shouldTriggerAutoTranslate({
      diffPercent: 12,
      thresholdPercent: 5,
      elapsedSinceLastMs: 2500,
      minIntervalMs: 1800,
      isBusy: true,
    }),
    false
  );
  assert.equal(
    shouldTriggerAutoTranslate({
      diffPercent: 7.4,
      thresholdPercent: 5,
      elapsedSinceLastMs: 2000,
      minIntervalMs: 1800,
      isBusy: false,
    }),
    true
  );
});

test('computeAutoFitFontSize scales down long monologues inside tight boxes', () => {
  const shortSize = computeAutoFitFontSize({
    textLength: 45,
    boxWidthPx: 860,
    boxHeightPx: 190,
    preferredPx: 22,
  });
  const longSize = computeAutoFitFontSize({
    textLength: 380,
    boxWidthPx: 620,
    boxHeightPx: 135,
    preferredPx: 22,
    hasExtraLines: true,
  });
  assert.equal(shortSize, 22);
  assert.ok(longSize < shortSize);
  assert.ok(longSize >= 12);
});
