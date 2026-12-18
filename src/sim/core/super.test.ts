// 奥義「大灯火」 (改訂9 1-4): 同時押し、構え、中断と返却、発動、無敵、後隙、味方、暴発しないこと。
import { describe, expect, it } from 'vitest';
import { SUPER } from '../../config/tuning';
import { inputs, makeRound, ofType, player, run, speedOf } from './coreFixtures.test';
import { isInvulnerable } from './knock';
import { holdForPair, pairPressed } from './super';
import { makeTestPlayer } from '../testing';
import type { PlayerId, PlayerState } from '../types';

const STEP = 1 / 60;
const full = { charge: 100 };

/** 0 号が charge 100 で x = 0、1 号が dx の位置。 */
const arena = (dx = 3, o0: Partial<PlayerState> = {}, o1: Partial<PlayerState> = {}) =>
  makeRound({ 0: { x: 0, z: 0, ...full, ...o0 }, 1: { x: dx, z: 0, ...o1 } }, { ids: [0, 1] });

/** i ステップ目に dash と burst を押す (押した後は離す)。 */
const press = (dashAt: number | null, burstAt: number | null, id: PlayerId = 0) => (i: number) =>
  inputs({ [id]: { dash: i === dashAt, burst: i === burstAt } });

const both = press(0, 0);

describe('同時押しの判定 (純粋)', () => {
  const p = (bufferedDash: number, bufferedBurst: number): PlayerState => makeTestPlayer({ charge: 100, bufferedDash, bufferedBurst });

  it('押下の差が 0.1 秒以内なら成立。0.11 秒なら不成立', () => {
    expect(pairPressed(p(0.12, 0.12))).toBe(true);
    expect(pairPressed(p(0.12, 0.02))).toBe(true);
    expect(pairPressed(p(0.02, 0.12))).toBe(true);
    expect(pairPressed(p(0.12, 0.01))).toBe(false);
    expect(pairPressed(p(0.12, 0))).toBe(false);
    expect(pairPressed(p(0, 0))).toBe(false);
  });

  it('片方だけ押されていて、押下から 0.1 秒たっていない間は待つ (灯気 100 のときだけ)', () => {
    expect(holdForPair(p(0.12, 0))).toBe(true);
    expect(holdForPair(p(0, 0.12))).toBe(true);
    expect(holdForPair(p(0.021, 0))).toBe(true);
    expect(holdForPair(p(0.02, 0))).toBe(false);
    expect(holdForPair(p(0.12, 0.12))).toBe(false);
    expect(holdForPair({ ...p(0.12, 0), charge: 99 })).toBe(false);
    expect(holdForPair({ ...p(0.12, 0), grounded: false })).toBe(false);
  });
});

