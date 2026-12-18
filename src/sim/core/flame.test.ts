import { describe, expect, it } from 'vitest';
import { inputs, makeRound, player, run } from './coreFixtures.test';

/** x = 11 にかがり火 (makeTestRound の円周配置の1基目)。 */
const nearFire = (o: Parameters<typeof makeRound>[0] = {}, round: Parameters<typeof makeRound>[1] = {}) =>
  makeRound({ 0: { x: 11, z: 0, flame: 50, sinceDamage: 0, ...(o[0] ?? {}) }, 1: { x: -15, z: 15 } }, { ids: [0, 1], kind: 'cone', ...round });

describe('火力の回復', () => {
  it('点灯中のかがり火の半径3以内で毎秒+9', () => {
    const r = run(nearFire(), 60);
    expect(player(r.state, 0).flame).toBeCloseTo(59, 1);
  });

  it('かがり火の半径の外では回復しない (最後の被弾から4秒未満)', () => {
    const r = run(nearFire({ 0: { x: 11, z: 3.5, flame: 50, sinceDamage: 0 } }), 60);
    expect(player(r.state, 0).flame).toBe(50);
  });

  it('消えたかがり火は回復しない', () => {
    const s0 = nearFire();
    const out = { ...s0, bonfires: s0.bonfires.map((b) => ({ ...b, lit: false })) };
    const r = run(out, 60);
    expect(player(r.state, 0).flame).toBe(50);
  });

  it('最後の被弾から5秒後に +2/秒の自然回復', () => {
    const s0 = nearFire({ 0: { x: -10, z: -10, flame: 20, sinceDamage: 4.9 } });
    const r = run(s0, 60);
    // 4.9秒から5.0秒までの6ステップは回復なし、残り54ステップで +2 × 0.9
    expect(player(r.state, 0).flame).toBeCloseTo(20 + 2 * 0.9, 1);
    const far = run(nearFire({ 0: { x: -10, z: -10, flame: 20, sinceDamage: 10 } }), 60);
    expect(player(far.state, 0).flame).toBeCloseTo(22, 1);
  });

  it('上限は100。mods.flameRegenMul が掛かる', () => {
    expect(player(run(nearFire({ 0: { flame: 95 } }), 60).state, 0).flame).toBe(100);
    const mods = { ...player(nearFire(), 0).mods, flameRegenMul: 2 };
    const r = run(nearFire({ 0: { x: -10, z: -10, flame: 20, sinceDamage: 10, mods } }), 60);
    expect(player(r.state, 0).flame).toBeCloseTo(24, 1);
  });

  it('消灯したプレイヤーは回復しない', () => {
    const ghost = { x: 11, z: 0, vx: 0, vz: 0, gustCd: 0, assisted: false };
    const s0 = nearFire({ 0: { x: 11, z: 0, flame: 50, alive: false, ghost } });
    expect(player(run(s0, 30, () => inputs()).state, 0).flame).toBe(50);
  });

  it('自然回復は 40 で止まる。40 を超えていれば減らさない。かがり火は 100 まで', () => {
    const far = (flame: number) => player(run(nearFire({ 0: { x: -10, z: -10, flame, sinceDamage: 10 } }), 60 * 2).state, 0).flame;
    expect(far(38)).toBe(40);
    expect(far(60)).toBe(60);
    expect(player(run(nearFire({ 0: { flame: 40 } }), 60).state, 0).flame).toBeCloseTo(49, 1);
  });
});
