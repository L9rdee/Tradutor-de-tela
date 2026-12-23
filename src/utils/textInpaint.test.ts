import test from 'node:test';
import assert from 'node:assert/strict';
import { buildErasedGlyphOverlay, detectTextToneFromPixels } from './textInpaint';

function makeGradientImage(w: number, h: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      // Frosted light-blue horizontal gradient like SubaHibi panels
      const r = Math.round(180 + (x / w) * 45);
      const g = Math.round(195 + (x / w) * 40);
      const b = Math.round(215 + (x / w) * 30);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return data;
}

test('detectTextToneFromPixels identifies light frosted panel as dark text', () => {
  const w = 120;
  const h = 60;
  const data = makeGradientImage(w, h);
  assert.equal(
    detectTextToneFromPixels({ data, width: w, height: h }, { x: 0.1, y: 0.2, width: 0.8, height: 0.6 }),
    'dark'
  );
});

test('detectTextToneFromPixels identifies dark box as light text', () => {
  const w = 120;
  const h = 60;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 20;
    data[i + 1] = 26;
    data[i + 2] = 36;
    data[i + 3] = 255;
  }
  assert.equal(
    detectTextToneFromPixels({ data, width: w, height: h }, { x: 0, y: 0, width: 1, height: 1 }),
    'light'
  );
});

test('buildErasedGlyphOverlay erases dark strokes and leaves untouched art transparent', () => {
  const w = 120;
  const h = 60;
  const data = makeGradientImage(w, h);

  // Paint crisp dark glyph-like vertical bars inside the middle box
  for (let y = 20; y < 38; y++) {
    for (const bx of [36, 37, 48, 49, 60, 61]) {
      const i = (y * w + bx) * 4;
      data[i] = 12;
      data[i + 1] = 14;
      data[i + 2] = 18;
    }
  }

  const res = buildErasedGlyphOverlay(
    { data, width: w, height: h },
    [{ x: 0.2, y: 0.25, width: 0.5, height: 0.5 }],
    'dark',
    { dilateRadius: 1, padPx: 2 }
  );

  assert.ok(res.erasedPixelCount > 80, `expected >80 erased pixels, got ${res.erasedPixelCount}`);

  // Erased glyph center pixel should match the surrounding light-blue frosted gradient
  const erasedIdx = (28 * w + 48) * 4;
  assert.equal(res.data[erasedIdx + 3], 255);
  assert.ok(res.data[erasedIdx] > 165, `expected reconstructed R > 165, got ${res.data[erasedIdx]}`);
  assert.ok(res.data[erasedIdx + 2] > 195, `expected reconstructed B > 195, got ${res.data[erasedIdx + 2]}`);

  // Pixel far outside the glyph region must remain completely transparent (untouched artwork!)
  const outsideIdx = (5 * w + 5) * 4;
  assert.equal(res.data[outsideIdx + 3], 0);
});

test('buildErasedGlyphOverlay handles light text on dark boxes', () => {
  const w = 100;
  const h = 50;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 18;
    data[i + 1] = 24;
    data[i + 2] = 34;
    data[i + 3] = 255;
  }

  // Paint white glyph bar
  for (let y = 16; y < 32; y++) {
    for (const bx of [30, 31, 45, 46]) {
      const i = (y * w + bx) * 4;
      data[i] = 250;
      data[i + 1] = 252;
      data[i + 2] = 255;
    }
  }

  const res = buildErasedGlyphOverlay(
    { data, width: w, height: h },
    [{ x: 0.15, y: 0.2, width: 0.6, height: 0.6 }],
    'light',
    { dilateRadius: 1, padPx: 2 }
  );

  const erasedIdx = (24 * w + 30) * 4;
  assert.equal(res.data[erasedIdx + 3], 255);
  assert.ok(res.data[erasedIdx] < 45, `expected reconstructed dark R < 45, got ${res.data[erasedIdx]}`);
});

test('buildErasedGlyphOverlay safely ignores degenerate or empty regions', () => {
  const data = new Uint8ClampedArray(16 * 16 * 4);
  const res = buildErasedGlyphOverlay({ data, width: 16, height: 16 }, []);
  assert.equal(res.erasedPixelCount, 0);
});
