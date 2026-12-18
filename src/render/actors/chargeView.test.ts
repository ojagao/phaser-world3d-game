import { describe, expect, it } from 'vitest';
import { AURA, EMBER_FX, LOW_FLAME } from '../../config/feel/decals';
import { FLAME, SUPER } from '../../config/tuning';
import type { EmberState } from '../../sim/types';
import { auraRings, emberView, flightPosition, flightScale, lowFlameFlicker, warnView, windupEdge, windupRing, windupRingFade } from './chargeView';

const ember = (over: Partial<EmberState> = {}): EmberState => ({ id: 1, x: 0, z: 0, groundY: 2, value: 12, big: false, age: 5, ttl: null, ...over });

describe('emberView: 火種の見た目', () => {
  it('小火種は地面の上に浮かび、大火種はより高く大きい', () => {
    const s = emberView(ember(), 0);
    const b = emberView(ember({ big: true, value: 50 }), 0);
    expect(s.y).toBeGreaterThan(2);
    expect(b.y).toBeGreaterThan(s.y);
    expect(b.radius).toBeGreaterThan(s.radius);
    expect(s.radius * 2).toBeCloseTo(0.35, 2);
    expect(b.radius * 2).toBeCloseTo(0.8, 2);
  });
  it('現れた直後は小さく、popSec で等倍になる', () => {
    expect(emberView(ember({ age: 0 }), 0).scale).toBeLessThan(0.2);
    expect(emberView(ember({ age: EMBER_FX.popSec }), 0).scale).toBe(1);
  });
  it('落とした火種は色が違い、残りが少ないと点滅する (上下に動く alpha)', () => {
    const fresh = emberView(ember({ ttl: 8, age: 1 }), 0.01);
    expect(fresh.color).toBe(EMBER_FX.drop.color);
    expect(fresh.alpha).toBe(1);
    const alphas = new Set(Array.from({ length: 30 }, (_, i) => emberView(ember({ ttl: 8, age: 7 }), i * 0.017).alpha));
    expect(alphas.size).toBeGreaterThan(1);
  });
  it('普通の火種は点滅しない', () => {
    const alphas = new Set(Array.from({ length: 30 }, (_, i) => emberView(ember(), i * 0.017).alpha));
    expect([...alphas]).toEqual([1]);
  });
});

describe('warnView: 大火種の予告', () => {
  const warn = (t: number) => warnView({ id: 1, x: 0, z: 0, groundY: 0, t }, 0.1);
  it('柱は最初の 0.4 秒で伸びきる', () => {
    expect(warn(0).beamGrow).toBe(0);
    expect(warn(0.4).beamGrow).toBe(1);
    expect(warn(2).beamGrow).toBe(1);
  });
  it('地面の輪は予告が進むと縮む', () => {
    expect(warn(3).ringRadius).toBeLessThan(warn(0).ringRadius);
    expect(warn(3).ringRadius).toBeGreaterThan(0);
  });
});

describe('flightPosition: 拾われた火種の吸い込み', () => {
  const from = { x: 0, y: 1, z: 0 };
  const to = { x: 4, y: 2, z: 0 };
  it('始点から終点へ。途中で弧を描いて持ち上がる', () => {
    expect(flightPosition(from, to, 0)).toEqual(from);
    expect(flightPosition(from, to, 1).x).toBeCloseTo(4);
    expect(flightPosition(from, to, 1).y).toBeCloseTo(2);
    expect(flightPosition(from, to, 0.5).y).toBeGreaterThan(1.5);
  });
  it('単調に近づく (x は戻らない)', () => {
    const xs = Array.from({ length: 11 }, (_, i) => flightPosition(from, to, i / 10).x);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThanOrEqual(xs[i - 1] ?? 0);
  });
  it('縮みながら着く', () => {
    expect(flightScale(0)).toBe(1);
    expect(flightScale(1)).toBe(EMBER_FX.flight.endScale);
  });
});

describe('auraRings: 灯気の段の輪', () => {
  it('段 n は n 本。段 0 は 0 本', () => {
    expect([0, 1, 2, 3].map((l) => auraRings(l, 0.3).length)).toEqual([0, 1, 2, 3]);
  });
  it('外の輪ほど半径が大きく、範囲外の段は丸める', () => {
    const r = auraRings(3, 0).map((x) => x.radius);
    expect(r[0]).toBeLessThan(r[1] ?? 0);
    expect(r[1]).toBeLessThan(r[2] ?? 0);
    expect(auraRings(9, 0)).toHaveLength(3);
    expect(auraRings(-1, 0)).toHaveLength(0);
  });
  it('半径は呼吸で少し変わる', () => {
    const a = auraRings(1, 0)[0]?.radius ?? 0;
    const b = auraRings(1, 0.18)[0]?.radius ?? 0;
    expect(a).not.toBe(b);
    expect(Math.abs(a - b)).toBeLessThan(0.2);
  });
});

