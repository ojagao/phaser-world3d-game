import { describe, expect, it } from 'vitest';
import { METEOR } from '../../config/tuning';
import { makeTestIsland } from '../testing';
import type { RoundState } from '../types';
import { tideLevelAt } from '../tideMath';
import { inputs, makeRound, ofType, player, run } from './coreFixtures.test';
import { stepRound } from './index';

function night(round: Parameters<typeof makeRound>[1] = {}, players: Parameters<typeof makeRound>[0] = {}) {
  const base = makeRound({ 0: { x: -8, z: 0 }, 1: { x: 5, z: 5 }, ...players }, { ids: [0, 1], ...round });
  return { ...base, config: { ...base.config, whim: 'meteor' as const }, nextMeteorAt: 0 };
}

describe('流星', () => {
  it('流星の夜だけ落ちる', () => {
    const s0 = { ...night(), config: { ...night().config, whim: 'none' as const }, nextMeteorAt: Infinity };
    expect(ofType(run(s0, 600).events, 'meteorWarn')).toHaveLength(0);
  });

  it('予告の2.2秒後に爆発する。半径は通常3.6', () => {
    const r = run(night(), 200);
    const warn = ofType(r.events, 'meteorWarn')[0];
    expect(warn).toBeDefined();
    expect(warn?.radius).toBe(3.6);
    expect(run(night(), 3).state.meteors[0]?.radius).toBe(3.6);
    let s: RoundState = night();
    let warnAt = -1;
    let boomAt = -1;
    for (let i = 0; i < 400 && boomAt < 0; i++) {
      const step = stepRound(s, inputs(), 1 / 60);
      s = step.state;
      if (warnAt < 0 && ofType(step.events, 'meteorWarn').length > 0) warnAt = s.time;
      if (ofType(step.events, 'explosion').some((e) => e.source === 'meteor')) boomAt = s.time;
    }
    expect(boomAt - warnAt).toBeGreaterThanOrEqual(METEOR.warn - 1e-6);
    expect(boomAt - warnAt).toBeLessThan(METEOR.warn + 2 / 60);
  });

  it('標的は首位 (leaderIds) の位置から3u以内に寄る', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const s0 = night({ round: {} });
      const withLeader = { ...s0, rng: seed * 104729, config: { ...s0.config, leaderIds: [1 as const] } };
      const w = ofType(run(withLeader, 3).events, 'meteorWarn')[0];
      expect(w).toBeDefined();
      expect(Math.hypot((w?.x ?? 0) - 5, (w?.z ?? 0) - 5)).toBeLessThanOrEqual(3 + 1e-6);
    }
  });

  it('陸地が120u²未満なら半径2.2 (MeteorState.radius と meteorWarn.radius)', () => {
    const level = 5.6;
    const s0 = night({ kind: 'cone', peak01: 0.9 }, { 0: { x: 3, z: 0 }, 1: { x: -3, z: 0 } });
    const tide = { ...s0.tide, stage: 3, level, fromLevel: level, toLevel: level, nextRiseAt: Infinity };
    const r = run({ ...s0, tide, island: { ...makeTestIsland({ kind: 'cone', peak01: 0.9 }), rocks: [] } }, 3);
    const warn = ofType(r.events, 'meteorWarn')[0];
    expect(warn?.radius).toBe(2.2);
    expect(r.state.meteors[0]?.radius).toBe(2.2);
  });

  it('爆発の外に陸地6u²が残らない位置には落ちない (見送って次は9秒後)', () => {
    const level = 7.7;
    const s0 = night({ kind: 'cone', peak01: 0.9 }, { 0: { x: 0, z: 0, flame: 100 }, 1: { x: 0.3, z: 0 } });
    const tide = { ...s0.tide, level, fromLevel: level, toLevel: level, nextRiseAt: Infinity };
    const r = run({ ...s0, tide }, 3);
    expect(ofType(r.events, 'meteorWarn')).toHaveLength(0);
    expect(r.state.meteors).toHaveLength(0);
    expect(r.state.nextMeteorAt).toBeGreaterThan(8.9);
    expect(r.state.nextMeteorAt).toBeLessThan(9.2);
  });

  it('サドンデス中は新しい流星が出ないが、予告中のものは落ちる', () => {
    const s0 = night();
    const sd = { ...s0, tide: { ...s0.tide, suddenDeath: true, nextRiseAt: Infinity } };
    expect(ofType(run(sd, 60).events, 'meteorWarn')).toHaveLength(0);
    const flying = { ...sd, meteors: [{ id: 5, x: 0, z: 0, groundY: 4.5, t: 2.19, radius: 3.6 }], nextMeteorAt: Infinity };
    const r = run(flying, 3);
    expect(ofType(r.events, 'explosion')).toHaveLength(1);
    expect(r.state.meteors).toHaveLength(0);
  });

  it('爆発は半径内の全員を吹き飛ばし、火力−15。by は null', () => {
    const s0 = night({}, { 0: { x: 0, z: 0 }, 1: { x: 8, z: 8 } });
    const flying = { ...s0, meteors: [{ id: 5, x: 1, z: 0, groundY: 4.5, t: 2.19, radius: 3.6 }], nextMeteorAt: Infinity };
    const r = run(flying, 1);
    const ex = ofType(r.events, 'explosion')[0];
    expect(ex?.source).toBe('meteor');
    expect(ex?.by).toBeNull();
    expect(player(r.state, 0).flame).toBe(85);
    expect(player(r.state, 1).flame).toBe(100);
    expect(player(r.state, 0).lastHitBy).toBeNull();
    expect(Math.hypot(player(r.state, 0).vx, player(r.state, 0).vz)).toBeGreaterThan(14);
    expect(tideLevelAt(0)).toBeGreaterThan(0);
  });
});
