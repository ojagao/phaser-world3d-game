import { describe, expect, it } from 'vitest';
import { heightAt } from '../heightfield';
import { duel, inputs, makeRound, ofType, player, pulse, run } from './coreFixtures.test';
import { stepRound } from './index';

/** 隅に離して置いた2人 (アイテムの取得に巻き込まれにくい)。 */
function corner(round: Parameters<typeof makeRound>[1] = {}, flames: [number, number] = [100, 100]) {
  return makeRound({ 0: { x: -20, z: -20, flame: flames[0] }, 1: { x: 20, z: 20, flame: flames[1] } }, { ids: [0, 1], ...round });
}

describe('アイテムの出現', () => {
  it('3秒に中央へ最初の1個が出る。必ず花火玉', () => {
    const s0 = corner();
    const r = run(s0, 200);
    const spawns = ofType(r.events, 'itemSpawn');
    expect(spawns.length).toBeGreaterThanOrEqual(1);
    expect(spawns[0]?.kind).toBe('firework');
    expect(spawns[0]?.x).toBeCloseTo(s0.island.center.x, 6);
    expect(spawns[0]?.z).toBeCloseTo(s0.island.center.z, 6);
    expect(r.state.items[0]?.groundY).toBeCloseTo(heightAt(s0.island, s0.island.center.x, s0.island.center.z), 6);
    const at2 = run(s0, 170);
    expect(ofType(at2.events, 'itemSpawn')).toHaveLength(0);
  });

  it('12秒ごとに出て、同時に2個まで', () => {
    let s = corner();
    const times: number[] = [];
    for (let i = 0; i < 60 * 45; i++) {
      const r = stepRound(s, inputs(), 1 / 60);
      s = r.state;
      expect(s.items.length).toBeLessThanOrEqual(2);
      for (const e of r.events) if (e.type === 'itemSpawn') times.push(s.time);
    }
    expect(times[0]).toBeCloseTo(3, 1);
    expect(times[1]! - times[0]!).toBeCloseTo(12, 1);
    expect(times).toHaveLength(2);   // 27秒の時点では2個が残っているので出ない
    expect(s.items.length).toBe(2);
    expect(s.items.every((i) => i.age >= 0)).toBe(true);
  });

  it('2個目以降は水位 + 1u 以上の地点に出る', () => {
    let s = corner({ peak01: 0.6 });
    for (let i = 0; i < 60 * 30; i++) {
      const r = stepRound(s, inputs(), 1 / 60);
      s = r.state;
      for (const item of s.items) expect(item.groundY).toBeGreaterThanOrEqual(s.tide.level + 1 - 1e-6);
    }
    expect(s.items.length).toBeGreaterThan(0);
  });

  function kindShare(flames: [number, number]): number {
    let firework = 0;
    const n = 200;
    for (let seed = 1; seed <= n; seed++) {
      const s0 = corner({ round: { nextItemAt: 0, rng: seed * 7919 } }, flames);
      const r = stepRound(s0, inputs(), 1 / 60);
      const e = ofType(r.events, 'itemSpawn')[0];
      expect(e).toBeDefined();
      if (e?.kind === 'firework') firework++;
    }
    return firework / n;
  }

  it('全員の火力が70以上のとき花火玉が約80% (種200個)', () => {
    const share = kindShare([100, 90]);
    expect(share).toBeGreaterThan(0.72);
    expect(share).toBeLessThan(0.88);
  });

  it('誰かの火力が70未満なら花火玉は約45%', () => {
    const share = kindShare([100, 60]);
    expect(share).toBeGreaterThan(0.37);
    expect(share).toBeLessThan(0.53);
  });
});

