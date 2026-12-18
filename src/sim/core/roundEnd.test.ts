import { describe, expect, it } from 'vitest';
import { aliveTeams } from './index';
import { inputs, makeRound, ofType, player, pulse, run } from './coreFixtures.test';
import type { PlayerState } from '../types';

const ramp = (players: Parameters<typeof makeRound>[0], ids: Parameters<typeof makeRound>[1]) =>
  makeRound(players, { kind: 'ramp', slopeDeg: 20, ...ids });

const dying = (extra: Partial<PlayerState> = {}): Partial<PlayerState> => ({ x: -14, z: 0, inWater: true, drown: 1.59, ...extra });
const safe = (x: number, z = 10): Partial<PlayerState> => ({ x, z });

describe('決着', () => {
  it('最後の1人になったら roundEnd。ranking は [1位の組, 2位の組, …]', () => {
    const s0 = ramp({ 0: safe(5), 1: dying() }, { ids: [0, 1] });
    const r = run(s0, 3);
    const end = ofType(r.events, 'roundEnd');
    expect(end).toHaveLength(1);
    expect(end[0]?.ranking).toEqual([[0], [1]]);
    expect(end[0]?.winnerTeam).toBe(0);
    expect(r.state.phase).toBe('ended');
    expect(r.state.endedAt).not.toBeNull();
    expect(r.state.ranking).toEqual([[0], [1]]);
    expect(ofType(r.events, 'extinguish')[0]?.last).toBe(true);
  });

  it('途中の消灯は last: false。順位は消灯が遅い順', () => {
    let s = ramp({ 0: safe(5), 1: dying({ drown: 1.0 }), 2: dying({ z: 3, drown: 1.5 }) }, { ids: [0, 1, 2] });
    const r = run(s, 60);
    s = r.state;
    const ext = ofType(r.events, 'extinguish');
    expect(ext.map((e) => e.id)).toEqual([2, 1]);
    expect(ext[0]?.last).toBe(false);
    expect(ext[1]?.last).toBe(true);
    expect(s.ranking).toEqual([[0], [1], [2]]);
  });

  it('同じ tick の同時消灯は同順位。全員が同時なら全員が1位 (winnerTeam は null)', () => {
    const s0 = ramp({ 0: dying(), 1: dying({ z: 3 }) }, { ids: [0, 1] });
    const r = run(s0, 3);
    const end = ofType(r.events, 'roundEnd')[0];
    expect(end?.ranking).toEqual([[0, 1]]);
    expect(end?.winnerTeam).toBeNull();
    expect(ofType(r.events, 'extinguish').every((e) => e.last)).toBe(true);
    const three = ramp({ 0: safe(5), 1: dying({ drown: 1.0 }), 2: dying({ z: 3, drown: 1.0 }) }, { ids: [0, 1, 2] });
    expect(run(three, 60).state.ranking).toEqual([[0], [1, 2]]);
  });

  it('チーム戦は1チームだけ残ったら決着。残りの組の人数が複数でもよい', () => {
    const teams = (alive: number[]) => ramp({
      0: { ...safe(5), team: 0 }, 1: { ...safe(8), team: 0 },
      2: alive.includes(2) ? { ...safe(-5), team: 1 } : { ...dying(), team: 1 },
    }, { ids: [0, 1, 2] });
    const r = run(teams([]), 3);
    expect(ofType(r.events, 'roundEnd')[0]?.winnerTeam).toBe(0);
    expect(r.state.ranking[0]).toEqual([0, 1]);
    const oneOfTeam = ramp({ 0: { ...dying(), team: 0 }, 1: { ...safe(8), team: 0 }, 2: { ...safe(-5), team: 1 } }, { ids: [0, 1, 2] });
    const cont = run(oneOfTeam, 3);
    expect(cont.state.phase).toBe('fight');
    expect(aliveTeams(cont.state)).toEqual([0, 1]);
  });

  it('決着後は潮・アイテム・流星・被弾を止め、移動だけできる', () => {
    const s0 = ramp({ 0: safe(5), 1: dying() }, { ids: [0, 1] });
    const ended = run(s0, 3).state;
    const level = ended.tide.level;
    const later = run({ ...ended, tide: { ...ended.tide, nextRiseAt: 0 }, nextItemAt: 0 }, 120, () => inputs({ 0: { moveX: 1 } }));
    expect(later.state.tide.level).toBe(level);
    expect(later.state.items).toHaveLength(0);
    expect(player(later.state, 0).x).toBeGreaterThan(player(ended, 0).x + 5);
    expect(ofType(later.events, 'roundEnd')).toHaveLength(0);
  });

  it('決着後は被弾しない。ダッシュ中だった人は止まる', () => {
    const s0 = makeRound({ 0: { x: 0, z: 0, action: 'dash', dashDirX: 1, dashDirZ: 0, vx: 16 }, 1: { x: 1.8, z: 0 } }, { ids: [0, 1] });
    const ended = { ...s0, phase: 'ended' as const, endedAt: 1 };
    const r = run(ended, 60, pulse({ 0: { dash: true } }));
    expect(ofType(r.events, 'dashHit')).toHaveLength(0);
    expect(player(r.state, 1).flame).toBe(100);
    expect(player(r.state, 0).action).toBe('idle');
    expect(player(r.state, 0).x).toBeLessThan(12);
  });

  it('決着後は消灯タイマーが止まる', () => {
    const s0 = ramp({ 0: safe(5), 1: dying() }, { ids: [0, 1] });
    const ended = run(s0, 3).state;
    const alive = { ...ended, players: ended.players.map((p) => (p.id === 0 ? { ...p, x: -14, z: 0, drown: 1.0, inWater: true } : p)) };
    const r = run(alive, 120);
    expect(player(r.state, 0).alive).toBe(true);
    expect(player(r.state, 0).drown).toBe(1.0);
    expect(ofType(r.events, 'extinguish')).toHaveLength(0);
  });

  it('生存者の surviveTime は決着の時刻、消灯者は消灯の時刻', () => {
    const s0 = { ...ramp({ 0: safe(5), 1: dying() }, { ids: [0, 1] }), time: 20 };
    const r = run(s0, 3);
    expect(player(r.state, 1).stats.surviveTime).toBeCloseTo(20 + 1 / 60, 3);
    expect(player(r.state, 0).stats.surviveTime).toBeCloseTo(20 + 1 / 60, 3);
  });
});