describe('奥義の開始', () => {
  it('灯気 100 で同時に押すと構えに入る。灯気 100 を消費し、ダッシュも爆ぜも出ない', () => {
    const r = run(arena(), 1, both);
    const p = player(r.state, 0);
    expect(p.action).toBe('superWindup');
    expect(p.charge).toBe(0);
    expect(ofType(r.events, 'superWindup')[0]).toMatchObject({ id: 0, radius: 7.5 });
    expect(ofType(r.events, 'dashStart')).toHaveLength(0);
    expect(ofType(r.events, 'burst')).toHaveLength(0);
    const later = run(r.state, 20);
    expect(ofType(later.events, 'dashStart')).toHaveLength(0);
    expect(ofType(later.events, 'burst')).toHaveLength(0);
  });

  it('押下が 0.1 秒以内にずれていても成立する (ダッシュ先、爆ぜ先のどちらでも)。どちらも暴発しない', () => {
    for (const [d, b] of [[0, 5], [5, 0]] as const) {
      const r = run(arena(), 8, press(d, b));
      expect(ofType(r.events, 'superWindup')).toHaveLength(1);
      expect(ofType(r.events, 'dashStart')).toHaveLength(0);
      expect(ofType(r.events, 'burst')).toHaveLength(0);
    }
  });

  it('灯気 100 でも、片方だけなら 0.1 秒待ってから普通に出る (奥義は出ない)', () => {
    const dash = run(arena(), 3, press(0, null));
    expect(ofType(dash.events, 'dashStart')).toHaveLength(0);   // まだ待っている
    const later = run(dash.state, 6, () => inputs());
    expect(ofType(later.events, 'dashStart')).toHaveLength(1);
    expect(ofType(later.events, 'superWindup')).toHaveLength(0);
    const burst = run(arena(), 12, press(null, 0));
    expect(ofType(burst.events, 'burst')).toHaveLength(1);
    expect(ofType(burst.events, 'superWindup')).toHaveLength(0);
  });

  it('0.1 秒より離れた押下は奥義にならない (先の 1 つが先に出る)', () => {
    const r = run(arena(), 12, press(0, 8));
    expect(ofType(r.events, 'superWindup')).toHaveLength(0);
    expect(ofType(r.events, 'dashStart')).toHaveLength(1);
  });

  it('灯気 99 では同時に押しても奥義にならず、ダッシュがすぐ出る (待たされない)', () => {
    const r = run(arena(3, { charge: 99 }), 1, both);
    expect(ofType(r.events, 'superWindup')).toHaveLength(0);
    expect(ofType(r.events, 'dashStart')).toHaveLength(1);
  });

  it('クールダウン中でも奥義は出せる', () => {
    const r = run(arena(3, { dashCd: 0.8, burstCd: 0.6 }), 1, both);
    expect(player(r.state, 0).action).toBe('superWindup');
  });

  it('空中、水中、被弾の硬直中は出ない', () => {
    expect(ofType(run(arena(3, { grounded: false, lift: 1, vy: 3 }), 1, both).events, 'superWindup')).toHaveLength(0);
    expect(ofType(run(arena(3, { inWater: true }), 1, both).events, 'superWindup')).toHaveLength(0);
    const stunned = run(arena(3, { action: 'hitstun', hitstunT: 0.3 }), 3, both);
    expect(ofType(stunned.events, 'superWindup')).toHaveLength(0);
    expect(player(stunned.state, 0).charge).toBe(100);
  });

  it('構え中は動けない', () => {
    const r = run(arena(30), 20, (i) => inputs({ 0: { dash: i === 0, burst: i === 0, moveX: 1 } }));
    expect(Math.abs(player(r.state, 0).x)).toBeLessThan(0.1);
  });
});

describe('構えの中断', () => {
  it('構え中に攻撃を受けると中断し、灯気 50 が戻る (−15 は重ねない)。吹き飛びは ×1.3', () => {
    const s = arena(1.8, {}, { x: 1.8 });
    const r = run(s, 12, (i) => inputs({ 0: { dash: i === 0, burst: i === 0 }, 1: { dash: i === 0, moveX: -1 } }));
    const p = player(r.state, 0);
    expect(ofType(r.events, 'superCancel')).toEqual([{ type: 'superCancel', id: 0 }]);
    expect(ofType(r.events, 'superRelease')).toHaveLength(0);
    expect(p.action).toBe('hitstun');
    expect(p.charge).toBe(50);
    expect(p.flame).toBe(86);
    expect(ofType(r.events, 'emberDrop')).toHaveLength(0);
    const hitAt = ofType(r.events, 'dashHit')[0];
    expect(hitAt?.victim).toBe(0);
    expect(speedOf(p)).toBeLessThan(11 * 1.3 + 1e-6);
  });

  it('吹き飛びは通常の ×1.3 (構え中)。構えていなければ ×1.0', () => {
    const base = arena(1.8, { charge: 0 }, { x: 1.8 });
    /** 当たったステップの速さ (その後の硬直中の減速を含めない)。 */
    const hit = (s: ReturnType<typeof arena>) => {
      let cur = s;
      for (let i = 0; i < 8; i++) {
        const r = run(cur, 1, () => inputs({ 1: { dash: i === 0, moveX: -1 } }));
        cur = r.state;
        if (ofType(r.events, 'dashHit').length > 0) break;
      }
      return speedOf(player(cur, 0));
    };
    const winding = hit({ ...base, players: base.players.map((p) => (p.id === 0 ? { ...p, action: 'superWindup' as const, actionT: 0.1 } : p)) });
    const normal = hit(base);
    expect(winding / normal).toBeCloseTo(1.3, 6);
  });

  it('水に入ったら中断し、灯気 50 が戻る', () => {
    const s = arena(30, { action: 'superWindup', actionT: 0.1, charge: 0, inWater: true });
    const r = run(s, 2);
    expect(ofType(r.events, 'superCancel')).toHaveLength(1);
    expect(player(r.state, 0)).toMatchObject({ action: 'idle', charge: 50 });
  });

  it('攻撃を受けなければ最後まで構える (0.45 秒) → 発動', () => {
    const r1 = run(arena(30), 26, both);
    expect(player(r1.state, 0).action).toBe('superWindup');
    expect(ofType(r1.events, 'superRelease')).toHaveLength(0);
    const r2 = run(r1.state, 2);
    expect(ofType(r2.events, 'superRelease')).toHaveLength(1);
    expect(player(r2.state, 0).action).toBe('superRelease');
  });
});

