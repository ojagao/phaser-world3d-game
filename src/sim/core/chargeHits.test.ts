// 灯気と攻撃のやりとり (改訂9 1-3): 当てて +2 (EMBER.hitGain)、受けて −EMBER.hitLoss (10。足元に火種)、消灯で全部を落とす、段による倍率。
import { describe, expect, it } from 'vitest';
import { EMBER } from '../../config/tuning';
import { duel, makeRound, ofType, player, pulse, run, speedOf } from './coreFixtures.test';

const dashRight = pulse({ 0: { dash: true, moveX: 1 } });
const still = { sinceDamage: 0 };

describe('当てて増える', () => {
  it('ダッシュを当てると攻撃者の灯気 +EMBER.hitGain、チームメイトに当てても増えない', () => {
    const r = run(duel(1.8, still, { charge: 10 }), 6, dashRight);
    expect(player(r.state, 0).charge).toBe(10 + EMBER.hitGain);
    const team = run(makeRound({ 0: { x: 0, z: 0, charge: 10, team: 0 }, 1: { x: 1.8, z: 0, team: 0 }, 2: { x: 15, z: 15, team: 1 } }, { ids: [0, 1, 2] }), 6, dashRight);
    expect(ofType(team.events, 'dashHit')).toHaveLength(1);
    expect(player(team.state, 0).charge).toBe(10);
  });

  it('爆ぜの 1 人ごとに +EMBER.hitGain (2 人に当たれば 2 倍)。上限は 100', () => {
    const s = makeRound({ 0: { x: 0, z: 0, charge: 0 }, 1: { x: 2, z: 0 }, 2: { x: -2, z: 0 } }, { ids: [0, 1, 2] });
    expect(player(run(s, 10, pulse({ 0: { burst: true } })).state, 0).charge).toBe(2 * EMBER.hitGain);
    const near = makeRound({ 0: { x: 0, z: 0, charge: 100 - EMBER.hitGain / 2 }, 1: { x: 2, z: 0 } }, { ids: [0, 1] });
    expect(player(run(near, 10, pulse({ 0: { burst: true } })).state, 0).charge).toBe(100);
  });
});

describe('受けて減る', () => {
  it('攻撃を受けるたび −EMBER.hitLoss (10)。失った分は被弾者の足元に火種 1 個 (8 秒で消える)', () => {
    const r = run(duel(1.8, { ...still, charge: 40 }), 4, dashRight);
    const v = player(r.state, 1);
    expect(v.charge).toBe(40 - EMBER.hitLoss);
    const drops = ofType(r.events, 'emberDrop');
    expect(drops).toHaveLength(1);
    expect(drops[0]).toMatchObject({ from: 1, value: EMBER.hitLoss });
    expect(r.state.embers).toHaveLength(1);
    expect(r.state.embers[0]).toMatchObject({ value: EMBER.hitLoss, big: false, ttl: EMBER.dropTtl });
    expect(Math.hypot((r.state.embers[0]?.x ?? 0) - v.x, (r.state.embers[0]?.z ?? 0) - v.z)).toBeLessThan(1);
  });

  it('0 未満にはならない。持っている分だけ落ちる。0 のときは落ちない', () => {
    const r = run(duel(1.8, { ...still, charge: 6 }), 4, dashRight);
    expect(player(r.state, 1).charge).toBe(0);
    expect(ofType(r.events, 'emberDrop')[0]?.value).toBe(6);
    const none = run(duel(1.8, still), 4, dashRight);
    expect(ofType(none.events, 'emberDrop')).toHaveLength(0);
  });

  it('チームメイトの当たり (ダメージなし) では減らない', () => {
    const s = makeRound({ 0: { x: 0, z: 0, team: 0 }, 1: { x: 1.8, z: 0, team: 0, charge: 40 }, 2: { x: 15, z: 15, team: 1 } }, { ids: [0, 1, 2] });
    const r = run(s, 6, dashRight);
    expect(ofType(r.events, 'dashHit')).toHaveLength(1);
    expect(player(r.state, 1).charge).toBe(40);
  });

  it('同じステップに複数の攻撃を受けても、その被弾は 1 回分 (−EMBER.hitLoss)', () => {
    const s = makeRound({ 0: { x: 0, z: 0 }, 1: { x: 2, z: 0, charge: 40, ...still }, 2: { x: 4, z: 0 } }, { ids: [0, 1, 2] });
    const r = run(s, 10, pulse({ 0: { burst: true }, 2: { burst: true } }));
    expect(ofType(r.events, 'burstHit').filter((e) => e.victim === 1)).toHaveLength(2);
    expect(player(r.state, 1).charge).toBe(40 - EMBER.hitLoss);
  });
});

