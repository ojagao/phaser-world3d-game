// match のテスト用データ。本番コードからは import しない。
import { describe, expect, it } from 'vitest';
import { DEFAULT_MODS } from '../../config/tuning';
import { makeTestPlayer, makeTestRound } from '../testing';
import type {
  MatchConfig, ParticipantSpec, PlayerId, PlayerRoundStats, RoundState, TeamId,
} from '../types';

export const ZERO_STATS: PlayerRoundStats = {
  kos: 0, assists: 0, hitsDealt: 0, clashes: 0, waterEntries: 0, waterRecoveries: 0, damageTaken: 0, surviveTime: 0, embers: 0, snuffs: 0, supers: 0,
};

export function spec(id: PlayerId, team: TeamId = id, isBot = id !== 0): ParticipantSpec {
  return { id, team, isBot, botLevel: 'normal', botStyle: 'rusher', mods: DEFAULT_MODS };
}

export function makeConfig(overrides: Partial<MatchConfig> = {}): MatchConfig {
  return {
    mode: 'versus', teamMode: 'ffa', goal: 10, fixedRounds: null,
    participants: [spec(0), spec(1), spec(2), spec(3)],
    islandChoice: 'random', baseSeed: 1234, presets: null, whimOverride: null, rubberBand: true,
    ...overrides,
  };
}

/** 決着後の RoundState。ranking は [1位の組, 2位の組, …]。stats は id → 部分指定。 */
export function endedRound(
  ranking: readonly (readonly PlayerId[])[],
  opts: {
    readonly participants?: readonly ParticipantSpec[];
    readonly stats?: Partial<Record<PlayerId, Partial<PlayerRoundStats>>>;
    readonly whim?: 'none' | 'fog' | 'meteor';
    readonly roundIndex?: number;
    readonly endedAt?: number;
  } = {},
): RoundState {
  const participants = opts.participants ?? ranking.flat().map((id) => spec(id)).sort((a, b) => a.id - b.id);
  const ids = participants.map((p) => p.id);
  const base = makeTestRound({}, { ids });
  const players = participants.map((p) => makeTestPlayer({
    id: p.id, team: p.team, isBot: p.isBot, alive: false,
    stats: { ...ZERO_STATS, ...(opts.stats?.[p.id] ?? {}) },
  }));
  return {
    ...base,
    players,
    phase: 'ended',
    endedAt: opts.endedAt ?? 70,
    time: opts.endedAt ?? 70,
    ranking,
    config: { ...base.config, participants, whim: opts.whim ?? 'none', roundIndex: opts.roundIndex ?? 0 },
  };
}

describe('matchFixtures (他のテストが使う共有データ。*.test.ts なのは testing.ts を使うため)', () => {
  it('endedRound は参加者だけを詰めた決着後の状態を作る', () => {
    const r = endedRound([[2], [0]]);
    expect(r.players.map((p) => p.id)).toEqual([0, 2]);
    expect(r.phase).toBe('ended');
    expect(r.ranking).toEqual([[2], [0]]);
    expect(r.config.participants.map((p) => p.id)).toEqual([0, 2]);
  });
});
