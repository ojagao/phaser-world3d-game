// 吹き消し (改訂9 1-2): 火力 0 で消灯、KO の認定、原因、称号用の統計。
import { describe, expect, it } from 'vitest';
import { WATER } from '../../config/tuning';
import { duel, inputs, makeRound, ofType, player, pulse, run } from './coreFixtures.test';

const dashRight = pulse({ 0: { dash: true, moveX: 1 } });

describe('吹き消し', () => {
  it('火力がちょうど 0 になる攻撃で、その瞬間に消灯する (cause: snuffed、KO は攻撃者)', () => {
    const r = run(duel(1.8, { flame: 14, sinceDamage: 0 }), 6, dashRight);
    const out = ofType(r.events, 'extinguish');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 1, by: 0, cause: 'snuffed', assistBy: null });
    expect(player(r.state, 1).alive).toBe(false);
    expect(player(r.state, 1).flame).toBe(0);
    expect(player(r.state, 1).ghost).not.toBeNull();
  });

  it('火力が 1 残るなら消灯しない (火力の下限は 0、負にならない)', () => {
    const r = run(duel(1.8, { flame: 15, sinceDamage: 0 }), 6, dashRight);
    expect(ofType(r.events, 'extinguish')).toHaveLength(0);
    expect(player(r.state, 1).alive).toBe(true);
    expect(player(r.state, 1).flame).toBe(1);
    const over = run(duel(1.8, { flame: 3, sinceDamage: 0 }), 6, dashRight);
    expect(player(over.state, 1).flame).toBe(0);
  });

  it('吹き消しの KO も KO として数える (kos と snuffs が増える。押し出しでは snuffs は増えない)', () => {
    const r = run(duel(1.8, { flame: 10, sinceDamage: 0 }), 6, dashRight);
    expect(player(r.state, 0).stats.kos).toBe(1);
    expect(player(r.state, 0).stats.snuffs).toBe(1);
    expect(player(r.state, 0).dashCd).toBe(0);   // KO のごほうび (従来どおり)
    const drowned = makeRound({ 0: { x: 0, z: 0 }, 1: { x: 5, z: 0, inWater: true, drown: WATER.drownMax - 0.01, lastHitBy: 0, lastHitAt: 0 } }, { ids: [0, 1], kind: 'flat', peak01: 0.1 });
    const w = run(drowned, 3);
    const out = ofType(w.events, 'extinguish');
    expect(out[0]).toMatchObject({ id: 1, by: 0, cause: 'water' });
    expect(player(w.state, 0).stats.kos).toBe(1);
    expect(player(w.state, 0).stats.snuffs).toBe(0);
  });

  it('飛ばされる倍率は火力が低いほど大きい (火力 0 に近い 15 でも倍率 2.02)', () => {
    const r = run(duel(1.8, { flame: 15, sinceDamage: 0 }), 2, dashRight);
    const speed = Math.hypot(player(r.state, 1).vx, player(r.state, 1).vz);
    expect(speed).toBeGreaterThan(11 * 1.9);
  });

  it('火力 0 で消えた直後のヒトダマは突風が出せる (通常の消灯と同じ。3 人以上で試合が続く場合)', () => {
    const r = run(duel(1.8, { flame: 14, sinceDamage: 0 }, {}, { ids: [0, 1, 2] }), 6, dashRight);
    expect(r.state.phase).toBe('fight');
    expect(player(r.state, 1).eliminatedAt).not.toBeNull();
    expect(run(r.state, 3, () => inputs({ 1: { dash: true } })).events.some((e) => e.type === 'gust')).toBe(true);
  });

  it('消灯しても殴った本人の火力は変わらない。決着の最後の 1 人が吹き消されると last が立つ', () => {
    const r = run(duel(1.8, { flame: 14, sinceDamage: 0 }), 6, dashRight);
    expect(player(r.state, 0).flame).toBe(100);
    expect(ofType(r.events, 'extinguish')[0]?.last).toBe(true);
    expect(r.state.phase).toBe('ended');
  });
});