describe('消灯で全部を落とす', () => {
  const kill = (charge: number) => run(makeRound({ 0: { x: 0, z: 0 }, 1: { x: 1.8, z: 0, flame: 14, charge, ...still }, 2: { x: -8, z: 8 } }, { ids: [0, 1, 2] }), 6, dashRight);

  it('最大 4 個に分けて落とし、合計は持っていた灯気と同じ。本人の灯気は 0', () => {
    const r = kill(100);
    const all = ofType(r.events, 'emberDrop').filter((e) => e.from === 1);
    expect(all[0]?.value).toBe(EMBER.hitLoss);   // 被弾の −hitLoss が先に足元へ落ちる
    const drops = all.slice(1);
    expect(drops.length).toBeLessThanOrEqual(4);
    expect(drops.length).toBeGreaterThanOrEqual(2);
    expect(drops.reduce((sum, d) => sum + d.value, 0)).toBe(100 - EMBER.hitLoss);
    expect(player(r.state, 1).charge).toBe(0);
  });

  it('灯気 0 なら何も落ちない', () => {
    expect(ofType(kill(0).events, 'emberDrop')).toHaveLength(0);
  });

  it('水中で消えたときは、最後にいた陸地の点に落とす', () => {
    const s = makeRound({
      0: { x: 0, z: 0 },
      1: { x: 5, z: 0, inWater: true, drown: 1.59, charge: 30, lastLandX: -3, lastLandZ: 2 },
      2: { x: -8, z: 8 },
    }, { ids: [0, 1, 2], kind: 'flat', peak01: 0.1 });
    const r = run(s, 3);
    const drops = ofType(r.events, 'emberDrop');
    expect(drops.length).toBeGreaterThan(0);
    expect(drops.reduce((sum, d) => sum + d.value, 0)).toBe(30);
    for (const d of drops) expect(Math.hypot(d.x + 3, d.z - 2)).toBeLessThanOrEqual(EMBER.dropScatter + 1e-9);
  });
});

describe('段による倍率', () => {
  const hit = (charge: number) => {
    const r = run(duel(1.8, { ...still }, { charge }), 2, dashRight);
    return { v: player(r.state, 1), speed: speedOf(player(r.state, 1)) };
  };

  it('段 0〜2 (灯気 33 / 34 / 66 / 67): 与える火力ダメージ ×1.00 / ×1.15 / ×1.30', () => {
    expect(hit(33).v.flame).toBeCloseTo(100 - 14, 6);
    expect(hit(34).v.flame).toBeCloseTo(100 - 14 * 1.15, 6);
    expect(hit(66).v.flame).toBeCloseTo(100 - 14 * 1.15, 6);
    expect(hit(67).v.flame).toBeCloseTo(100 - 14 * 1.3, 6);
    expect(hit(99).v.flame).toBeCloseTo(100 - 14 * 1.3, 6);
  });

  it('与える吹き飛びは ×1.00 / ×1.10 / ×1.20 (段 3 は ×1.30)', () => {
    const base = hit(0).speed;
    expect(hit(34).speed / base).toBeCloseTo(1.1, 3);
    expect(hit(67).speed / base).toBeCloseTo(1.2, 3);
  });
});
