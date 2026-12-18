import { describe, expect, it } from 'vitest';
import { BACKBUFFER_MAX, backbufferScale } from './backbuffer';

describe('backbufferScale', () => {
  it('論理解像度ぴったりなら 1', () => {
    expect(backbufferScale(1280, 720, 1, false)).toBe(1);
  });
  it('1920×1080 (DPR1) は 1.5', () => {
    expect(backbufferScale(1920, 1080, 1, false)).toBe(1.5);
  });
  it('1440×900 DPR2 は 2 (上限)', () => {
    expect(backbufferScale(1440, 900, 2, false)).toBe(2);
    expect(BACKBUFFER_MAX).toBe(2);
  });
  it('小さい画面は 1 (縮めない)', () => {
    expect(backbufferScale(640, 360, 1, false)).toBe(1);
  });
  it('fixed なら常に 1', () => {
    expect(backbufferScale(3840, 2160, 2, true)).toBe(1);
  });
  it('0.25 刻みで切り上げる', () => {
    expect(backbufferScale(1400, 788, 1, false)).toBe(1.25);   // 1.094 → 1.25
  });
  it('不正な入力は 1', () => {
    expect(backbufferScale(Number.NaN, 720, 1, false)).toBe(1);
    expect(backbufferScale(1280, 720, 0, false)).toBe(1);
  });
});
