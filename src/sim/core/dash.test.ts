import { describe, expect, it } from 'vitest';
import { DASH } from '../../config/tuning';
import { duel, inputs, makeRound, ofType, player, pulse, run, speedOf } from './coreFixtures.test';

const alone = (o: Parameters<typeof makeRound>[0] = {}) => makeRound({ 0: { x: 0, z: 0, ...(o[0] ?? {}) }, 1: { x: 20, z: 20 } }, { ids: [0, 1] });

describe('ダッシュ', () => {
  it('0.22秒で約3.5u 進む (1ステップだけの dash: true でも出る)', () => {
    const r = run(alone(), 24, pulse({ 0: { dash: true, moveX: 1 } }));
    const p = player(r.state, 0);
    expect(ofType(r.events, 'dashStart')).toHaveLength(1);
    expect(p.x).toBeGreaterThan(3.4);
    expect(p.x).toBeLessThan(3.7);
    expect(p.z).toBeCloseTo(0, 6);
    expect(p.action).toBe('idle');
  });

  it('入力がなければ向いている方向へ出る。ダッシュ中は曲がらない', () => {
    const r0 = run(alone({ 0: { facing: 0 } }), 5, pulse({ 0: { dash: true } }));
    expect(player(r0.state, 0).z).toBeLessThan(-1);
    const r1 = run(alone(), 10, (i) => inputs(i === 0 ? { 0: { dash: true, moveX: 1 } } : { 0: { moveZ: 1 } }));
    expect(player(r1.state, 0).z).toBeCloseTo(0, 6);
    expect(player(r1.state, 0).x).toBeGreaterThan(2.5);
  });

  it('開始イベントに位置と方向が入る', () => {
    const r = run(alone(), 1, pulse({ 0: { dash: true, moveX: 1 } }));
    const e = ofType(r.events, 'dashStart')[0];
    expect(e?.id).toBe(0);
    expect(e?.dirX).toBeCloseTo(1, 6);
    expect(e?.firework).toBe(false);
  });

  it('クールダウン (0.9秒) 中は出ない。0.12秒のバッファで明けに出る', () => {
    const press = (at: number) => (i: number) => inputs(i === 0 || i === at ? { 0: { dash: true, moveX: 1 } } : {});
    expect(ofType(run(alone(), 70, press(30)).events, 'dashStart')).toHaveLength(1);
    expect(ofType(run(alone(), 70, press(40)).events, 'dashStart')).toHaveLength(1);
    const buffered = run(alone(), 70, press(50));
    expect(ofType(buffered.events, 'dashStart')).toHaveLength(2);
    const early = run(alone(), 54, press(50));
    expect(ofType(early.events, 'dashStart')).toHaveLength(1);
    const late = run(alone(), 58, press(50));
    expect(ofType(late.events, 'dashStart')).toHaveLength(2);
  });

  it('mods.dashCooldownMul でクールダウンが変わる', () => {
    const s0 = alone({ 0: { mods: { ...player(alone(), 0).mods, dashCooldownMul: 0.5 } } });
    const r = run(s0, 1, pulse({ 0: { dash: true } }));
    expect(player(r.state, 0).dashCd).toBeCloseTo(DASH.cooldown * 0.5, 6);
  });

  it('硬直中に押した A は、硬直が明けた瞬間に出る', () => {
    const s0 = alone({ 0: { action: 'hitstun', hitstunT: 0.1 } });
    const r = run(s0, 12, pulse({ 0: { dash: true, moveX: 1 } }));
    expect(ofType(r.events, 'dashStart')).toHaveLength(1);
    const long = alone({ 0: { action: 'hitstun', hitstunT: 0.3 } });
    expect(ofType(run(long, 12, pulse({ 0: { dash: true } })).events, 'dashStart')).toHaveLength(0);
  });

  it('高速でも線分判定ですり抜けない (相手を通り越す移動量で命中する)', () => {
    const s0 = duel(1.6);
    const r = run(s0, 1, () => inputs({ 0: { dash: true, moveX: 1 } }), 0.2);
    expect(player(r.state, 0).x).toBeGreaterThan(3);
    expect(ofType(r.events, 'dashHit')).toHaveLength(1);
  });

  it('命中: 火力−14、硬直0.30、命中者を記録する。攻撃側は軽く跳ね返り後隙0.1', () => {
    const r = run(duel(1.8), 5, pulse({ 0: { dash: true, moveX: 1 } }));
    const v = player(r.state, 1);
    const hit = ofType(r.events, 'dashHit')[0];
    expect(hit?.attacker).toBe(0);
    expect(hit?.victim).toBe(1);
    expect(v.flame).toBe(86);
    expect(v.lastHitBy).toBe(0);
    expect(v.action).toBe('hitstun');
    expect(player(r.state, 0).stats.hitsDealt).toBe(1);
    expect(v.stats.damageTaken).toBe(14);
    const a = player(r.state, 0);
    expect(a.action).toBe('recover');
    expect(a.vx).toBeLessThan(0);
  });

  it('1回の命中でダッシュは終わる。同じ相手に2度当たらない', () => {
    const r = run(duel(1.8), 40, pulse({ 0: { dash: true, moveX: 1 } }));
    expect(ofType(r.events, 'dashHit')).toHaveLength(1);
  });

  it('lift が0.7以上の相手にはダッシュが当たらない。接地なら当たる', () => {
    const air = duel(1.8, { grounded: false, lift: 0.8, vy: 0 });
    expect(ofType(run(air, 2, pulse({ 0: { dash: true, moveX: 1 } })).events, 'dashHit')).toHaveLength(0);
    const ground = duel(1.8);
    expect(ofType(run(ground, 5, pulse({ 0: { dash: true, moveX: 1 } })).events, 'dashHit')).toHaveLength(1);
  });

  it('消灯済み (ヒトダマ) には当たらない', () => {
    const s0 = duel(1.8, { alive: false, ghost: { x: 1.8, z: 0, vx: 0, vz: 0, gustCd: 0, assisted: false } });
    expect(ofType(run(s0, 20, pulse({ 0: { dash: true, moveX: 1 } })).events, 'dashHit')).toHaveLength(0);
  });
});

