import { describe, expect, it } from 'vitest';
import { LIGHTS, PLAYER_COLORS, TEAM_COLORS } from '../../config/palette';
import { FLAME } from '../../config/tuning';
import type { PlayerId, TeamId } from '../../sim/types';
import { makeTestPlayer, makeTestRound } from '../../sim/testing';
import {
  computePose, footRingTint, hideAfterDeath, interpolatePlayer, isTeamMatch, lightParams, playerSlots, smoothRate, teamRingTint, victoryMotion, waterRingTint,
  type PoseInput, type PoseTransient,
} from './poseMath';

const input = (over: Partial<PoseInput> = {}): PoseInput => ({
  action: 'idle', actionT: 0, speed01: 0, grounded: true, vy: 0, inWater: false, drown01: 0, alive: true, flame: 100, ...over,
});
const still = (over: Partial<PoseTransient> = {}): PoseTransient => ({
  sinceHit: Infinity, sinceLand: Infinity, hitDirX: 0, hitDirZ: 0, frozen: false, ...over,
});
const closeTo = (got: readonly number[], want: readonly number[]): void => { want.forEach((w, i) => expect(got[i]).toBeCloseTo(w, 9)); };
const times = Array.from({ length: 200 }, (_, i) => i * 0.037);

describe('computePose: 状態ごとの値 (B-7)', () => {
  it('待機は 1,1,1 で、y が sin(t×3)×0.03 の範囲で上下する', () => {
    const offsets = times.map((t) => computePose(input(), still(), t, 1).offsetY);
    const p = computePose(input(), still(), 0.4, 1);
    expect([p.scaleX, p.scaleY, p.scaleZ]).toEqual([1, 1, 1]);
    expect(p.leanX).toBe(0);
    expect(Math.max(...offsets)).toBeGreaterThan(0.02);
    expect(Math.min(...offsets)).toBeLessThan(-0.02);
    expect(Math.max(...offsets.map(Math.abs))).toBeLessThanOrEqual(0.03 + 1e-9);
  });

  it('移動は速度に比例して前傾する (最高速で −0.18)', () => {
    expect(computePose(input({ speed01: 1 }), still(), 0, 1).leanX).toBeCloseTo(-0.18, 6);
    expect(computePose(input({ speed01: 0.5 }), still(), 0, 1).leanX).toBeCloseTo(-0.09, 6);
  });

  it('ダッシュで z が伸びて x,y が縮み、前傾が −0.45 になる (入り 0.04 秒)', () => {
    const full = computePose(input({ action: 'dash', actionT: 0.1, speed01: 1 }), still(), 0, 1);
    expect(full.scaleZ).toBeCloseTo(1.38, 6);
    expect(full.scaleX).toBeCloseTo(0.82, 6);
    expect(full.scaleY).toBeCloseTo(0.82, 6);
    expect(full.leanX).toBeCloseTo(-0.45, 6);
    const half = computePose(input({ action: 'dash', actionT: 0.02, speed01: 1 }), still(), 0, 1);
    expect(half.scaleZ).toBeGreaterThan(1);
    expect(half.scaleZ).toBeLessThan(1.38);
    expect(computePose(input({ action: 'dash', actionT: 0, speed01: 1 }), still(), 0, 1).scaleZ).toBeCloseTo(1, 6);
  });

  it('ジャンプ上昇は (0.9, 1.2, 0.9)', () => {
    const p = computePose(input({ grounded: false, vy: 5 }), still(), 0, 1);
    expect([p.scaleX, p.scaleY, p.scaleZ]).toEqual([0.9, 1.2, 0.9]);
    const q = computePose(input({ grounded: false, vy: 3 }), still(), 0, 1);
    expect(q.scaleY).toBeCloseTo(1.2, 6);
  });

  it('着地は (1.3, 0.6, 1.3) から始まり、0.22 秒後に 1 に戻る', () => {
    const p0 = computePose(input(), still({ sinceLand: 0 }), 0, 1);
    closeTo([p0.scaleX, p0.scaleY, p0.scaleZ], [1.3, 0.6, 1.3]);
    for (const s of [0.22, 0.3, 1]) {
      const p = computePose(input(), still({ sinceLand: s }), 0, 1);
      closeTo([p.scaleX, p.scaleY, p.scaleZ], [1, 1, 1]);
    }
    const mid = computePose(input(), still({ sinceLand: 0.11 }), 0, 1);
    expect(mid.scaleY).toBeGreaterThan(0.6);
  });

  it('被弾直後に flash が 1 (0.08 秒)、glow も 1、そのあと 0 に戻る', () => {
    const hit = computePose(input(), still({ sinceHit: 0.01, hitDirX: 1 }), 0, 1);
    expect(hit.flash).toBe(1);
    expect(hit.glow).toBe(1);
    expect(hit.scaleY).toBeLessThan(1);
    expect(computePose(input(), still({ sinceHit: 0.08 }), 0, 1).flash).toBe(0);
    expect(computePose(input(), still({ sinceHit: 0.3 }), 0, 1).rollZ).toBeCloseTo(0, 9);
    const rolls = times.filter((t) => t < 0.3).map((t) => computePose(input(), still({ sinceHit: t, hitDirX: 1 }), 0, 1).rollZ);
    expect(Math.max(...rolls.map(Math.abs))).toBeGreaterThan(0.2);
    expect(Math.max(...rolls.map(Math.abs))).toBeLessThanOrEqual(0.5 + 1e-9);
  });

  it('ヒットストップ中は offsetY を ±0.05 以内でずらす', () => {
    const base = computePose(input(), still(), 1, 1).offsetY;
    const shaken = times.map((t) => computePose(input(), still({ frozen: true }), t, 1).offsetY - computePose(input(), still(), t, 1).offsetY);
    expect(Math.max(...shaken.map(Math.abs))).toBeLessThanOrEqual(0.05 + 1e-9);
    expect(Math.max(...shaken.map(Math.abs))).toBeGreaterThan(0.01);
    expect(Number.isFinite(base)).toBe(true);
  });

  it('水中は ±0.06 で浮き、rollZ ±0.15、glow はちらついて 0.3 を下回らない', () => {
    const ps = times.map((t) => computePose(input({ inWater: true, drown01: 0.5 }), still(), t, 1));
    expect(Math.max(...ps.map((p) => Math.abs(p.offsetY)))).toBeLessThanOrEqual(0.06 + 1e-9);
    expect(Math.max(...ps.map((p) => Math.abs(p.rollZ)))).toBeLessThanOrEqual(0.15 + 1e-9);
    expect(Math.min(...ps.map((p) => p.glow))).toBeGreaterThanOrEqual(0.3 - 1e-9);
    expect(Math.max(...ps.map((p) => p.glow)) - Math.min(...ps.map((p) => p.glow))).toBeGreaterThan(0.1);
  });

  it('消灯で glow 0、(1.15, 0.2, 1.15) に潰れ、0.8 秒で 0.6u 沈む', () => {
    const dead = computePose(input({ alive: false }), { ...still(), sinceDeath: 0.12 }, 0, 1);
    expect(dead.glow).toBe(0);
    closeTo([dead.scaleX, dead.scaleY, dead.scaleZ], [1.15, 0.2, 1.15]);
    expect(computePose(input({ alive: false }), { ...still(), sinceDeath: 0.92 }, 0, 1).offsetY).toBeCloseTo(-0.6, 6);
    expect(computePose(input({ alive: false }), { ...still(), sinceDeath: 0.5 }, 0, 1).offsetY).toBeLessThan(0);
    expect(computePose(input({ alive: false }), still(), 0, 1).glow).toBe(0);
    expect(computePose(input({ alive: false }), { ...still(), sinceDeath: 0 }, 0, 1).scaleY).toBeCloseTo(1, 6);
  });

  it('生存中の glow は、どの状態でも 0.3 以上', () => {
    const actions = ['idle', 'dash', 'waterSkip', 'burstStartup', 'recover', 'hitstun'] as const;
    for (const action of actions) {
      for (const inWater of [false, true]) {
        for (const t of times) {
          const p = computePose(input({ action, inWater, drown01: 0.9, actionT: t, speed01: 0.5 }), still({ sinceHit: t % 0.5 }), t, 3);
          expect(p.glow).toBeGreaterThanOrEqual(0.3 - 1e-9);
        }
      }
    }
  });

  it('footPhase は速度 0 で進まず、速いほど速く進む', () => {
    const phase = (speed01: number, t: number) => computePose(input({ speed01 }), still(), t, 1).footPhase;
    expect(phase(0, 5) - phase(0, 1)).toBeCloseTo(0, 9);
    expect(phase(1, 2) - phase(1, 1)).toBeGreaterThan(phase(0.5, 2) - phase(0.5, 1));
  });
});

