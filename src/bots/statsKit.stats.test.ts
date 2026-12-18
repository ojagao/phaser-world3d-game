// 統計テストの共通部品 (島の使い回し、ラウンド設定、代役の集計)。`test:stats` のテストだけが使う。
// sim/terrain を使うので check:deps の規則で *.test.ts にしてある (botFixtures.test.ts と同じ。1件の小さなテストも持つ)。
import { expect, it } from 'vitest';
import { DEFAULT_MODS } from '../config/tuning';
import { generateIsland } from '../sim/terrain';
import type { BotLevel, BotStyle, IslandData, IslandKind, ParticipantSpec, PlayerId, RoundConfig } from '../sim/types';
import { simulateRound } from './autoplay';
import type { AutoplayResult } from './autoplay';
import { runProxySeat } from './spamProxy.testutil';
import type { ProxyPolicy } from './spamProxy.testutil';

export const KINDS: readonly IslandKind[] = ['twin', 'crescent', 'atoll'];
export const STYLES: readonly BotStyle[] = ['rusher', 'camper', 'opportunist', 'rusher'];
export const ISLAND_SEEDS = 17;   // 3種 × 17 = 51島
export const MAX_SECONDS = 130;

const islands = new Map<string, IslandData>();
export function island(kind: IslandKind, seed: number): IslandData {
  const key = `${kind}:${seed}`;
  const hit = islands.get(key);
  if (hit !== undefined) return hit;
  const made = generateIsland(kind, seed);
  islands.set(key, made);
  return made;
}

export function roundConfig(kind: IslandKind, seed: number, levels: readonly BotLevel[], styleShift: number, seats = 4): RoundConfig {
  const participants: ParticipantSpec[] = ([0, 1, 2, 3] as PlayerId[]).slice(0, seats).map((id) => ({
    id, team: id, isBot: true, botLevel: levels[id] ?? 'normal', botStyle: STYLES[(id + styleShift) % 4] ?? 'rusher', mods: DEFAULT_MODS,
  }));
  return { seed, roundIndex: 0, islandKind: kind, whim: 'none', tideInterval: 16, participants, leaderIds: [], botGustInterval: 2.5 };
}

let cachedMixed: readonly AutoplayResult[] | null = null;
/** 島3種 × 17 島 × 4 ラウンド、合計204ラウンド (各島で ふつう×4 を2回のあと つよい×4 を2回。添字 % 4 >= 2 が つよい)。乱数は種で決定的。 */
export function mixedRounds(): readonly AutoplayResult[] {
  if (cachedMixed !== null) return cachedMixed;
  const out: AutoplayResult[] = [];
  for (const kind of KINDS) {
    for (let s = 0; s < ISLAND_SEEDS; s++) {
      for (let r = 0; r < 4; r++) {
        const level: BotLevel = r < 2 ? 'normal' : 'hard';
        out.push(simulateRound(roundConfig(kind, s * 10 + r, [level, level, level, level], r), island(kind, s), MAX_SECONDS));
      }
    }
  }
  cachedMixed = out;
  return out;
}

export const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

export interface ProxyStats {
  readonly winRate: number;
  readonly firstHitAt: number;
  readonly duration: number;
  /** 座席 0 が消灯するまでの秒の平均 (消灯しなければラウンドの長さ)。 */
  readonly survival: number;
  /** 16 秒時点の灯気の平均と、段 1 以上 (34 以上) だった割合。 */
  readonly chargeAt16: number;
  readonly level1At16: number;
}

/** 座席 0 を人間の代役 (policy) にして、残りの座席を同じ強さの bot にしたときの集計。 */
export function proxyStats(policy: ProxyPolicy, level: BotLevel, rounds: number, seats = 4): ProxyStats {
  let wins = 0;
  const firsts: number[] = [];
  const durations: number[] = [];
  const survivals: number[] = [];
  const charges: number[] = [];
  for (let i = 0; i < rounds; i++) {
    const kind = KINDS[i % 3] ?? 'twin';
    const config = roundConfig(kind, 700 + i, [level, level, level, level], 0, seats);
    const human = config.participants.map((p) => (p.id === 0 ? { ...p, isBot: false } : p));
    const result = runProxySeat({ ...config, participants: human }, island(kind, i % ISLAND_SEEDS), policy);
    if (result.rank === 1) wins++;
    firsts.push(result.firstHitAt ?? result.duration);
    durations.push(result.duration);
    survivals.push(result.outAt ?? result.duration);
    charges.push(result.chargeAt16);
  }
  return {
    winRate: wins / rounds, firstHitAt: mean(firsts), duration: mean(durations), survival: mean(survivals),
    chargeAt16: mean(charges), level1At16: charges.filter((c) => c >= 34).length / rounds,
  };
}

it('statsKit: 島は使い回され、ラウンド設定は 16 秒の最初の潮の間隔を使う', () => {
  expect(island('twin', 1)).toBe(island('twin', 1));
  expect(roundConfig('twin', 1, ['normal', 'normal'], 0, 2).participants).toHaveLength(2);
  expect(roundConfig('twin', 1, ['normal'], 0).tideInterval).toBe(16);
});
