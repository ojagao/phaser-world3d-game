import { describe, expect, it } from 'vitest';
import {
  clamp, clamp01, dirFromFacing, easeInOutCubic, easeInOutSine, easeOutBack, expSmooth, facingFromDir, lerp,
  segmentCircleHit, smoothstep, turnToward, wrapAngle,
} from './math';

describe('math 基本', () => {
  it('clamp / clamp01 / lerp / smoothstep', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
    expect(clamp01(1.5)).toBe(1);
    expect(clamp01(-0.2)).toBe(0);
    expect(lerp(2, 4, 0.5)).toBe(3);
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5, 10);
  });

  it('expSmooth の極限', () => {
    expect(expSmooth(5, 0)).toBe(0);
    expect(expSmooth(0, 1)).toBe(0);
    expect(expSmooth(1000, 1)).toBeCloseTo(1, 10);
    expect(expSmooth(2, 0.5)).toBeCloseTo(1 - Math.exp(-1), 12);
  });

  it('イージングの端と中点', () => {
    for (const f of [easeInOutSine, easeInOutCubic]) {
      expect(f(0)).toBeCloseTo(0, 12);
      expect(f(1)).toBeCloseTo(1, 12);
      expect(f(0.5)).toBeCloseTo(0.5, 12);
    }
    expect(easeOutBack(0)).toBeCloseTo(0, 12);
    expect(easeOutBack(1)).toBeCloseTo(1, 12);
    expect(Math.max(...[0.6, 0.7, 0.8, 0.9].map(easeOutBack))).toBeGreaterThan(1);
  });
});

describe('角度', () => {
  it('wrapAngle は −π〜π', () => {
    expect(Math.abs(wrapAngle(3 * Math.PI))).toBeCloseTo(Math.PI, 10);
    expect(wrapAngle(2.5 * Math.PI)).toBeCloseTo(Math.PI / 2, 10);
    expect(Math.abs(wrapAngle(3 * Math.PI))).toBeLessThanOrEqual(Math.PI + 1e-12);
    expect(wrapAngle(-3 * Math.PI / 2)).toBeCloseTo(Math.PI / 2, 10);
    expect(wrapAngle(0.3)).toBeCloseTo(0.3, 12);
  });

  it('turnToward は最短回りで、最大ステップを超えない', () => {
    // −170° から +170° へは −方向に 20° が最短
    const cur = (-170 * Math.PI) / 180;
    const target = (170 * Math.PI) / 180;
    const step = (5 * Math.PI) / 180;
    const next = turnToward(cur, target, step);
    expect(wrapAngle(next - cur)).toBeCloseTo(-step, 10);
    // 届く距離なら目標そのもの
    expect(turnToward(0, 0.1, 1)).toBeCloseTo(0.1, 12);
    // 正の最短回り
    expect(turnToward(0, 1, 0.25)).toBeCloseTo(0.25, 12);
  });

  it('facingFromDir / dirFromFacing の往復', () => {
    for (let deg = -179; deg <= 180; deg += 13) {
      const f = (deg * Math.PI) / 180;
      const d = dirFromFacing(f);
      expect(Math.hypot(d.x, d.z)).toBeCloseTo(1, 12);
      expect(facingFromDir(d.x, d.z)).toBeCloseTo(f, 10);
    }
    // 正面は −z
    expect(dirFromFacing(0).z).toBeCloseTo(-1, 12);
    expect(dirFromFacing(0).x).toBeCloseTo(0, 12);
    expect(facingFromDir(0, -1)).toBeCloseTo(0, 12);
  });
});

describe('segmentCircleHit', () => {
  it('正面から命中: 入り口の t を返す', () => {
    // (−5,0)→(5,0)、円は原点 r=1: 入り口 x=−1 → t = 0.4
    expect(segmentCircleHit(-5, 0, 5, 0, 0, 0, 1)).toBeCloseTo(0.4, 10);
  });

  it('かすり (接する) は命中', () => {
    expect(segmentCircleHit(-5, 1, 5, 1, 0, 0, 1)).toBeCloseTo(0.5, 6);
  });

  it('外れ: 離れている / 線分が届かない / 向きが逆', () => {
    expect(segmentCircleHit(-5, 2, 5, 2, 0, 0, 1)).toBe(-1);
    expect(segmentCircleHit(-5, 0, -3, 0, 0, 0, 1)).toBe(-1);
    expect(segmentCircleHit(5, 0, 8, 0, 0, 0, 1)).toBe(-1);
  });

  it('線分が点: 円の中なら 0、外なら −1', () => {
    expect(segmentCircleHit(0.5, 0, 0.5, 0, 0, 0, 1)).toBe(0);
    expect(segmentCircleHit(3, 0, 3, 0, 0, 0, 1)).toBe(-1);
  });

  it('始点が円の中: 0', () => {
    expect(segmentCircleHit(0.2, 0.2, 5, 0, 0, 0, 1)).toBe(0);
  });

  it('斜めの線分でも t が 0〜1', () => {
    const t = segmentCircleHit(-4, -4, 4, 4, 0, 0, 1);
    expect(t).toBeGreaterThan(0);
    expect(t).toBeLessThan(0.5);
  });
});
