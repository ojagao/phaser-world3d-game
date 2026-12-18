import { describe, expect, it } from 'vitest';
import { BURST } from '../../config/tuning';
import { duel, inputs, makeRound, ofType, player, pulse, run, speedOf } from './coreFixtures.test';

const dashRight = pulse({ 0: { dash: true, moveX: 1 } });

/** 命中して止まるまでの、被害側の移動距離 (水平)。 */
function travel(flame: number, opts: Parameters<typeof makeRound>[1] = {}, dir = 1): number {
  const x0 = 1.8 * dir;
  const s0 = makeRound({ 0: { x: 0, z: 0 }, 1: { x: x0, z: 0, flame } }, { ids: [0, 1], ...opts });
  const r = run(s0, 70, pulse({ 0: { dash: true, moveX: dir } }));
  const v = player(r.state, 1);
  return Math.hypot(v.x - x0, v.z);
}

describe('吹き飛び', () => {
  it('平地で火力100なら3.2〜5u、火力15なら9.5〜15u', () => {
    expect(travel(100)).toBeGreaterThan(3.2);
    expect(travel(100)).toBeLessThan(5);
    expect(travel(15)).toBeGreaterThan(9.5);
    expect(travel(15)).toBeLessThan(15);
  });

  it('34° の下り斜面でも火力100で6u以下、火力15で16u以下', () => {
    const ramp = { kind: 'ramp' as const, slopeDeg: 34 };
    expect(travel(100, ramp, -1)).toBeLessThanOrEqual(6);
    expect(travel(15, ramp, -1)).toBeLessThanOrEqual(16);
    expect(travel(15, ramp, -1)).toBeGreaterThan(10);
  });

  it('火力100と火力15で初速が 1 : 2.02', () => {
    const v = (flame: number) => {
      const s0 = makeRound({ 0: { x: 0, z: 0 }, 1: { x: 1.8, z: 0, flame } }, { ids: [0, 1] });
      let s = s0;
      for (let i = 0; i < 6; i++) {
        s = run(s, 1, i === 0 ? () => dashRight(0) : () => inputs()).state;
        if (player(s, 1).action === 'hitstun') break;
      }
      return speedOf(player(s, 1));
    };
    expect(v(15) / v(100)).toBeCloseTo(2.02, 2);
    expect(v(100)).toBeCloseTo(11, 6);
  });

  it('命中後の滞空は斜面でも0.25秒 (±1ステップ)', () => {
    for (const opts of [{}, { kind: 'ramp' as const, slopeDeg: 34 }]) {
      const dir = 'kind' in opts ? -1 : 1;
      const x0 = 'kind' in opts ? 4.5 : 0;   // 斜面は高い側から始め、飛んだ先が水に入らないようにする
      let s = makeRound({ 0: { x: x0, z: 0 }, 1: { x: x0 + 1.8 * dir, z: 0 } }, { ids: [0, 1], ...opts });
      let hitStep = -1;
      let landStep = -1;
      for (let i = 0; i < 60 && landStep < 0; i++) {
        const r = run(s, 1, i === 0 ? pulse({ 0: { dash: true, moveX: dir } }) : () => inputs());
        s = r.state;
        if (hitStep < 0 && ofType(r.events, 'dashHit').length > 0) hitStep = i;
        if (hitStep >= 0 && ofType(r.events, 'land').some((e) => e.id === 1)) landStep = i;
      }
      expect(hitStep).toBeGreaterThanOrEqual(0);
      expect(landStep).toBeGreaterThan(hitStep);
      expect(Math.abs((landStep - hitStep) / 60 - 0.25)).toBeLessThanOrEqual(1.01 / 60);
    }
  });

  it('硬直中は操作できない。硬直が明けると動ける', () => {
    let s = run(duel(1.8), 5, dashRight).state;
    expect(player(s, 1).action).toBe('hitstun');
    s = run(s, 10, () => inputs({ 1: { moveX: 1 } })).state;
    expect(player(s, 1).action).toBe('hitstun');
    s = run(s, 20, () => inputs({ 1: { moveX: 1 } })).state;
    expect(player(s, 1).action).toBe('idle');
  });

  it('自然回復は最後の被弾から5秒後に始まり、上限 40 で止まる', () => {
    const s0 = duel(1.8, { flame: 30, sinceDamage: 0 }, {}, { round: { bonfires: [] } });
    const r = run(s0, 5, dashRight);
    expect(player(r.state, 1).flame).toBe(16);
    const later = run(r.state, 60 * 4);
    expect(player(later.state, 1).flame).toBe(16);
    const after = run(later.state, 60 * 2);
    expect(player(after.state, 1).flame).toBeGreaterThan(16);
    const capped = run(after.state, 60 * 30);
    expect(player(capped.state, 1).flame).toBe(40);
  });
});

describe('チームメイト', () => {
  it('30% の吹き飛びでダメージなし、硬直0.1', () => {
    const s0 = makeRound({ 0: { x: 0, z: 0, team: 0 }, 1: { x: 1.8, z: 0, team: 0 }, 2: { x: 15, z: 15, team: 1 } }, { ids: [0, 1, 2] });
    let s = s0;
    for (let i = 0; i < 6; i++) {
      s = run(s, 1, i === 0 ? () => dashRight(0) : () => inputs()).state;
      if (player(s, 1).action === 'hitstun') break;
    }
    const v = player(s, 1);
    expect(v.flame).toBe(100);
    expect(speedOf(v)).toBeCloseTo(11 * 0.3, 6);
    expect(v.hitstunT).toBeCloseTo(0.1, 6);
    expect(v.lastHitBy).toBeNull();
    expect(player(s, 0).stats.hitsDealt).toBe(0);
  });
});

describe('カウンターはない (爆ぜを押している相手も通常の被弾)', () => {
  it('爆ぜを押し続けている相手へのダッシュは、吹き飛び×1.0、火力−14、硬直0.30、クールダウンはそのまま', () => {
    let s = duel(1.2, {}, { dashCd: 0 });
    let hit = false;
    for (let i = 0; i < 6 && !hit; i++) {
      const r = run(s, 1, () => inputs({ 0: { dash: i === 0, moveX: 1 }, 1: { burst: true } }));
      s = r.state;
      hit = ofType(r.events, 'dashHit').length > 0;
    }
    expect(hit).toBe(true);
    const v = player(s, 1);
    expect(speedOf(v)).toBeCloseTo(11, 6);
    expect(v.flame).toBe(86);
    expect(v.hitstunT).toBeCloseTo(0.30, 6);
    expect(player(s, 0).dashCd).toBeGreaterThan(0);
  });

  it('爆ぜの後隙中の相手を爆ぜで吹き飛ばしても×1.0', () => {
    const speed = (victim: Partial<ReturnType<typeof player>>) => {
      const s0 = makeRound({ 0: { x: 0, z: 0 }, 1: { x: 1, z: 0, ...victim } }, { ids: [0, 1] });
      let s = s0;
      for (let i = 0; i < 20; i++) {
        s = run(s, 1, () => inputs({ 0: { burst: i === 0 } })).state;
        if (player(s, 1).action === 'hitstun') return speedOf(player(s, 1));
      }
      return 0;
    };
    const normal = speed({});
    expect(normal).toBeGreaterThan(5);
    expect(speed({ action: 'recover', hitstunT: 0.5 })).toBeCloseTo(normal, 6);
  });
});
