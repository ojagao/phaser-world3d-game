import { describe, expect, it } from 'vitest';
import { FakeWorld } from './fakeWorld.testutil';
import { createRingPool, ribbonWidth, ringState } from './rings';

describe('輪は地形に沿う (B2-3)', () => {
  const slope = (x: number): number => 0.7 * x;
  it('衝撃波の板は斜面の上でも地面より下に沈まない。update で広がっても沈まない', () => {
    const world = new FakeWorld();
    const pool = createRingPool(world.asWorld());
    pool.fire(0, 0, 4, 0xffffff, 1, slope);
    pool.update(0.1);
    const shown = world.meshes.filter((m) => m.geometry === 'ringRibbonSegment' && m.visible);
    expect(shown).toHaveLength(24);
    for (const m of shown) expect(m.y).toBeGreaterThanOrEqual(slope(m.x));
  });
  it('帯の幅は半径の 6% (最小 0.12)。以前の 14% より細い', () => {
    expect(ribbonWidth(10)).toBeCloseTo(0.6, 9);
    expect(ribbonWidth(1)).toBe(0.12);
    expect(ribbonWidth(10)).toBeLessThan(10 * 0.14);
  });
});

describe('ringState: 輪の寿命を指定できる', () => {
  it('寿命 sec を伸ばすと、同じ経過秒ではまだ小さく、まだ見えている', () => {
    const short = ringState(0.2, 8);
    const long = ringState(0.2, 8, 0.6);
    expect(long.radius).toBeLessThan(short.radius);
    expect(long.alpha).toBeGreaterThan(short.alpha);
  });
  it('寿命の終わりでは半径いっぱいで、alpha は 0', () => {
    const end = ringState(0.6, 8, 0.6);
    expect(end.radius).toBeCloseTo(8, 9);
    expect(end.alpha).toBeCloseTo(0, 9);
  });
  it('寿命を省くと従来の 0.25 秒', () => {
    expect(ringState(0.25, 8).alpha).toBeCloseTo(0, 9);
  });
});

describe('輪のプール: 寿命つきの発射', () => {
  it('寿命 0.6 秒の輪は 0.3 秒後もまだ表示され、0.6 秒で消える', () => {
    const world = new FakeWorld();
    const pool = createRingPool(world.asWorld());
    pool.fire(0, 0, 7.5, 0xffffff, 1, () => 0, 0.6);
    pool.update(0.3);
    expect(pool.activeCount()).toBe(1);
    pool.update(0.31);
    expect(pool.activeCount()).toBe(0);
  });
});
