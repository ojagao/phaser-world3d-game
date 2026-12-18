import { describe, expect, it } from 'vitest';
import { brushAlpha, insideDistance, sealAlpha } from './uiPaperMath';

describe('insideDistance', () => {
  it('中心は正、縁は 0 付近、外は負', () => {
    expect(insideDistance(64, 64, 12, 12, 116, 116, 5)).toBeCloseTo(52, 5);
    expect(insideDistance(12, 64, 12, 12, 116, 116, 5)).toBeCloseTo(0, 5);
    expect(insideDistance(4, 64, 12, 12, 116, 116, 5)).toBeCloseTo(-8, 5);
  });
  it('角は丸く、矩形の角の点は縁の外になる', () => {
    expect(insideDistance(12, 12, 12, 12, 116, 116, 5)).toBeLessThan(-1);
  });
});

describe('brushAlpha / sealAlpha', () => {
  it('筆: 中ほどは濃く、両端は薄い', () => {
    const mid = brushAlpha(1, 90, 4, 256, 20);
    const tip = brushAlpha(1, 1, 4, 256, 20);
    expect(brushAlpha(1, 90, 10, 256, 20)).toBeGreaterThan(0.5);
    expect(mid).toBeGreaterThan(0.5);
    expect(tip).toBeLessThan(0.1);
  });
  it('落款: 中は濃く、外は透明、0〜1', () => {
    expect(sealAlpha(2, 32, 32, 64)).toBeGreaterThan(0.5);
    expect(sealAlpha(2, 0, 0, 64)).toBe(0);
    for (let i = 0; i < 64; i++) {
      const a = sealAlpha(2, i, (i * 7) % 64, 64);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(1);
    }
  });
});
