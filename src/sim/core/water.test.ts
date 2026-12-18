import { describe, expect, it } from 'vitest';
import { WATER } from '../../config/tuning';
import { inputs, makeRound, ofType, player, pulse, run } from './coreFixtures.test';

/** x = 0 で高さ4.5、+x へ20°で上る。x < −9.1 付近から先が水中 (水位1.44)。 */
const ramp = (o: Parameters<typeof makeRound>[0] = {}) =>
  makeRound({ 0: { x: -12, z: 0 }, 1: { x: 10, z: 10 }, ...o }, { ids: [0, 1], kind: 'ramp', slopeDeg: 20 });

describe('入水と消灯', () => {
  it('水中に入ると splash が出て、1.6秒で extinguish になり、ヒトダマになる', () => {
    const r = run(ramp(), 100);
    expect(ofType(r.events, 'splash')).toHaveLength(1);
    expect(ofType(r.events, 'splash')[0]?.id).toBe(0);
    const ext = ofType(r.events, 'extinguish');
    expect(ext).toHaveLength(1);
    expect(ext[0]?.id).toBe(0);
    const p = player(r.state, 0);
    expect(p.alive).toBe(false);
    expect(p.ghost).not.toBeNull();
    expect(p.eliminatedAt).not.toBeNull();
    expect(p.stats.waterEntries).toBe(1);
    expect(p.flame).toBeGreaterThan(0);
    const when = run(ramp(), 94);
    expect(player(when.state, 0).alive).toBe(true);
  });

  it('消灯は 1.6秒 (±1ステップ) ちょうど', () => {
    let s = ramp();
    let step = -1;
    for (let i = 0; i < 120 && step < 0; i++) {
      const r = run(s, 1);
      s = r.state;
      if (ofType(r.events, 'extinguish').length > 0) step = i + 1;
    }
    expect(Math.abs(step / 60 - WATER.drownMax)).toBeLessThanOrEqual(2 / 60);
  });

  it('0.8秒で岸に戻ると recover。タイマーは毎秒0.6戻る', () => {
    const s0 = ramp({ 0: { x: 0, z: 0, inWater: true, drown: 0.8 } });
    const r = run(s0, 60);
    expect(ofType(r.events, 'recover')).toHaveLength(1);
    expect(player(r.state, 0).inWater).toBe(false);
    expect(player(r.state, 0).drown).toBeCloseTo(0.2, 2);
    expect(player(r.state, 0).stats.waterRecoveries).toBe(1);
    expect(player(run(s0, 200).state, 0).drown).toBe(0);
  });

  it('水切りは入水ごとに1回だけ。約2.1u 進み、入力がなければ最寄りの岸へ向かう', () => {
    const s0 = ramp({ 0: { x: -14, z: 0, inWater: true, waterSkipReady: true, drown: 0.3 } });
    const r = run(s0, 15, pulse({ 0: { dash: true } }));
    const e = ofType(r.events, 'waterSkip');
    expect(e).toHaveLength(1);
    expect(e[0]?.dirX).toBeGreaterThan(0.9);
    const p = player(r.state, 0);
    expect(p.x - -14).toBeGreaterThan(1.9);
    expect(p.x - -14).toBeLessThan(2.3);
    expect(p.waterSkipReady).toBe(false);
    const again = run(s0, 40, (i) => inputs({ 0: { dash: i === 0 || i === 20 } }));
    expect(ofType(again.events, 'waterSkip')).toHaveLength(1);
  });

  it('水切りは入力方向へも出せる', () => {
    const s0 = ramp({ 0: { x: -14, z: 0, inWater: true, waterSkipReady: true, drown: 0.3 } });
    const r = run(s0, 3, pulse({ 0: { dash: true, moveZ: 1 } }));
    expect(ofType(r.events, 'waterSkip')[0]?.dirZ).toBeCloseTo(1, 6);
  });

  it('入水から0.1秒たつまで水切りは使えない', () => {
    const s0 = run(ramp(), 1).state;   // 最初のステップで入水する
    expect(s0.players.find((p) => p.id === 0)?.inWater).toBe(true);
    const early = run(s0, 3, pulse({ 0: { dash: true } }));
    expect(ofType(early.events, 'waterSkip')).toHaveLength(0);
    const buffered = run(s0, 15, pulse({ 0: { dash: true } }));
    expect(ofType(buffered.events, 'waterSkip')).toHaveLength(1);
  });

  it('再び入水すると水切りがまた使える', () => {
    const s0 = ramp({ 0: { x: 0, z: 0, inWater: false, waterSkipReady: false } });
    const moved = { ...s0, players: s0.players.map((p) => (p.id === 0 ? { ...p, x: -12 } : p)) };
    const r = run(moved, 2);
    expect(player(r.state, 0).waterSkipReady).toBe(true);
  });

  it('潮が満ちて足元が沈むと入水する (splash)', () => {
    const s0 = makeRound({ 0: { x: 0, z: 0 }, 1: { x: 10, z: 10 } }, { ids: [0, 1], peak01: 0.5 });
    const tide = { ...s0.tide, level: 5, fromLevel: 5, toLevel: 5, nextRiseAt: Infinity };
    const r = run({ ...s0, tide }, 2);
    expect(ofType(r.events, 'splash')).toHaveLength(2);
    expect(player(r.state, 0).y).toBeCloseTo(5 - 0.45, 6);
  });

  it('y は 足場の高さ + lift。水中なら 水位 − 0.45', () => {
    const r = run(ramp({ 0: { x: -14, z: 0 } }), 5);
    expect(player(r.state, 0).y).toBeCloseTo(1.44 - 0.45, 6);
    expect(player(r.state, 1).y).toBeGreaterThan(4);
  });
});

