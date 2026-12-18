// 改訂10 の遊びの合格条件 (範囲攻撃を主役にしない)。`npm run test:stats` でだけ実行する。
// ふつう×4 と つよい×4 の各 102 ラウンド (mixedRounds) の検査は autoplay.stats.test.ts にある。ここはひとり旅。
import { describe, expect, it } from 'vitest';
import { journeyMatchConfig, journeyWon } from '../app/journey';
import { botContextOf, createMatch, nextRoundConfig, scoreRound } from '../sim/match';
import { runTypicalSeat } from './spamProxy.testutil';
import { ISLAND_SEEDS, island } from './statsKit.stats.test';

const ROUNDS = 120;
const NIGHTS = [1, 2, 3, 4, 5, 6] as const;

/** 夜ごとの設定で座席 0 を「平均的な人間」(火種を拾い、ダッシュで攻め、灯気 100 で奥義) に操作させ、勝ち (journeyWon) の率を返す。 */
function typicalWinRate(night: number): number {
  let wins = 0;
  for (let i = 0; i < ROUNDS; i++) {
    const match = createMatch(journeyMatchConfig(night, 9000 + i));
    const config = nextRoundConfig(match);
    const result = runTypicalSeat(config, island(config.islandKind, i % ISLAND_SEEDS), botContextOf(match));
    const { summary } = scoreRound(match, result.final);
    if (journeyWon(summary, 0, night)) wins++;
  }
  return wins / ROUNDS;
}

describe('改訂10: ひとり旅の勝ち率 (平均的な人間の代役、120ラウンド)', () => {
  const rates = new Map<number, number>();
  const rateOf = (night: number): number => {
    const hit = rates.get(night);
    if (hit !== undefined) return hit;
    const made = typicalWinRate(night);
    rates.set(night, made);
    return made;
  };

  it('第1夜が 0.75 以上、第6夜が 0.15〜0.45', () => {
    expect(rateOf(1)).toBeGreaterThanOrEqual(0.75);
    expect(rateOf(6)).toBeGreaterThanOrEqual(0.15);
    expect(rateOf(6)).toBeLessThanOrEqual(0.45);
  });

  it('夜が進むほど下がる (次の夜は前の夜を上回らない。第1夜は第6夜より 0.4 以上高い)', () => {
    for (const night of NIGHTS.slice(1)) expect(rateOf(night)).toBeLessThanOrEqual(rateOf(night - 1));
    expect(rateOf(1) - rateOf(6)).toBeGreaterThanOrEqual(0.4);
  });
});