describe('発動', () => {
  const released = (dx: number, o1: Partial<PlayerState> = {}, ids: readonly PlayerId[] = [0, 1], extra: Parameters<typeof makeRound>[0] = {}) => {
    const s = makeRound({ 0: { x: 0, z: 0, ...full, action: 'superWindup', actionT: SUPER.windup - STEP, charge: 0 }, 1: { x: dx, z: 0, ...o1 }, ...extra }, { ids });
    return run(s, 1);
  };

  it('半径 7.5u: 中心付近 24、端で ×0.6、浮き 7、火力ダメージ 30、硬直 0.5', () => {
    const near = released(0.5);
    const v = player(near.state, 1);
    expect(ofType(near.events, 'superRelease')[0]).toMatchObject({ id: 0, radius: 7.5 });
    expect(speedOf(v)).toBeCloseTo(24 * (1 - 0.4 * (0.5 / 7.5)), 6);
    expect(v.vy).toBe(7);
    expect(v.flame).toBe(70);
    expect(v.hitstunT).toBeCloseTo(0.5, 6);
    expect(v.action).toBe('hitstun');
    expect(ofType(near.events, 'superHit')[0]).toMatchObject({ attacker: 0, victim: 1 });
    const edge = released(7.4);
    expect(speedOf(player(edge.state, 1))).toBeCloseTo(24 * (1 - 0.4 * (7.4 / 7.5)), 6);
    expect(speedOf(player(edge.state, 1))).toBeGreaterThan(24 * 0.6 - 1e-9);
  });

  it('半径の外 (7.6u) には当たらない。火力が低ければ吹き消される (吹き消しの KO)', () => {
    const out = released(7.6);
    expect(player(out.state, 1).flame).toBe(100);
    expect(ofType(out.events, 'superHit')).toHaveLength(0);
    const weak = released(2, { flame: 30, sinceDamage: 0 }, [0, 1, 2], { 2: { x: -20, z: 20 } });
    expect(ofType(weak.events, 'extinguish')[0]).toMatchObject({ id: 1, by: 0, cause: 'snuffed' });
    expect(player(weak.state, 0).stats.snuffs).toBe(1);
  });

  it('発動を数える (supers)。当てた敵 1 人ごとに灯気 +2', () => {
    const r = released(2, {}, [0, 1, 2], { 2: { x: -2, z: 0 } });
    const p = player(r.state, 0);
    expect(p.stats.supers).toBe(1);
    expect(p.charge).toBe(4);
    expect(p.stats.hitsDealt).toBe(2);
  });

  it('味方には吹き飛び ×0.3 の弱い当たり。火力ダメージなし、灯気も増えない', () => {
    const r = released(2, { team: 0 }, [0, 1, 2], { 2: { x: -20, z: 20, team: 1 } });
    const v = player(r.state, 1);
    expect(v.flame).toBe(100);
    expect(speedOf(v)).toBeCloseTo(24 * (1 - 0.4 * (2 / 7.5)) * 0.3, 6);
    expect(v.hitstunT).toBeCloseTo(0.1, 6);
    expect(player(r.state, 0).charge).toBe(0);
  });

  it('消灯した人 (ヒトダマ) には当たらない', () => {
    const ghost = { x: 2, z: 0, vx: 0, vz: 0, gustCd: 0, assisted: false };
    const r = released(2, { alive: false, ghost }, [0, 1, 2], { 2: { x: -20, z: 20 } });
    expect(ofType(r.events, 'superHit')).toHaveLength(0);
  });
});

