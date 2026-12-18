import { describe, expect, it } from 'vitest';
import { dailyMatchConfig, dailySeed } from './daily';
import { createMatch, nextRoundConfig } from '../sim/match';
import { spec } from '../sim/match/matchFixtures.test';

describe('daily', () => {
  it('同じ日付から同じ種、日付が変わると変わる', () => {
    expect(dailySeed('2026-12-12')).toBe(dailySeed('2026-12-12'));
    const seeds = ['2026-12-11', '2026-12-12', '2026-12-13', '2027-01-01'].map(dailySeed);
    expect(new Set(seeds).size).toBe(4);
    for (const s of seeds) expect(Number.isInteger(s) && s >= 0 && s < 2 ** 32).toBe(true);
  });

  it('3ラウンド固定、日付シードの島', () => {
    const parts = [spec(0), spec(1), spec(2), spec(3)];
    const cfg = dailyMatchConfig('2026-12-12', parts, 'ffa');
    expect(cfg).toMatchObject({ mode: 'daily', teamMode: 'ffa', fixedRounds: 3, baseSeed: dailySeed('2026-12-12'), islandChoice: 'random', presets: null, whimOverride: null });
    expect(cfg.participants).toBe(parts);
    const seq = (d: string): string => JSON.stringify([0, 1, 2].map((i) => {
      const rc = nextRoundConfig({ ...createMatch(dailyMatchConfig(d, parts, 'ffa')), roundIndex: i });
      return [rc.seed, rc.islandKind, rc.whim];
    }));
    expect(seq('2026-12-12')).toBe(seq('2026-12-12'));
    expect(seq('2026-12-12')).not.toBe(seq('2026-12-13'));
  });

  it('チーム分けを引き継ぐ', () => {
    expect(dailyMatchConfig('2026-12-12', [spec(0), spec(1)], 'pairs').teamMode).toBe('pairs');
  });
});