describe('windupRing: 奥義の構えの輪', () => {
  it('半径 SUPER.radius (7.5) まで広がり、明るくなる', () => {
    expect(windupRing(0).radius).toBeLessThan(1.5);
    expect(windupRing(SUPER.windup).radius).toBeCloseTo(SUPER.radius, 5);
    expect(windupRing(SUPER.windup).alpha).toBe(1);
    expect(windupRing(0).alpha).toBeLessThan(windupRing(SUPER.windup).alpha);
  });
  it('構えを超えても半径は頭打ち', () => {
    expect(windupRing(SUPER.windup * 3).radius).toBeCloseTo(SUPER.radius, 5);
  });
  it('広がる一方', () => {
    const r = Array.from({ length: 10 }, (_, i) => windupRing((i / 9) * SUPER.windup).radius);
    for (let i = 1; i < r.length; i++) expect(r[i]).toBeGreaterThanOrEqual(r[i - 1] ?? 0);
  });
});

describe('lowFlameFlicker: 風前の灯', () => {
  it('境目は FLAME.lowWarn (HUD と同じ値。feel の LOW_FLAME.below も一致)', () => {
    expect(LOW_FLAME.below).toBe(FLAME.lowWarn);
    expect(lowFlameFlicker(FLAME.lowWarn, 0.37, 4)).toEqual({ light: 1, glow: 1 });
    const swings = Array.from({ length: 100 }, (_, i) => lowFlameFlicker(FLAME.lowWarn - 0.5, i * 0.0173, 4).light);
    expect(Math.min(...swings)).toBeLessThan(1);
  });
  it('火力が 25 以上ならちらつかない', () => {
    expect(lowFlameFlicker(LOW_FLAME.below, 1.23, 4)).toEqual({ light: 1, glow: 1 });
    expect(lowFlameFlicker(80, 1.23, 4)).toEqual({ light: 1, glow: 1 });
  });
  it('25 未満では強くちらつく (倍率が大きく振れる)', () => {
    const lights = Array.from({ length: 200 }, (_, i) => lowFlameFlicker(10, i * 0.011, 4).light);
    expect(Math.max(...lights) - Math.min(...lights)).toBeGreaterThan(0.4);
    for (const v of lights) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThanOrEqual(1); }
  });
  it('火力が低いほど暗い側へ寄る', () => {
    const mean = (flame: number): number => Array.from({ length: 400 }, (_, i) => lowFlameFlicker(flame, i * 0.0137, 2).light).reduce((a, b) => a + b, 0) / 400;
    expect(mean(2)).toBeLessThan(mean(24));
  });
});

describe('windupEdge: 構えの縁 (巻き込まれる側への「逃げろ」の朱)', () => {
  it('構えの間ずっと見えていて、終わりに向けて濃くなる', () => {
    const a = (t: number): number => windupEdge(t, 0).alpha;
    expect(a(0)).toBeGreaterThanOrEqual(0.45);
    expect(a(SUPER.windup)).toBeGreaterThan(a(0));
    for (let i = 0; i <= 20; i++) {
      const e = windupEdge((i / 20) * SUPER.windup, i * 0.037);
      expect(e.alpha).toBeGreaterThan(0.3);
      expect(e.alpha).toBeLessThanOrEqual(1);
    }
  });
  it('点滅する (同じ構えの時刻でも実時間で明るさが変わる)', () => {
    const xs = Array.from({ length: 40 }, (_, i) => windupEdge(0.2, i * 0.021).alpha);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.1);
  });
  it('縁は通常の灯気の輪より太い (遠くからも読める)', () => {
    expect(windupEdge(0.2, 0).width).toBeGreaterThan(AURA.width);
  });
});

describe('windupRingFade: 広がる輪が縁に着くころは引く (朱の縁が白飛びしない)', () => {
  it('半ばまでは 1、縁に着く直前から下がって、着いたときは 0.4 以下', () => {
    expect(windupRingFade(0)).toBe(1);
    expect(windupRingFade(SUPER.windup * 0.5)).toBe(1);
    expect(windupRingFade(SUPER.windup)).toBeLessThanOrEqual(0.4);
    expect(windupRingFade(SUPER.windup)).toBeGreaterThan(0);
  });
  it('単調に下がる', () => {
    const v = Array.from({ length: 20 }, (_, i) => windupRingFade((i / 19) * SUPER.windup));
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThanOrEqual((v[i - 1] ?? 0) + 1e-12);
  });
});
