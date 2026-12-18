// 自動対戦の統計 (F-7)。`npm run test:stats` でだけ実行する。
import { describe, expect, it } from 'vitest';
import { journeyMatchConfig, journeyWon } from '../app/journey';
import { createMatch, botContextOf, nextRoundConfig, scoreRound } from '../sim/match';
import type { BotLevel, PlayerId } from '../sim/types';
import { simulateRound } from './autoplay';
import type { AutoplayResult } from './autoplay';
import { runSpamSeat } from './spamProxy.testutil';
import { ISLAND_SEEDS, KINDS, MAX_SECONDS, island, mean, mixedRounds, proxyStats, roundConfig } from './statsKit.stats.test';

const isHard = (_: AutoplayResult, i: number): boolean => i % 4 >= 2;   // mixedRounds の並び: 各島で ふつう×2 のあと つよい×2

describe('自動対戦の統計: ふつう×4 と つよい×4 の204ラウンド', () => {
  it('全ラウンドが110秒以内に決着し、平均ラウンド長が75〜100秒 (改訂10 の目標)', () => {
    const rs = mixedRounds();
    expect(rs.every((r) => r.final.phase === 'ended' && r.duration <= 110)).toBe(true);
    expect(mean(rs.map((r) => r.duration))).toBeGreaterThanOrEqual(75);
    expect(mean(rs.map((r) => r.duration))).toBeLessThanOrEqual(100);
  });

  it('KO のうち吹き消し (火力 0) が 20〜50%', () => {
    const rs = mixedRounds();
    const share = rs.reduce((a, r) => a + r.snuffKos, 0) / rs.reduce((a, r) => a + r.kos, 0);
    expect(share).toBeGreaterThanOrEqual(0.2);
    expect(share).toBeLessThanOrEqual(0.5);
  });

  it('奥義の発動が 1 ラウンド平均 1.0〜2.5 回で、1 人が 2 回以上撃つラウンドは全体の 25% 以下 (改訂10: 奥義は山場)', () => {
    const rs = mixedRounds();
    const perRound = mean(rs.map((r) => r.eventCounts.superRelease ?? 0));
    expect(perRound).toBeGreaterThanOrEqual(1);
    expect(perRound).toBeLessThanOrEqual(2.5);
    expect(rs.filter((r) => r.maxSupersByOne >= 2).length / rs.length).toBeLessThanOrEqual(0.25);
  });

  it('最初の被弾が平均 20 秒以内', () => {
    expect(mean(mixedRounds().map((r) => r.firstHitAt ?? r.duration))).toBeLessThanOrEqual(20);
  });

  it('つよい×4 では、奥義の構えの半分以上が割り込まれるか避けられる (中断 + 空振り)', () => {
    const hard = mixedRounds().filter(isHard);
    const windups = hard.reduce((a, r) => a + r.superWindups, 0);
    const stopped = hard.reduce((a, r) => a + r.superInterrupted + r.superWhiffed, 0);
    expect(windups).toBeGreaterThanOrEqual(200);
    expect(stopped / windups).toBeGreaterThanOrEqual(0.5);
  });

  it('自滅 (誰にも当てられていない消灯。サドンデスで全域が沈んだ後を除く) が全消灯の8%未満', () => {
    const rs = mixedRounds();
    const all = rs.reduce((a, r) => a + (r.eventCounts.extinguish ?? 0), 0);
    expect(rs.reduce((a, r) => a + r.selfDestructs, 0) / all).toBeLessThan(0.08);
  });

  it('1ラウンドあたりの dashHit が平均 8 回以上 (改訂10: ダッシュの読み合いが攻めの主役)', () => {
    expect(mean(mixedRounds().map((r) => r.eventCounts.dashHit ?? 0))).toBeGreaterThanOrEqual(8);
  });

  it('与えた火力ダメージの内訳: ダッシュが 45% 以上、爆ぜが 35% 以下、奥義が 25% 以下 (命中時の灯気の段の倍率込み)', () => {
    const rs = mixedRounds();
    const dash = rs.reduce((a, r) => a + r.dashDamage, 0);
    const burst = rs.reduce((a, r) => a + r.burstDamage, 0);
    const sup = rs.reduce((a, r) => a + r.superDamage, 0);
    const total = dash + burst + sup;
    expect(dash / total).toBeGreaterThanOrEqual(0.45);
    expect(burst / total).toBeLessThanOrEqual(0.35);
    expect(sup / total).toBeLessThanOrEqual(0.25);
  });

  it('最初の消灯が平均 43 秒以降', () => {
    expect(mean(mixedRounds().map((r) => r.firstOutAt ?? r.duration))).toBeGreaterThanOrEqual(43);
  });

  it('潮が5段目に達したラウンドに限ると、5段目になった後の dashHit が1ラウンド平均 0.3 回以上 (達したラウンドは全体の3割以上)', () => {
    const rs = mixedRounds();
    const reached = rs.filter((r) => r.final.tide.stage >= 5);
    expect(reached.length / rs.length).toBeGreaterThanOrEqual(0.3);
    expect(mean(reached.map((r) => r.lateDashHits))).toBeGreaterThanOrEqual(0.3);
  });

  it('サドンデスの水没で決まった決着が全体の17%未満', () => {
    const rs = mixedRounds();
    expect(rs.filter((r) => r.endedBySink).length / rs.length).toBeLessThan(0.17);
  });
});

