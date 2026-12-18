import { describe, expect, it } from 'vitest';
import { CEILING, ceilingCurve, ceilingValue } from './ceiling';

describe('ceiling', () => {
  it('膝より下は素通し、上は 1.0 未満に収まる', () => {
    expect(ceilingValue(0.5)).toBeCloseTo(0.5, 9);
    expect(ceilingValue(-0.7)).toBeCloseTo(-0.7, 9);
    for (const x of [0.9, 1, 2, 10, -1, -5]) expect(Math.abs(ceilingValue(x))).toBeLessThan(CEILING + 1e-9);
    expect(CEILING).toBeLessThan(1);
  });
  it('単調増加で奇関数', () => {
    let prev = -Infinity;
    for (let x = -3; x <= 3; x += 0.05) {
      const y = ceilingValue(x);
      expect(y).toBeGreaterThanOrEqual(prev);
      expect(ceilingValue(-x)).toBeCloseTo(-y, 9);
      prev = y;
    }
  });
  it('曲線は -1〜1 を覆う (範囲外は端の値で丸まる)', () => {
    const c = ceilingCurve(1025);
    expect(c).toHaveLength(1025);
    expect(c[0]).toBeCloseTo(-ceilingValue(1), 6);
    expect(c[512]).toBeCloseTo(0, 6);
    expect(Math.max(...c)).toBeLessThan(1);
  });
});
