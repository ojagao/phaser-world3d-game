import { describe, expect, it } from 'vitest';
import { JOURNEY_NIGHTS } from '../config/journey';
import { journeyMatchConfig, journeyStars, journeyWon } from './journey';
import { createMatch, nextRoundConfig } from '../sim/match';
import { endedRound, ZERO_STATS } from '../sim/match/matchFixtures.test';
import type { PlayerId, PlayerRoundStats, RoundSummary } from '../sim/types';
import { scoreRound } from '../sim/match';

function summaryOf(
  ranking: readonly (readonly PlayerId[])[],
  stats: Partial<PlayerRoundStats> = {},
): RoundSummary {
  const final = endedRound(ranking, { stats: { 0: stats } });
  return scoreRound(createMatch(journeyMatchConfig(1, 1)), final).summary;
}

describe('journeyMatchConfig: 6夜の設定が A-4 の表どおり', () => {
  const expected = [
    ['twin', 'none', 16, [['easy', 'rusher'], ['easy', 'camper'], ['easy', 'opportunist']]],
    ['crescent', 'fog', 16, [['easy', 'rusher'], ['normal', 'opportunist'], ['normal', 'camper']]],
    ['atoll', 'meteor', 16, [['easy', 'rusher'], ['normal', 'camper'], ['normal', 'opportunist']]],
    ['twin', 'none', 13, [['normal', 'rusher'], ['normal', 'rusher'], ['normal', 'opportunist']]],
    ['crescent', 'fog', 13, [['easy', 'camper'], ['normal', 'opportunist'], ['hard', 'camper']]],
    ['atoll', 'meteor', 13, [['normal', 'rusher'], ['normal', 'opportunist'], ['hard', 'camper']]],
  ] as const;

  it.each(expected.map((e, i) => [i + 1, ...e] as const))('第%d夜', (night, island, whim, tide, bots) => {
    const cfg = journeyMatchConfig(night, 777);
    expect(cfg).toMatchObject({ mode: 'journey', teamMode: 'ffa', fixedRounds: 1, whimOverride: null, rubberBand: false, baseSeed: 777 });
    expect(cfg.participants.map((p) => [p.id, p.team, p.isBot])).toEqual([[0, 0, false], [1, 1, true], [2, 2, true], [3, 3, true]]);
    expect(cfg.participants.slice(1).map((p) => [p.botLevel, p.botStyle])).toEqual(bots);
    const rc = nextRoundConfig(createMatch(cfg));
    expect([rc.islandKind, rc.whim, rc.tideInterval]).toEqual([island, whim, tide]);
    expect(rc.botGustInterval).toBe(4);
  });

  it('夜が違えば種も違い、同じ入力なら同じ', () => {
    const seed = (n: number): number => nextRoundConfig(createMatch(journeyMatchConfig(n, 5))).seed;
    expect(seed(1)).toBe(seed(1));
    expect(seed(1)).not.toBe(seed(2));
  });

  it('範囲外の夜は 1〜6 に丸める', () => {
    expect(journeyMatchConfig(0, 1).presets).toEqual(journeyMatchConfig(1, 1).presets);
    expect(journeyMatchConfig(9, 1).presets).toEqual(journeyMatchConfig(6, 1).presets);
  });
});

describe('journeyWon', () => {
  it('第1〜2夜は2位も勝ち、3位は負け', () => {
    for (const night of [1, 2]) {
      expect(journeyWon(summaryOf([[1], [0], [2], [3]]), 0, night)).toBe(true);
      expect(journeyWon(summaryOf([[1], [2], [0], [3]]), 0, night)).toBe(false);
    }
  });
  it('第3夜からは1位だけ', () => {
    for (const night of [3, 4, 5, 6]) {
      expect(journeyWon(summaryOf([[0], [1], [2], [3]]), 0, night)).toBe(true);
      expect(journeyWon(summaryOf([[1], [0], [2], [3]]), 0, night)).toBe(false);
    }
    expect(JOURNEY_NIGHTS.map((n) => n.winRank)).toEqual([2, 2, 1, 1, 1, 1]);
  });
  it('同着1位は1位扱い、同着2位は2位扱い', () => {
    expect(journeyWon(summaryOf([[0, 1], [2], [3]]), 0, 6)).toBe(true);
    expect(journeyWon(summaryOf([[1], [0, 2], [3]]), 0, 1)).toBe(true);
    expect(journeyWon(summaryOf([[1], [2], [0, 3]]), 0, 1)).toBe(false);
  });
  it('順位に居なければ負け', () => {
    expect(journeyWon(summaryOf([[1], [2]]), 0, 1)).toBe(false);
  });
});

describe('journeyStars', () => {
  const win = [[0], [1], [2], [3]] as const;
  it('負けは 0', () => {
    expect(journeyStars(summaryOf([[1], [2], [0], [3]], { kos: 3 }), 0, 3)).toBe(0);
  });
  it('勝利 ★1、一度も入水しなければ +1、KO 2以上で +1', () => {
    const wet = { ...ZERO_STATS, waterEntries: 1 };
    expect(journeyStars(summaryOf(win, wet), 0, 3)).toBe(1);
    expect(journeyStars(summaryOf(win, { ...wet, kos: 1 }), 0, 3)).toBe(1);
    expect(journeyStars(summaryOf(win, { ...wet, kos: 2 }), 0, 3)).toBe(2);
    expect(journeyStars(summaryOf(win, { waterEntries: 0 }), 0, 3)).toBe(2);
    expect(journeyStars(summaryOf(win, { waterEntries: 0, kos: 2 }), 0, 3)).toBe(3);
  });
  it('第1夜の2位勝ちも星が付く', () => {
    expect(journeyStars(summaryOf([[1], [0], [2], [3]], { waterEntries: 0 }), 0, 1)).toBe(2);
  });
});

describe('夜の編成の強さ (改訂10: 夜が進むほど強い相手)', () => {
  const power = (night: number): number => {
    const w = { easy: 1, normal: 2, hard: 4 } as const;
    return (JOURNEY_NIGHTS[night - 1]?.bots ?? []).reduce((a, b) => a + w[b.level], 0);
  };
  it('相手の強さの合計 (よわい1・ふつう2・つよい4) が夜ごとに下がらず、第6夜は第1夜より高い', () => {
    for (let n = 2; n <= 6; n++) expect(power(n)).toBeGreaterThanOrEqual(power(n - 1));
    expect(power(6)).toBeGreaterThan(power(1));
  });
  it('つよいは第5夜まで 1 体だけ、第6夜も 1 体 (3 体とも つよい にはしない)', () => {
    for (const night of JOURNEY_NIGHTS) expect(night.bots.filter((b) => b.level === 'hard').length).toBeLessThanOrEqual(1);
  });
});