describe('KO と道連れの認定', () => {
  const drowning = (o: Parameters<typeof makeRound>[0] = {}, ids: Parameters<typeof makeRound>[1] = {}) =>
    makeRound({ 0: { x: 10, z: 10 }, 1: { x: -14, z: 0, inWater: true, drown: 1.59, lastLandX: -8, lastLandZ: 1.5 }, ...o }, { kind: 'ramp', slopeDeg: 20, ...ids });

  it('5秒以内の最後の攻撃者に by が付き、攻撃者のクールダウンはリセットされる', () => {
    const s0 = { ...drowning({ 0: { x: 10, z: 10, dashCd: 0.6 }, 1: { x: -14, z: 0, inWater: true, drown: 1.59, lastHitBy: 0, lastHitAt: -1 } }), time: 3 };
    const r = run(s0, 2);
    const e = ofType(r.events, 'extinguish')[0];
    expect(e?.by).toBe(0);
    expect(e?.assistBy).toBeNull();
    expect(player(r.state, 0).stats.kos).toBe(1);
    expect(player(r.state, 0).dashCd).toBe(0);
  });

  it('5秒より前の攻撃者は数えない。自滅は by === null', () => {
    const old = { ...drowning({ 1: { x: -14, z: 0, inWater: true, drown: 1.59, lastHitBy: 0, lastHitAt: -3 } }), time: 3.5 };
    expect(ofType(run(old, 2).events, 'extinguish')[0]?.by).toBeNull();
    expect(ofType(run(drowning(), 2).events, 'extinguish')[0]?.by).toBeNull();
  });

  it('landX / landZ は最後に陸にいた位置', () => {
    const e = ofType(run(drowning(), 2).events, 'extinguish')[0];
    expect(e?.landX).toBe(-8);
    expect(e?.landZ).toBe(1.5);
  });

  it('突風だけで落ちた場合は by が null で assistBy が付く。道連れは1ラウンド1回', () => {
    const ghost = { x: 0, z: 0, vx: 0, vz: 0, gustCd: 0, assisted: false };
    const mk = (assisted: boolean) => ({
      ...drowning({
        0: { x: 10, z: 10 },
        1: { x: -14, z: 0, inWater: true, drown: 1.59, lastGustBy: 2, lastGustAt: 0 },
        2: { x: 0, z: 0, alive: false, ghost: { ...ghost, assisted } },
      }, { ids: [0, 1, 2] }),
      time: 1,
    });
    const r = run(mk(false), 2);
    const e = ofType(r.events, 'extinguish').find((x) => x.id === 1);
    expect(e?.by).toBeNull();
    expect(e?.assistBy).toBe(2);
    expect(player(r.state, 2).stats.assists).toBe(1);
    expect(player(r.state, 2).ghost?.assisted).toBe(true);
    const second = ofType(run(mk(true), 2).events, 'extinguish').find((x) => x.id === 1);
    expect(second?.assistBy).toBeNull();
    const late = { ...mk(false), time: 5 };
    expect(ofType(run(late, 2).events, 'extinguish').find((x) => x.id === 1)?.assistBy).toBeNull();
  });
});