describe('smoothRate', () => {
  it('通常は 14、上昇中は 20、着地・被弾・消灯は null (直接)', () => {
    expect(smoothRate(input(), still())).toBe(14);
    expect(smoothRate(input({ vy: 3, grounded: false }), still())).toBe(20);
    expect(smoothRate(input(), still({ sinceLand: 0.1 }))).toBeNull();
    expect(smoothRate(input(), still({ sinceHit: 0.1 }))).toBeNull();
    expect(smoothRate(input({ alive: false }), still())).toBeNull();
    expect(smoothRate(input({ action: 'dash' }), still())).toBeNull();
  });
});

describe('victoryMotion', () => {
  it('小ジャンプ (0〜0.6) を繰り返し、最初の 1 秒で 1 回転する', () => {
    const ms = times.map((t) => victoryMotion(t, 1));
    expect(Math.min(...ms.map((m) => m.offsetY))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ms.map((m) => m.offsetY))).toBeLessThanOrEqual(0.6 + 1e-9);
    expect(Math.max(...ms.map((m) => m.offsetY))).toBeGreaterThan(0.4);
    expect(victoryMotion(1, 1).yaw).toBeCloseTo(Math.PI * 2, 6);
    expect(victoryMotion(0, 1).yaw).toBeCloseTo(0, 6);
  });
});

