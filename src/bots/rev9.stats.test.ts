// 改訂9 の遊びの合格条件 (灯気と奥義)。`npm run test:stats` でだけ実行する。
import { describe, expect, it } from 'vitest';
import type { BotLevel, PlayerId } from '../sim/types';
import { simulateRound } from './autoplay';
import { ISLAND_SEEDS, KINDS, MAX_SECONDS, island, proxyStats, roundConfig } from './statsKit.stats.test';

describe('改訂9: 序盤 16 秒の灯気', () => {
  it('歩くだけの代役 (火種へ歩くだけ) の 16 秒時点の灯気が、ふつう×3 でもつよい×3 でも平均で段 1 (34) 以上 (24ラウンド)', () => {
    expect(proxyStats('walk', 'normal', 24).chargeAt16).toBeGreaterThanOrEqual(34);
    expect(proxyStats('walk', 'hard', 24).chargeAt16).toBeGreaterThanOrEqual(34);
  });

  it('歩くだけの代役の半数以上が、16 秒時点で段 1 以上 (つよい×3 でも)', () => {
    expect(proxyStats('walk', 'normal', 24).level1At16).toBeGreaterThanOrEqual(0.6);
    expect(proxyStats('walk', 'hard', 24).level1At16).toBeGreaterThanOrEqual(0.4);
  });
});

/** 段 3 (灯気 100) の席と 段 0 の席の 1 対 1 を、席を入れ替えながら回し、段 0 側の勝率を返す。 */
function lowSideWinRate(level: BotLevel, rounds: number): number {
  let low = 0;
  for (let i = 0; i < rounds; i++) {
    const kind = KINDS[i % 3] ?? 'twin';
    const high = (i % 2) as PlayerId;
    const charge = high === 0 ? [100, 0] : [0, 100];
    const result = simulateRound(roundConfig(kind, 3000 + i, [level, level], i, 2), island(kind, i % ISLAND_SEEDS), MAX_SECONDS, undefined, charge);
    const first = result.final.ranking[0] ?? [];
    if (first.includes((1 - high) as PlayerId) && !first.includes(high)) low++;
  }
  return low / rounds;
}

describe('改訂9: 段 3 対 段 0 の 1 対 1 (奥義が強すぎない)', () => {
  it('段 0 側の勝率が 25% 以上 (ふつう同士、つよい同士。各 48 ラウンド)', () => {
    expect(lowSideWinRate('normal', 48)).toBeGreaterThanOrEqual(0.25);
    expect(lowSideWinRate('hard', 48)).toBeGreaterThanOrEqual(0.25);
  });
});

describe('改訂9: CPU どうしの強さの階段', () => {
  /** 座席 0・1 を a、2・3 を b にして回し、a の側が 1 位になった割合。 */
  function aWinRate(a: BotLevel, b: BotLevel, rounds: number): number {
    let wins = 0;
    for (let i = 0; i < rounds; i++) {
      const kind = KINDS[i % 3] ?? 'twin';
      const aSeats = i % 2 === 0 ? [0, 1] : [2, 3];
      const levels = ([0, 1, 2, 3] as PlayerId[]).map((id): BotLevel => (aSeats.includes(id) ? a : b));
      const result = simulateRound(roundConfig(kind, 6000 + i, levels, i), island(kind, i % ISLAND_SEEDS), MAX_SECONDS);
      if ((result.final.ranking[0] ?? []).some((id) => aSeats.includes(id))) wins++;
    }
    return wins / rounds;
  }

  it('ふつう×2 が よわい×2 に、つよい×2 が ふつう×2 に、それぞれ 6 割以上勝つ (各 60 ラウンド)', () => {
    expect(aWinRate('normal', 'easy', 60)).toBeGreaterThanOrEqual(0.6);
    expect(aWinRate('hard', 'normal', 60)).toBeGreaterThanOrEqual(0.6);
  });
});
