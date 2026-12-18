import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS } from '../../config/world';
import { dist, inputs, makeRound, player, run, speedOf } from './coreFixtures.test';

const R2 = PLAYER_RADIUS * 2;

describe('体の衝突', () => {
  it('2人が重ならない (重なり分を半分ずつ押し戻す)', () => {
    const s0 = makeRound({ 0: { x: 0, z: 0 }, 1: { x: 0.5, z: 0 } }, { ids: [0, 1] });
    const r = run(s0, 1);
    expect(dist(player(r.state, 0), player(r.state, 1))).toBeGreaterThanOrEqual(R2 - 1e-6);
    expect(player(r.state, 0).x).toBeCloseTo(-0.4, 6);
    expect(player(r.state, 1).x).toBeCloseTo(0.9, 6);
  });

  it('歩いてぶつかっても重ならず、ダメージも吹き飛びもない', () => {
    const s0 = makeRound({ 0: { x: -3, z: 0 }, 1: { x: 3, z: 0 } }, { ids: [0, 1] });
    const r = run(s0, 120, () => inputs({ 0: { moveX: 1 }, 1: { moveX: -1 } }));
    expect(dist(player(r.state, 0), player(r.state, 1))).toBeGreaterThanOrEqual(R2 - 1e-6);
    expect(player(r.state, 0).flame).toBe(100);
    expect(player(r.state, 1).flame).toBe(100);
    expect(speedOf(player(r.state, 0))).toBeLessThanOrEqual(7.01);
  });

  it('接近する相対速度の法線成分を0.5倍で交換する', () => {
    const s0 = makeRound({ 0: { x: 0, z: 0, vx: 4 }, 1: { x: 1.2, z: 0, vx: 0 } }, { ids: [0, 1] });
    const r = run(s0, 1);
    // 先に減速 (45/60) して 3.25。反発係数 0.5 の等質量衝突: (3.25, 0) → (0.8125, 2.4375)
    expect(player(r.state, 0).vx).toBeCloseTo(0.8125, 4);
    expect(player(r.state, 1).vx).toBeCloseTo(2.4375, 4);
  });

  it('消灯済みや高さが離れている相手とは衝突しない', () => {
    const s0 = makeRound({ 0: { x: 0, z: 0 }, 1: { x: 0.2, z: 0, grounded: false, lift: 2, vy: 0 } }, { ids: [0, 1] });
    const r = run(s0, 1);
    expect(player(r.state, 0).x).toBeCloseTo(0, 6);
  });
});

describe('岩と外周', () => {
  it('岩にめり込まない', () => {
    const rocks = [{ x: 4, z: 0, r: 1 }];
    const s0 = makeRound({ 0: { x: 0, z: 0 }, 1: { x: 10, z: 10 } }, { ids: [0, 1], rocks });
    let s = s0;
    let minDist = Infinity;
    for (let i = 0; i < 90; i++) {
      s = run(s, 1, () => inputs({ 0: { moveX: 1 } })).state;
      minDist = Math.min(minDist, Math.hypot(player(s, 0).x - 4, player(s, 0).z));
    }
    expect(minDist).toBeGreaterThanOrEqual(1 + PLAYER_RADIUS - 1e-6);
  });

  it('吹き飛び中に岩に当たると跳ね返る (法線方向の速度が−0.3倍)', () => {
    const rocks = [{ x: 4, z: 0, r: 1 }];
    const s0 = makeRound({ 0: { x: 2.3, z: 0, vx: 10, action: 'hitstun', hitstunT: 0.3 }, 1: { x: 10, z: 10 } }, { ids: [0, 1], rocks });
    const r = run(s0, 3);
    expect(player(r.state, 0).vx).toBeLessThan(0);
  });

  it('外周26u を超えない', () => {
    const s0 = makeRound({ 0: { x: 25, z: 0 }, 1: { x: -10, z: 10 } }, { ids: [0, 1] });
    const r = run(s0, 90, () => inputs({ 0: { moveX: 1 } }));
    const p = player(r.state, 0);
    expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(26 + 1e-9);
    expect(p.vx).toBeLessThanOrEqual(0);
  });
});
