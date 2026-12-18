import { describe, expect, it } from 'vitest';
import type { AtlasFrameRect } from './atlasLayout';
import { extrudeEdges } from './pixelOps';

const W = 64;
const H = 48;
const RECT: AtlasFrameRect = { name: 't', x: 20, y: 16, w: 16, h: 12, kind: 'surface' };

function makeImage(): Uint8ClampedArray {
  const data = new Uint8ClampedArray(W * H * 4);   // 透明
  for (let y = RECT.y; y < RECT.y + RECT.h; y++) {
    for (let x = RECT.x; x < RECT.x + RECT.w; x++) {
      const i = (y * W + x) * 4;
      data[i] = (x * 7) & 255; data[i + 1] = (y * 11) & 255; data[i + 2] = 90; data[i + 3] = 255;
    }
  }
  return data;
}
const px = (d: Uint8ClampedArray, x: number, y: number): number[] => Array.from(d.subarray((y * W + x) * 4, (y * W + x) * 4 + 4));

describe('extrudeEdges', () => {
  const data = makeImage();
  const before = Uint8ClampedArray.from(data);
  extrudeEdges(data, W, H, RECT, 8);

  it('外周8pxの alpha がすべて255で、色は最も近い端の画素と同じ', () => {
    for (let y = RECT.y - 8; y < RECT.y + RECT.h + 8; y++) {
      for (let x = RECT.x - 8; x < RECT.x + RECT.w + 8; x++) {
        const cx = Math.min(RECT.x + RECT.w - 1, Math.max(RECT.x, x));
        const cy = Math.min(RECT.y + RECT.h - 1, Math.max(RECT.y, y));
        expect(px(data, x, y)).toEqual(px(before, cx, cy));
        expect(px(data, x, y)[3]).toBe(255);
      }
    }
  });
  it('矩形の内側と、8pxより外は変わらない', () => {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const inside = x >= RECT.x && x < RECT.x + RECT.w && y >= RECT.y && y < RECT.y + RECT.h;
        const inRing = x >= RECT.x - 8 && x < RECT.x + RECT.w + 8 && y >= RECT.y - 8 && y < RECT.y + RECT.h + 8;
        if (inside || !inRing) expect(px(data, x, y)).toEqual(px(before, x, y));
      }
    }
  });
  it('画像の外にはみ出す分は無視する (例外を投げない)', () => {
    const d = new Uint8ClampedArray(16 * 16 * 4);
    d.fill(255);
    expect(() => extrudeEdges(d, 16, 16, { name: 'e', x: 2, y: 2, w: 8, h: 8, kind: 'surface' }, 8)).not.toThrow();
  });
});
