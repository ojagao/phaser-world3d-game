import { describe, expect, it } from 'vitest';
import type { BotContext, BotDriver } from '../contracts/bots';
import { SIM_DT } from '../config/world';
import { DEFAULT_MODS } from '../config/tuning';
import { makeTestIsland } from '../sim/testing';
import type { BotLevel, BotStyle, ParticipantSpec, PlayerId, PlayerInput, RoundConfig } from '../sim/types';
import { createSession, fastForwardSession, stepSession, type SessionDeps } from './session';

interface Mem { readonly id: PlayerId; readonly calls: number; readonly level: BotLevel; readonly style: BotStyle; readonly seed: number }

const CTX: BotContext = { matchScores: [0, 0, 0, 0], rubberBand: false, humanTargetMul: 1, singleHunter: false };
const IDLE: PlayerInput = { moveX: 0, moveZ: 0, dash: false, burst: false };

/** 席ごとに決まった moveX を返す偽 BotDriver。呼ばれた回数を記憶に持つ。 */
function fakeDeps(log: PlayerId[] = []): SessionDeps<Mem> {
  const bots: BotDriver<Mem> = {
    createMemory: (id, level, style, seed) => ({ id, calls: 0, level, style, seed }),
    decide: (memory) => {
      log.push(memory.id);
      return { input: { ...IDLE, moveX: 0.1 * (memory.id + 1) }, memory: { ...memory, calls: memory.calls + 1 } };
    },
  };
  return { bots };
}

function spec(id: PlayerId, isBot: boolean, over: Partial<ParticipantSpec> = {}): ParticipantSpec {
  return { id, team: id, isBot, botLevel: 'normal', botStyle: 'rusher', mods: DEFAULT_MODS, ...over };
}

function config(ids: readonly PlayerId[], humans: readonly PlayerId[]): RoundConfig {
  return {
    seed: 7, roundIndex: 0, islandKind: 'twin', whim: 'none', tideInterval: 18,
    participants: ids.map((id) => spec(id, !humans.includes(id))), leaderIds: [], botGustInterval: 2.5,
  };
}

const island = makeTestIsland();

describe('session', () => {
  it('参加者の分だけ bot の記憶を作る (添字 = PlayerId、不参加は null)', () => {
    const s = createSession(fakeDeps(), config([0, 2], [0]), island, false, 5);
    expect(s.bots.map((m) => m?.id ?? null)).toEqual([0, null, 2, null]);
    expect(s.bots[2]?.level).toBe('normal');
    expect(s.running).toBe(true);
    expect(s.prev).toBe(s.curr);
  });
  it('null の席だけ decide が呼ばれる。人間の入力は正しい席に入る', () => {
    const log: PlayerId[] = [];
    const deps = fakeDeps(log);
    const s0 = createSession(deps, config([0, 1, 2, 3], [0, 2]), island, false, 1);
    const human: PlayerInput = { moveX: -1, moveZ: 0, dash: false, burst: false };
    const { session } = stepSession(deps, s0, [human, null, human, null], CTX);
    expect(log.sort()).toEqual([1, 3]);
    expect(session.bots[1]?.calls).toBe(1);
    expect(session.bots[0]?.calls).toBe(0);
    const p = (id: PlayerId) => session.curr.players.find((q) => q.id === id)!;
    expect(p(0).vx).toBeLessThan(0);   // 人間 (moveX −1) は左へ
    expect(p(2).vx).toBeLessThan(0);
    expect(p(1).vx).toBeGreaterThan(0);   // bot は席ごとの moveX (正) で右へ
    expect(p(3).vx).toBeGreaterThan(0);
    expect(session.prev).toBe(s0.curr);
    expect(session.curr.tick).toBe(1);
  });
  it('参加者が id 0 と 2 だけでも、入力は正しい席 (PlayerId) に入る', () => {
    const deps = fakeDeps();
    const s0 = createSession(deps, config([0, 2], [0]), island, false, 1);
    const { session } = stepSession(deps, s0, [IDLE, IDLE, null, IDLE], CTX);
    const bot = session.curr.players.find((p) => p.id === 2)!;
    expect(bot.vx).not.toBe(0);
    expect(session.curr.players.find((p) => p.id === 0)!.vx).toBe(0);
  });
  it('引数を書き換えず、同じ入力で同じ結果になる (決定性)', () => {
    const deps = fakeDeps();
    const s0 = createSession(deps, config([0, 1], [0]), island, true, 3);
    const run = () => {
      let s = s0;
      for (let i = 0; i < 120; i++) s = stepSession(deps, s, [IDLE, null, null, null], CTX).session;
      return s.curr;
    };
    expect(run()).toEqual(run());
    expect(s0.curr.tick).toBe(0);
    expect(s0.bots[1]?.calls).toBe(0);
  });
});

describe('fastForwardSession', () => {
  it('決着で止まる。人間の席は無入力、CPU の席は bot', () => {
    const deps = fakeDeps();
    const s0 = createSession(deps, config([0, 1], [0]), island, false, 2);
    const r = fastForwardSession(deps, s0, CTX, 600);
    expect(r.ended).toBe(true);
    expect(r.session.running).toBe(false);
    expect(r.session.curr.phase).toBe('ended');
    expect(r.eventCounts.roundEnd).toBe(1);
    expect(r.session.curr.time).toBeLessThan(600);
    expect(r.session.bots[0]?.calls).toBe(0);
    expect(r.session.bots[1]?.calls).toBeGreaterThan(0);
  });
  it('maxSeconds を超えない', () => {
    const deps = fakeDeps();
    const s0 = createSession(deps, config([0, 1], [0]), island, false, 2);
    const r = fastForwardSession(deps, s0, CTX, 1);
    expect(r.ended).toBe(false);
    expect(r.session.curr.tick).toBe(Math.round(1 / SIM_DT));
  });
  it('すでに決着していれば何もしない', () => {
    const deps = fakeDeps();
    const done = fastForwardSession(deps, createSession(deps, config([0, 1], [0]), island, false, 2), CTX, 600).session;
    const again = fastForwardSession(deps, done, CTX, 10);
    expect(again.session.curr.tick).toBe(done.curr.tick);
    expect(again.ended).toBe(true);
  });
});