describe('相殺', () => {
  const clash = () => makeRound({ 0: { x: -1.5, z: 0 }, 1: { x: 1.5, z: 0 } }, { ids: [0, 1] });
  const both = pulse({ 0: { dash: true, moveX: 1 }, 1: { dash: true, moveX: -1 } });

  it('正面衝突で両者が弾かれ、ダメージなし、クールダウン0.3', () => {
    const r = run(clash(), 8, both);
    const ev = ofType(r.events, 'clash');
    expect(ev).toHaveLength(1);
    expect(ofType(r.events, 'dashHit')).toHaveLength(0);
    const a = player(r.state, 0);
    const b = player(r.state, 1);
    expect(a.flame).toBe(100);
    expect(b.flame).toBe(100);
    expect(a.stats.clashes).toBe(1);
    expect(b.stats.clashes).toBe(1);
    expect(a.vx).toBeLessThan(0);
    expect(b.vx).toBeGreaterThan(0);
    expect(a.dashCd).toBeLessThanOrEqual(DASH.clashCooldown);
    expect(a.dashCd).toBeGreaterThan(0);
  });

  it('相殺の瞬間は反対向きへ9、硬直0.18', () => {
    let s = clash();
    let clashed = false;
    for (let i = 0; i < 10 && !clashed; i++) {
      const r = run(s, 1, i === 0 ? () => both(0) : () => inputs());
      s = r.state;
      clashed = ofType(r.events, 'clash').length > 0;
    }
    expect(clashed).toBe(true);
    expect(player(s, 0).vx).toBeCloseTo(-DASH.clashKnockback, 6);
    expect(player(s, 1).vx).toBeCloseTo(DASH.clashKnockback, 6);
    expect(player(s, 0).action).toBe('hitstun');
    expect(player(s, 0).hitstunT).toBeCloseTo(DASH.clashHitstun, 6);
    expect(speedOf(player(s, 0))).toBeCloseTo(9, 6);
  });

  it('線分同士の最接近が半径の和以下ならすれ違いでも相殺する', () => {
    const s0 = makeRound({ 0: { x: -1.5, z: -0.55 }, 1: { x: 1.5, z: 0.55 } }, { ids: [0, 1] });
    const r = run(s0, 10, both);
    expect(ofType(r.events, 'clash')).toHaveLength(1);
  });

  it('片方だけダッシュなら普通の命中 (相殺にならない)', () => {
    const r = run(clash(), 10, pulse({ 0: { dash: true, moveX: 1 } }));
    expect(ofType(r.events, 'clash')).toHaveLength(0);
    expect(ofType(r.events, 'dashHit')).toHaveLength(1);
  });
});
