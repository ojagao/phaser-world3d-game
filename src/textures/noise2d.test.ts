import { describe, expect, it } from 'vitest';
import { tileableNoise2D, valueNoise2D } from './noise2d';

describe('valueNoise2D', () => {
  it('値域は0〜1で、決定的', () => {
    for (let i = 0; i < 500; i++) {
      const x = i * 0.37 - 40;
      const y = i * 0.91 + 3;
      const v = valueNoise2D(7, x, y);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(valueNoise2D(7, x, y)).toBe(v);
    }
  });
  it('種が違えば値も違う', () => {
    expect(valueNoise2D(1, 3.4, 5.6)).not.toBe(valueNoise2D(2, 3.4, 5.6));
  });
  it('格子点の間で連続 (微小な移動で値がほぼ変わらない)', () => {
    expect(Math.abs(valueNoise2D(3, 2.5, 2.5) - valueNoise2D(3, 2.5001, 2.5))).toBeLessThan(0.001);
  });
});

describe('tileableNoise2D', () => {
  it('周期の両端で値が一致し、値域は0〜1', () => {
    for (const period of [4, 16, 64]) {
      for (let i = 0; i < 40; i++) {
        const x = i * 0.7;
        const y = i * 1.3 - 5;
        const a = tileableNoise2D(5, x, y, period);
        expect(tileableNoise2D(5, x + period, y, period)).toBeCloseTo(a, 9);
        expect(tileableNoise2D(5, x - period, y, period)).toBeCloseTo(a, 9);
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThanOrEqual(1);
      }
    }
  });
  it('periodY を渡すと y 方向もつながる', () => {
    for (let i = 0; i < 20; i++) {
      expect(tileableNoise2D(5, i * 0.6, i * 0.9 + 8, 8, 8)).toBeCloseTo(tileableNoise2D(5, i * 0.6, i * 0.9, 8, 8), 9);
    }
  });
  it('周期の内側では変化する', () => {
    const vals = new Set<number>();
    for (let x = 0; x < 8; x++) vals.add(tileableNoise2D(9, x, 1, 8));
    expect(vals.size).toBeGreaterThan(4);
  });
});