describe('lightParams (C-4)', () => {
  it('火力 100 と 5 で半径 7 と 3.675', () => {
    expect(lightParams(100, 0, 1, false).radius).toBeCloseTo(7, 9);
    expect(lightParams(5, 0, 1, false).radius).toBeCloseTo(3.675, 9);
  });
  it('ちらつきの境目は FLAME.lowWarn (HUD の風前の灯と同じ値)', () => {
    expect(LIGHTS.player.flickerBelow).toBe(FLAME.lowWarn);
    const base = LIGHTS.player.intensityBase + LIGHTS.player.intensityPerFlame * (FLAME.lowWarn / 100);
    for (const t of times) expect(lightParams(FLAME.lowWarn, t, 2, false).intensity).toBeCloseTo(base, 9);
    expect(times.some((t) => Math.abs(lightParams(FLAME.lowWarn - 1, t, 2, false).intensity - (base - LIGHTS.player.intensityPerFlame * 0.01)) > 1e-4)).toBe(true);
  });
  it('強度は intensityBase + intensityPerFlame×火力/100 (lowWarn 以上は安定)', () => {
    const { intensityBase: b, intensityPerFlame: k } = LIGHTS.player;
    expect(lightParams(100, 0, 1, false).intensity).toBeCloseTo(b + k, 9);
    expect(lightParams(50, 0.3, 1, false).intensity).toBeCloseTo(b + k * 0.5, 9);
    expect(lightParams(50, 9.9, 1, false).intensity).toBeCloseTo(b + k * 0.5, 9);
  });
  it('火力 lowWarn (25) 未満はちらつくが、±25% 以内', () => {
    const base = LIGHTS.player.intensityBase + LIGHTS.player.intensityPerFlame * 0.2;
    const xs = times.map((t) => lightParams(20, t, 2, false).intensity);
    expect(new Set(xs.map((x) => x.toFixed(4))).size).toBeGreaterThan(20);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(base * 0.75 - 1e-9);
      expect(x).toBeLessThanOrEqual(base * 1.25 + 1e-9);
    }
  });
  it('濃霧で半径 +1.5', () => {
    expect(lightParams(100, 0, 1, true).radius).toBeCloseTo(8.5, 9);
    expect(lightParams(5, 0, 1, true).radius).toBeCloseTo(3.675 + 1.5, 9);
  });
});

describe('interpolatePlayer', () => {
  const a = makeTestPlayer({ x: 0, y: 1, z: 2, facing: 0.5 });
  const b = makeTestPlayer({ x: 10, y: 3, z: -2, facing: 1.5 });
  it('alpha 0 / 0.5 / 1', () => {
    expect(interpolatePlayer(a, b, 0)).toEqual({ x: 0, y: 1, z: 2, facing: 0.5 });
    expect(interpolatePlayer(a, b, 0.5)).toEqual({ x: 5, y: 2, z: 0, facing: 1 });
    expect(interpolatePlayer(a, b, 1)).toEqual({ x: 10, y: 3, z: -2, facing: 1.5 });
  });
  it('向きは −π と π をまたぐとき最短で回る', () => {
    const p = makeTestPlayer({ facing: Math.PI - 0.1 });
    const q = makeTestPlayer({ facing: -Math.PI + 0.1 });
    const mid = interpolatePlayer(p, q, 0.5).facing;
    expect(Math.abs(Math.abs(mid) - Math.PI)).toBeLessThan(1e-9);
    const quarter = interpolatePlayer(p, q, 0.25).facing;
    expect(quarter).toBeCloseTo(Math.PI - 0.05, 9);
    const back = interpolatePlayer(q, p, 0.25).facing;
    expect(back).toBeCloseTo(-Math.PI + 0.05, 9);
  });
});