describe('アイテムの取得と水没', () => {
  const item = (kind: 'oil' | 'firework') => ({ id: 9, kind, x: 0, z: 0, groundY: 4.5, age: 1 });

  it('油つぼで火力+40 (上限100)', () => {
    const s0 = { ...makeRound({ 0: { x: 0.5, z: 0, flame: 30, sinceDamage: 0 }, 1: { x: 10, z: 10, flame: 90 } }, { ids: [0, 1] }) };
    const r = run({ ...s0, items: [item('oil')], nextItemAt: 99 }, 1);
    expect(player(r.state, 0).flame).toBe(70);
    expect(r.state.items).toHaveLength(0);
    const pick = ofType(r.events, 'itemPickup')[0];
    expect(pick?.by).toBe(0);
    expect(pick?.kind).toBe('oil');
    const s1 = makeRound({ 0: { x: 10, z: 10, flame: 90 }, 1: { x: 0.5, z: 0, flame: 90 } }, { ids: [0, 1] });
    const r1 = run({ ...s1, items: [item('oil')], nextItemAt: 99 }, 1);
    expect(player(r1.state, 1).flame).toBe(100);
  });

  it('花火玉を拾うと次のダッシュが花火ダッシュになる。取得半径は1.1', () => {
    const s0 = makeRound({ 0: { x: 1.0, z: 0 }, 1: { x: 10, z: 10 } }, { ids: [0, 1] });
    const r = run({ ...s0, items: [item('firework')], nextItemAt: 99 }, 1);
    expect(player(r.state, 0).fireworkDash).toBe(true);
    const far = makeRound({ 0: { x: 1.2, z: 0 }, 1: { x: 10, z: 10 } }, { ids: [0, 1] });
    const r2 = run({ ...far, items: [item('firework')], nextItemAt: 99 }, 1);
    expect(player(r2.state, 0).fireworkDash).toBe(false);
    expect(r2.state.items).toHaveLength(1);
  });

  it('すでに花火玉を持っているときは花火玉を拾わない', () => {
    const s0 = makeRound({ 0: { x: 0.5, z: 0, fireworkDash: true }, 1: { x: 10, z: 10 } }, { ids: [0, 1] });
    const r = run({ ...s0, items: [item('firework')], nextItemAt: 99 }, 1);
    expect(r.state.items).toHaveLength(1);
  });

  it('同時に届いたら近い方、同距離なら id の小さい方が取る', () => {
    const s0 = makeRound({ 0: { x: 0.9, z: 0 }, 1: { x: -0.4, z: 0 } }, { ids: [0, 1] });
    const r = run({ ...s0, items: [item('oil')], nextItemAt: 99 }, 1);
    expect(ofType(r.events, 'itemPickup')[0]?.by).toBe(1);
  });

  it('水没で itemLost。水面より上のアイテムは残る', () => {
    const s0 = makeRound({ 0: { x: 10, z: 10 }, 1: { x: -10, z: -10 } }, { ids: [0, 1] });
    const items = [{ ...item('oil'), id: 1, groundY: 1.0 }, { ...item('oil'), id: 2, x: 5, groundY: 4.5 }];
    const r = run({ ...s0, items, nextItemAt: 99 }, 1);
    expect(ofType(r.events, 'itemLost').map((e) => e.id)).toEqual([1]);
    expect(r.state.items.map((i) => i.id)).toEqual([2]);
  });
});

describe('花火ダッシュ', () => {
  it('命中すると命中地点で爆発する。自分は巻き込まれない', () => {
    const s0 = duel(2.2, {}, { fireworkDash: true });
    const r = run(s0, 12, pulse({ 0: { dash: true, moveX: 1 } }));
    const ex = ofType(r.events, 'explosion');
    expect(ex).toHaveLength(1);
    expect(ex[0]?.source).toBe('firework');
    expect(ex[0]?.by).toBe(0);
    expect(ex[0]?.radius).toBeCloseTo(3.6, 9);
    expect(ofType(r.events, 'explosionHit').map((e) => e.victim)).toEqual([1]);
    expect(player(r.state, 1).flame).toBe(82);
    expect(player(r.state, 0).flame).toBe(100);
    expect(player(r.state, 0).fireworkDash).toBe(false);
  });

  it('+x へ命中すると相手は +x 方向へ吹き飛ぶ (爆発の中心は攻撃者と相手の間)', () => {
    const s0 = duel(2.2, {}, { fireworkDash: true });
    const r = run(s0, 12, pulse({ 0: { dash: true, moveX: 1 } }));
    const v = player(r.state, 1);
    expect(v.vx).toBeGreaterThan(0);
    expect(Math.abs(v.vz)).toBeLessThan(v.vx * 0.5);
    const ex = ofType(r.events, 'explosion')[0];
    expect(ex?.x).toBeGreaterThan(0);
    expect(ex?.x).toBeLessThan(2.2);
  });

  it('+z へ命中すると相手は +z 方向へ吹き飛ぶ', () => {
    const s0 = makeRound({ 0: { x: 0, z: 0, fireworkDash: true }, 1: { x: 0, z: 2.2 } }, { ids: [0, 1] });
    const r = run(s0, 12, pulse({ 0: { dash: true, moveZ: 1 } }));
    const v = player(r.state, 1);
    expect(v.vz).toBeGreaterThan(0);
    expect(Math.abs(v.vx)).toBeLessThan(v.vz * 0.5);
    const ex = ofType(r.events, 'explosion')[0];
    expect(ex?.z).toBeGreaterThan(0);
    expect(ex?.z).toBeLessThan(2.2);
  });

  it('外れたら終点で爆発する', () => {
    const s0 = duel(12, {}, { fireworkDash: true });
    const r = run(s0, 30, pulse({ 0: { dash: true, moveX: 1 } }));
    const ex = ofType(r.events, 'explosion');
    expect(ex).toHaveLength(1);
    expect(ex[0]?.x).toBeGreaterThan(3);
    expect(ex[0]?.x).toBeLessThan(4);
    expect(ofType(r.events, 'explosionHit')).toHaveLength(0);
  });
});
