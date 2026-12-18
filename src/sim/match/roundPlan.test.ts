import { TIDE } from '../../config/tuning';
import { describe, expect, it } from 'vitest';
import { GHOST } from '../../config/tuning';
import { createMatch, leaders, nextRoundConfig, pickIslandKind, scoreRound, setNextWhim } from './index';
import { endedRound, makeConfig } from './matchFixtures.test';
import type { IslandKind, MatchState, RoundPreset, WhimKind } from '../types';

function advance(m: MatchState, n: number): readonly WhimKind[] {
  const whims: WhimKind[] = [];
  let cur = m;
  for (let i = 0; i < n; i++) {
    const rc = nextRoundConfig(cur);
    whims.push(rc.whim);
    cur = scoreRound(cur, endedRound([[0], [1], [2], [3]], { whim: rc.whim, roundIndex: i })).match;
  }
  return whims;
}

describe('pickIslandKind', () => {
  it('random は連続して同じ種類を返さず、3種を巡る', () => {
    for (const seed of [0, 1, 7, 99999]) {
      const kinds: IslandKind[] = Array.from({ length: 9 }, (_, i) => pickIslandKind('random', seed, i));
      for (let i = 1; i < kinds.length; i++) expect(kinds[i]).not.toBe(kinds[i - 1]);
      expect(new Set(kinds.slice(0, 3)).size).toBe(3);
    }
  });
  it('指定があればそれを返す', () => {
    expect(pickIslandKind('atoll', 5, 0)).toBe('atoll');
    expect(pickIslandKind('crescent', 5, 4)).toBe('crescent');
  });
});

describe('nextRoundConfig', () => {
  it('ラウンド1は気まぐれなし', () => {
    for (let s = 0; s < 20; s++) expect(nextRoundConfig(createMatch(makeConfig({ baseSeed: s }))).whim).toBe('none');
  });

  it('同じ気まぐれが連続しない', () => {
    for (let s = 0; s < 10; s++) {
      const w = advance(createMatch(makeConfig({ baseSeed: s * 31 + 5 })), 16);
      for (let i = 1; i < w.length; i++) expect(w[i]).not.toBe(w[i - 1]);
    }
  });

  it('ラウンド2以降の抽選に 濃霧 と 流星 の両方が出る', () => {
    const seen = new Set<WhimKind>();
    for (let s = 0; s < 10; s++) advance(createMatch(makeConfig({ baseSeed: s })), 8).slice(1).forEach((w) => seen.add(w));
    expect(seen.has('fog')).toBe(true);
    expect(seen.has('meteor')).toBe(true);
  });

  const presets: readonly RoundPreset[] = [
    { islandKind: 'twin', whim: 'fog', tideInterval: 18, seed: 11 },
    { islandKind: 'atoll', whim: 'meteor', tideInterval: 14, seed: 22 },
  ];

  it('presets に従い、roundIndex が長さ以上なら最後の要素を使う', () => {
    let m = createMatch(makeConfig({ presets }));
    const a = nextRoundConfig(m);
    expect([a.islandKind, a.whim, a.tideInterval, a.seed]).toEqual(['twin', 'fog', 18, 11]);
    m = { ...m, roundIndex: 1 };
    expect(nextRoundConfig(m).islandKind).toBe('atoll');
    for (const idx of [2, 3, 10]) {
      const c = nextRoundConfig({ ...m, roundIndex: idx });
      expect([c.islandKind, c.whim, c.tideInterval, c.seed]).toEqual(['atoll', 'meteor', 14, 22]);
      expect(c.roundIndex).toBe(idx);
    }
  });

  it('whimOverride は全ラウンド (ラウンド1でも) に効く', () => {
    const m = createMatch(makeConfig({ whimOverride: 'fog', presets }));
    expect(nextRoundConfig(m).whim).toBe('fog');
    expect(nextRoundConfig({ ...m, roundIndex: 5 }).whim).toBe('fog');
    expect(advance(createMatch(makeConfig({ whimOverride: 'meteor' })), 4)).toEqual(['meteor', 'meteor', 'meteor', 'meteor']);
  });

  it('setNextWhim は次の1ラウンドだけ。scoreRound の後は元の規則に戻る', () => {
    const base = createMatch(makeConfig({ whimOverride: 'fog' }));
    const m = setNextWhim(base, 'meteor');
    expect(m.nextWhimOverride).toBe('meteor');
    expect(base.nextWhimOverride).toBeNull();
    expect(nextRoundConfig(m).whim).toBe('meteor');
    const after = scoreRound(m, endedRound([[0], [1], [2], [3]], { whim: 'meteor' })).match;
    expect(after.nextWhimOverride).toBeNull();
    expect(nextRoundConfig(after).whim).toBe('fog');
    const plain = scoreRound(setNextWhim(createMatch(makeConfig()), 'fog'), endedRound([[0], [1], [2], [3]], { whim: 'fog' })).match;
    expect(nextRoundConfig(setNextWhim({ ...plain, roundIndex: 0 }, 'none')).whim).toBe('none');
  });

  it('leaderIds が首位と一致する', () => {
    const m0 = createMatch(makeConfig());
    expect(nextRoundConfig(m0).leaderIds).toEqual([]);
    const m1 = scoreRound(m0, endedRound([[2], [1], [0], [3]])).match;
    expect(nextRoundConfig(m1).leaderIds).toEqual([2]);
    expect(leaders(m1)).toEqual([2]);
    const m2 = scoreRound(m1, endedRound([[1], [2], [0], [3]], { roundIndex: 1 })).match;   // 2:4, 1:4
    expect(leaders(m2)).toEqual([1, 2]);
  });

  it('同じ baseSeed から同じ列、違う種なら別の列', () => {
    const seq = (seed: number): string => JSON.stringify(advance(createMatch(makeConfig({ baseSeed: seed })), 8)) +
      JSON.stringify(Array.from({ length: 8 }, (_, i) => nextRoundConfig({ ...createMatch(makeConfig({ baseSeed: seed })), roundIndex: i }).seed));
    expect(seq(42)).toBe(seq(42));
    expect(seq(42)).not.toBe(seq(43));
  });

  it('botGustInterval: ひとり旅 4、それ以外 2.5', () => {
    expect(nextRoundConfig(createMatch(makeConfig({ mode: 'journey' }))).botGustInterval).toBe(GHOST.BOT_GUST_INTERVAL_JOURNEY);
    expect(nextRoundConfig(createMatch(makeConfig({ mode: 'versus' }))).botGustInterval).toBe(2.5);
    expect(nextRoundConfig(createMatch(makeConfig({ mode: 'daily' }))).botGustInterval).toBe(2.5);
  });

  it('参加者、islandChoice、通常の潮の間隔が入る', () => {
    const rc = nextRoundConfig(createMatch(makeConfig({ islandChoice: 'twin' })));
    expect(rc.islandKind).toBe('twin');
    expect(rc.tideInterval).toBe(TIDE.interval);
    expect(rc.participants).toHaveLength(4);
    expect(rc.roundIndex).toBe(0);
  });
});