describe('無敵と後隙', () => {
  const afterRelease = (actionT: number) => arena(1.8, { charge: 0, action: 'superRelease', actionT }, { x: 1.8 });
  const rush = (s: ReturnType<typeof arena>, n = 12) => run(s, n, (i) => inputs({ 1: { dash: i === 0, burst: false, moveX: -1 } }));

  it('発動から 0.2 秒は無敵 (境目 0.2)', () => {
    expect(isInvulnerable(makeTestPlayer({ action: 'superRelease', actionT: 0 }))).toBe(true);
    expect(isInvulnerable(makeTestPlayer({ action: 'superRelease', actionT: 0.19 }))).toBe(true);
    expect(isInvulnerable(makeTestPlayer({ action: 'superRelease', actionT: 0.2 }))).toBe(false);
    expect(isInvulnerable(makeTestPlayer({ action: 'superWindup', actionT: 0.1 }))).toBe(false);
    expect(isInvulnerable(makeTestPlayer({ action: 'hitstun', actionT: 0 }))).toBe(false);
  });

  it('無敵の間は、ダッシュも爆ぜも当たらない', () => {
    const dash = rush(afterRelease(0), 9);
    expect(ofType(dash.events, 'dashHit')).toHaveLength(0);
    expect(player(dash.state, 0).flame).toBe(100);
    expect(player(dash.state, 0).action).toBe('superRelease');
    const burst = run(afterRelease(0), 3, () => inputs({ 1: { burst: true } }));
    expect(ofType(burst.events, 'burstHit')).toHaveLength(0);
    expect(player(burst.state, 0).flame).toBe(100);
  });

  it('無敵が明けたら攻撃を受ける。受けても後隙の動作は硬直に置き換わる', () => {
    const r = rush(afterRelease(0.3), 8);
    expect(ofType(r.events, 'dashHit').length).toBeGreaterThan(0);
    expect(player(r.state, 0).flame).toBe(86);
  });

  it('後隙は発動から 0.4 秒。その間は動けず、明けたら通常に戻る', () => {
    const s = makeRound({ 0: { x: 0, z: 0, charge: 0, action: 'superRelease', actionT: 0 }, 1: { x: 20, z: 0 } }, { ids: [0, 1] });
    const mid = run(s, 22, () => inputs({ 0: { moveX: 1, dash: true } }));
    expect(player(mid.state, 0).action).toBe('superRelease');
    expect(Math.abs(player(mid.state, 0).x)).toBeLessThan(0.1);
    const done = run(mid.state, 4, () => inputs());
    expect(player(done.state, 0).action).toBe('idle');
  });

  it('発動と同じステップに突っ込まれても、自分の衝撃波は出る (発動した人は無敵)', () => {
    const s = makeRound({ 0: { x: 0, z: 0, charge: 0, action: 'superWindup', actionT: SUPER.windup - STEP }, 1: { x: 2, z: 0 } }, { ids: [0, 1] });
    const r = run(s, 1, () => inputs({ 1: { dash: true, moveX: -1 } }));
    expect(ofType(r.events, 'superHit')).toHaveLength(1);
    expect(player(r.state, 0).action).toBe('superRelease');
  });
});

describe('決着との関係', () => {
  it('奥義で相手を全員吹き消すと、そのステップで決着する', () => {
    const s = makeRound({ 0: { x: 0, z: 0, charge: 0, action: 'superWindup', actionT: SUPER.windup - STEP }, 1: { x: 2, z: 0, flame: 30, sinceDamage: 0 } }, { ids: [0, 1] });
    const r = run(s, 1);
    expect(r.state.phase).toBe('ended');
    expect(ofType(r.events, 'extinguish')[0]).toMatchObject({ cause: 'snuffed', last: true });
  });

  it('構え中に決着すると、構えは idle に戻る (灯気は戻らない)', () => {
    const s = makeRound({ 0: { x: 0, z: 0, charge: 0, action: 'superWindup', actionT: 0.1 }, 1: { x: 20, z: 0, flame: 0, sinceDamage: 0 } }, { ids: [0, 1] });
    const r = run(s, 2);
    expect(r.state.phase).toBe('ended');
    expect(player(r.state, 0).action).toBe('idle');
  });
});
