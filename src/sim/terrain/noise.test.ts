import { describe, expect, it } from 'vitest';
import { fbm, valueNoise } from './noise';

describe('noise', () => {
  it('決定的で、0〜1 に収まる', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.37 - 20; const y = i * 0.53 - 30;
      const v = valueNoise(7, x, y);
      expect(v).toBe(valueNoise(7, x, y));
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('格子点でハッシュ値と一致し、間は連続', () => {
    expect(valueNoise(3, 4, 5)).toBeCloseTo(valueNoise(3, 4 + 1e-9, 5), 6);
    expect(Math.abs(valueNoise(3, 4.0, 5) - valueNoise(3, 4.001, 5))).toBeLessThan(0.01);
  });

  it('fbm は ±1 に収まり、種で変わる', () => {
    let min = 1; let max = -1;
    for (let i = 0; i < 500; i++) {
      const v = fbm(11, i * 0.61, i * 0.29, 8, 3);
      min = Math.min(min, v); max = Math.max(max, v);
    }
    expect(min).toBeGreaterThanOrEqual(-1);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(0.3);
    expect(fbm(1, 3.3, 4.4, 8, 3)).not.toBe(fbm(2, 3.3, 4.4, 8, 3));
  });
});