describe('footRingTint / waterRingTint', () => {
  const channels = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  it('ダッシュ可能で元の色、不可で各成分が 0.4 倍', () => {
    const c = PLAYER_COLORS[0];
    expect(footRingTint(c, true)).toBe(c);
    const dark = channels(footRingTint(c, false));
    channels(c).forEach((v, i) => expect(Math.abs((dark[i] ?? 0) - v * 0.4)).toBeLessThanOrEqual(1));
  });
  it('水中リング: drown01 が大きいほど明滅が速い', () => {
    const flips = (d: number): number => {
      let n = 0;
      let prev = 0;
      for (let i = 0; i < 4000; i++) {
        const v = channels(waterRingTint(0xffffff, d, i / 1000))[0] ?? 0;
        if (i > 0 && (v - 190) * (prev - 190) < 0) n++;
        prev = v;
      }
      return n;
    };
    expect(flips(1)).toBeGreaterThan(flips(0) * 1.8);
  });
  it('最も暗いときでも元の色の 0.5 倍以上', () => {
    const c = 0xff8040;
    for (const d of [0, 0.5, 1]) {
      for (let i = 0; i < 500; i++) {
        const t = channels(waterRingTint(c, d, i * 0.013));
        channels(c).forEach((v, k) => {
          expect(t[k] ?? 0).toBeGreaterThanOrEqual(Math.floor(v * 0.5));
          expect(t[k] ?? 0).toBeLessThanOrEqual(v);
        });
      }
    }
  });
});

describe('playerSlots (id でモデルを引く)', () => {
  it('id 0 と 2 だけの試合で、id 2 は 3 番目のスロット (3P のモデル) に入る', () => {
    const state = makeTestRound({}, { ids: [0, 2] });
    const slots = playerSlots(state);
    expect(slots).toHaveLength(4);
    expect(slots[0]?.id).toBe(0);
    expect(slots[1]).toBeNull();
    expect(slots[2]?.id).toBe(2);
    expect(slots[3]).toBeNull();
    const spawn2 = state.island.spawns[2];
    expect(slots[2]?.x).toBe(spawn2?.x);
    expect(slots[2]?.z).toBe(spawn2?.z);
    expect(state.players[1]?.id).toBe(2);
  });
});

describe('isTeamMatch / teamRingTint (チーム戦の外周リング)', () => {
  const p = (id: number, team: number) => ({ id: id as PlayerId, team: team as TeamId });
  it('個人戦 (team が id と同じで全員別) は false', () => {
    expect(isTeamMatch([p(0, 0), p(1, 1), p(2, 2), p(3, 3)])).toBe(false);
    expect(isTeamMatch([p(0, 0), p(2, 2)])).toBe(false);
  });
  it('2 対 2 と協力 (team が重なる / id と食い違う) は true', () => {
    expect(isTeamMatch([p(0, 0), p(1, 0), p(2, 1), p(3, 1)])).toBe(true);
    expect(isTeamMatch([p(0, 0), p(1, 0), p(2, 1)])).toBe(true);
    expect(isTeamMatch([p(1, 0), p(2, 1)])).toBe(true);
  });
  it('色は TEAM_COLORS (team 0 = 白、それ以外 = 紫)', () => {
    expect(teamRingTint(0)).toBe(TEAM_COLORS[0]);
    expect(teamRingTint(1)).toBe(TEAM_COLORS[1]);
  });
});

describe('改訂9の姿勢', () => {
  it('奥義の構え: 沈み込んで広がる。発動: 上へ伸びる', () => {
    const wind = computePose(input({ action: 'superWindup', actionT: 0.45 }), still(), 1, 1);
    expect(wind.scaleY).toBeLessThan(0.9);
    expect(wind.glow).toBeGreaterThan(1);
    const rel = computePose(input({ action: 'superRelease', actionT: 0 }), still(), 1, 1);
    expect(rel.scaleY).toBeGreaterThan(1.1);
    const later = computePose(input({ action: 'superRelease', actionT: 0.4 }), still(), 1, 1);
    expect(later.scaleY).toBeCloseTo(1, 1);
  });
  it('吹き消しの消灯: 横へ倒れ、そのあと沈む。水没の消灯は倒れない', () => {
    const snuffed = (t: number) => computePose(input({ alive: false }), still({ sinceDeath: t, snuffed: true }), 1, 1);
    expect(snuffed(0).rollZ).toBeCloseTo(0, 9);
    expect(snuffed(0.4).rollZ).toBeGreaterThan(1.2);
    expect(snuffed(0.4).offsetY).toBeGreaterThan(0);
    expect(snuffed(1.3).offsetY).toBeLessThan(0);
    expect(snuffed(0.4).glow).toBe(0);
    const water = computePose(input({ alive: false }), still({ sinceDeath: 0.4 }), 1, 1);
    expect(water.rollZ).toBe(0);
  });
  it('本体を隠す時刻は倒れる分だけ吹き消しのほうが遅い', () => {
    expect(hideAfterDeath(true)).toBeGreaterThan(hideAfterDeath(false));
  });
});