describe('自動対戦の統計: 強さの差', () => {
  it('「つよい」×2 対 「よわい」×2 を100ラウンド回すと、「つよい」の1位率が 90% 以上', () => {
    let wins = 0;
    const rounds = 100;
    for (let i = 0; i < rounds; i++) {
      const kind = KINDS[i % 3] ?? 'twin';
      const hardSeats = i % 2 === 0 ? [0, 1] : [2, 3];
      const levels = ([0, 1, 2, 3] as PlayerId[]).map((id): BotLevel => (hardSeats.includes(id) ? 'hard' : 'easy'));
      const result = simulateRound(roundConfig(kind, 5000 + i, levels, i), island(kind, i % ISLAND_SEEDS), MAX_SECONDS);
      const first = result.final.ranking[0] ?? [];
      if (first.some((id) => hardSeats.includes(id))) wins++;
    }
    expect(wins / rounds).toBeGreaterThanOrEqual(0.9);
  });
});

describe('自動対戦の統計: ダッシュ連打の代役 (人間のいちばん安易な遊び方)', () => {
  it('つよい×3 に対する 1 位率が 0.06 以下 (48ラウンド)', () => {
    expect(proxyStats('spam', 'hard', 48).winRate).toBeLessThanOrEqual(0.06);
  });

  it('ふつう×3 に対する 1 位率が 0.30 以下 (48ラウンド。連打だけでは灯気を使う CPU に勝ちにくい。改訂10 で 0.10 から、順序 (よわい > ふつう > つよい) だけ見る形にした)', () => {
    expect(proxyStats('spam', 'normal', 48).winRate).toBeLessThanOrEqual(0.3);
  });

  it('よわい×3 に対する 1 位率が 0.30 以上 (48ラウンド)', () => {
    expect(proxyStats('spam', 'easy', 48).winRate).toBeGreaterThanOrEqual(0.3);
  });

  it('強さの階段: よわい > ふつう > つよい の順に、代役が長く生き残る (48ラウンド。1 位率は 0 付近で並ぶので生存秒で見る)', () => {
    const [easy, normal, hard] = (['easy', 'normal', 'hard'] as const).map((l) => proxyStats('spam', l, 48));
    expect(easy?.survival ?? 0).toBeGreaterThan(normal?.survival ?? Infinity);
    expect(normal?.survival ?? 0).toBeGreaterThan(hard?.survival ?? Infinity);
    expect(easy?.winRate ?? 0).toBeGreaterThan(hard?.winRate ?? 1);
  });
});

describe('自動対戦の統計: 逃げるだけの代役 (攻撃ボタンを押さない)', () => {
  it('つよい×3 に対する 1 位率が 0.05 以下、最初の被弾が平均 22 秒以内 (48ラウンド)', () => {
    const r = proxyStats('flee', 'hard', 48);
    expect(r.winRate).toBeLessThanOrEqual(0.05);
    expect(r.firstHitAt).toBeLessThanOrEqual(22);
  });

  it('ふつう×3 に対する 1 位率が 0.05 以下、最初の被弾が平均 22 秒以内 (48ラウンド)', () => {
    const r = proxyStats('flee', 'normal', 48);
    expect(r.winRate).toBeLessThanOrEqual(0.05);
    expect(r.firstHitAt).toBeLessThanOrEqual(22);
  });
});

describe('自動対戦の統計: 1対1 と無操作', () => {
  it('1対1 つよい 対 ダッシュ連打の人間: 人間側の勝率が 0.4 以下 (48ラウンド。改訂9 の目標は 0.5 以下)', () => {
    expect(proxyStats('spam', 'hard', 48, 2).winRate).toBeLessThanOrEqual(0.4);
  });

  it('無入力の人間 + つよい 1 体で、最初の被弾が平均 18 秒以内 (24ラウンド)', () => {
    expect(proxyStats('idle', 'hard', 24, 2).firstHitAt).toBeLessThanOrEqual(18);
  });

  it('無入力の人間 + ふつう 1 体でも、最初の被弾が平均 18 秒以内 (24ラウンド)', () => {
    expect(proxyStats('idle', 'normal', 24, 2).firstHitAt).toBeLessThanOrEqual(18);
  });
});

describe('自動対戦の統計: ひとり旅の目安 (ダッシュ連打の代役。改訂10: 順序だけを見る。人間らしい代役の目安は rev10.stats.test.ts)', () => {
  const NIGHTS = [1, 2, 3, 4, 5, 6] as const;
  const ROUNDS = 60;

  /** 夜ごとの設定で座席 0 を連打の代役に操作させ、勝ち (journeyWon) の率を返す。 */
  function winRate(night: number, rounds: number): number {
    let wins = 0;
    for (let i = 0; i < rounds; i++) {
      const match = createMatch(journeyMatchConfig(night, 9000 + i));
      const config = nextRoundConfig(match);
      const result = runSpamSeat(config, island(config.islandKind, i % ISLAND_SEEDS), botContextOf(match));
      const { summary } = scoreRound(match, result.final);
      if (journeyWon(summary, 0, night)) wins++;
    }
    return wins / rounds;
  }

  const rates = new Map<number, number>();
  const rateOf = (night: number): number => {
    const hit = rates.get(night);
    if (hit !== undefined) return hit;
    const made = winRate(night, ROUNDS);
    rates.set(night, made);
    return made;
  };

  it('よわい相手の第1夜は連打だけで 0.75 以上勝てて、つよい相手の第6夜は 0.15 以下 (60ラウンド)', () => {
    expect(rateOf(1)).toBeGreaterThanOrEqual(0.75);
    expect(rateOf(6)).toBeLessThanOrEqual(0.15);
  });

  it('夜が進むほど下がる: 次の夜の勝ち率は前の夜 + 0.05 を超えない (60ラウンド)、第1夜は第6夜より 0.5 以上高い', () => {
    for (const night of NIGHTS.slice(1)) expect(rateOf(night)).toBeLessThanOrEqual(rateOf(night - 1) + 0.05);
    expect(rateOf(1) - rateOf(6)).toBeGreaterThanOrEqual(0.5);
  });
});
