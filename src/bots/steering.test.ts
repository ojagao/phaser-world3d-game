import { describe, expect, it } from 'vitest';
import { coneIsland, makeScene, playerOf } from './botFixtures.test';
import { createSampler } from './perception';
import { guardMove, moveToward, press, rotate, unitOf } from './steering';

describe('操舵', () => {
  it('moveToward: 目標へ向かい、arrive 以内で止まる。手前では弱める', () => {
    const far = moveToward({ x: 0, z: 0 }, { x: 10, z: 0 }, 0.5);
    expect(far.x).toBeCloseTo(1);
    expect(moveToward({ x: 0, z: 0 }, { x: 0.3, z: 0 }, 0.5)).toEqual({ x: 0, z: 0 });
    expect(Math.hypot(...Object.values(moveToward({ x: 0, z: 0 }, { x: 0.9, z: 0 }, 0.5)))).toBeLessThan(1);
  });

  it('press: 前のステップに押していたら離す (押下の瞬間だけ true)', () => {
    expect(press(false, true)).toBe(true);
    expect(press(true, true)).toBe(false);
    expect(press(false, false)).toBe(false);
  });

  it('unitOf と rotate', () => {
    expect(unitOf(0, 0)).toEqual({ x: 0, z: 0 });
    expect(unitOf(3, 4).x).toBeCloseTo(0.6);
    const r = rotate({ x: 1, z: 0 }, Math.PI / 2);
    expect(r.x).toBeCloseTo(0);
    expect(r.z).toBeCloseTo(1);
  });
});

describe('guardMove', () => {
  const island = coneIsland(18);

  it('先が陸なら向きを変えない', () => {
    const scene = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: 4, z: 0 } });
    const s = createSampler(island);
    expect(guardMove(s, playerOf(scene, 0), { x: 1, z: 0 }, 1.44)).toEqual({ x: 1, z: 0 });
    expect(s.used).toBe(1);
  });

  it('先が水中なら斜めか横へ曲げる。標本は最大5点', () => {
    const scene = makeScene(island, { 0: { x: 14.6, z: 0 }, 2: { x: 0, z: 4 } });
    const s = createSampler(island);
    const v = guardMove(s, playerOf(scene, 0), { x: 1, z: 0 }, 1.44);
    expect(v.x).toBeLessThan(0.8);
    expect(s.used).toBeLessThanOrEqual(5);
  });

  it('水中と空中では何もしない', () => {
    const scene = makeScene(island, { 0: { x: 17, z: 0, over: { inWater: true } }, 2: { x: 0, z: 4 } });
    expect(guardMove(createSampler(island), playerOf(scene, 0), { x: 1, z: 0 }, 1.44)).toEqual({ x: 1, z: 0 });
  });
});
