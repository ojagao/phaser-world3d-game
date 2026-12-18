import { describe, expect, it } from 'vitest';
import { makeTestIsland, makeTestPlayer, makeTestRound } from '../../sim/testing';
import { computePose } from './poseMath';
import { poseInputOf } from './playerAnim';
import { EVENT_NAMES, STATE_NAMES, WATER_SPOT, eventFor, scriptPlayer, stateEvents } from './sandboxScript';
import { heightAt } from '../../sim/heightfield';
import { planFx } from './fxRouter';

const island = makeTestIsland();
const base = makeTestPlayer({ id: 0, x: -6, z: -6, y: heightAt(island, -6, -6) });

describe('sandbox の台本', () => {
  it('各状態が対応するアクションを作る', () => {
    const at = (s: number, t = 0.1) => ({ ...base, ...scriptPlayer(s, t, base, island, 1.44) });
    expect(at(0).action).toBe('idle');
    expect(Math.hypot(at(1).vx, at(1).vz)).toBeGreaterThan(5);
    expect(at(2, 0.1).action).toBe('dash');
    expect(at(3).action).toBe('burstStartup');
    expect(at(4).grounded).toBe(false);
    expect(at(5).action).toBe('hitstun');
    expect(at(6).inWater).toBe(true);
    expect(at(7).alive).toBe(false);
    expect(at(8).ghost).not.toBeNull();
        expect(at(9).charge).toBe(40);
    expect(at(10).charge).toBe(70);
    expect(at(11).charge).toBe(100);
    expect(at(12, 0.2).action).toBe('superWindup');
    expect(at(12, 0.6).action).toBe('superRelease');
    expect(at(13).flame).toBeLessThan(25);
    expect(at(14, 0.5).alive).toBe(true);
    expect(at(14, 2).alive).toBe(false);
    expect(STATE_NAMES).toHaveLength(15);
  });

  it('水中の状態の足場は水位より低い (リングは水中リングになる)', () => {
    expect(heightAt(island, WATER_SPOT.x, WATER_SPOT.z)).toBeLessThan(1.44);
  });

  it('各状態で姿勢が決まり、有限の値になる', () => {
    for (let s = 0; s < STATE_NAMES.length; s++) {
      for (const t of [0, 0.3, 0.9, 2]) {
        const p = { ...base, ...scriptPlayer(s, t, base, island, 1.44) };
        const pose = computePose(poseInputOf(p), { sinceHit: Infinity, sinceLand: Infinity, hitDirX: 0, hitDirZ: 0, frozen: false }, t, 1);
        expect(Number.isFinite(pose.scaleY + pose.leanX + pose.offsetY + pose.glow)).toBe(true);
      }
    }
  });

  it('キーのイベントは演出計画に変換でき、victoryFirework だけ null', () => {
    const round = makeTestRound();
    const scene = { p1: round.players[0] ?? base, p2: round.players[1] ?? base, island, level: 1.44 };
    const ctx = { colorOf: () => 0xffffff, groundAt: () => 1, waterLevel: 1.44, posOf: () => ({ x: 0, y: 1, z: 0 }) };
    EVENT_NAMES.forEach((name, i) => {
      const e = eventFor(i, scene);
      if (name === 'victoryFirework') expect(e).toBeNull();
      else expect(planFx(e as NonNullable<typeof e>, ctx).length, name).toBeGreaterThan(0);
    });
  });

  it('奥義と吹き消しの状態は周期ごとに対応するイベントを出す', () => {
    const types = (s: number, t: number, prev: number) => stateEvents(s, t, prev, base, 1.44).map((e) => e.type);
    expect(types(12, 2.3, 2.1)).toEqual(['superWindup']);
    expect(types(12, 0.47, 0.43)).toEqual(['superRelease', 'superHit']);
    expect(types(12, 1, 0.9)).toEqual([]);
    expect(stateEvents(14, 1.41, 1.39, base, 1.44).map((e) => (e.type === 'extinguish' ? e.cause : e.type))).toEqual(['snuffed']);
    expect(types(14, 1, 0.9)).toEqual([]);
  });

  it('状態に入った瞬間のイベント (消灯と入水)', () => {
    expect(stateEvents(7, 0, -1, base, 1.44)[0]?.type).toBe('extinguish');
    expect(stateEvents(6, 0, -1, base, 1.44)[0]?.type).toBe('splash');
    expect(stateEvents(0, 1, 0.9, base, 1.44)).toEqual([]);
    expect(stateEvents(5, 1.3, 1.1, base, 1.44)[0]?.type).toBe('dashHit');
  });
});
