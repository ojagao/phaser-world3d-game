// 煙テスト (F-7): 島3種 × 種2個 = 6ラウンドを simulateRound で回し、例外なく110秒以内に決着する。
import { describe, expect, it } from 'vitest';
import { BURST, DASH, DEFAULT_MODS, SUPER } from '../config/tuning';
import { generateIsland } from '../sim/terrain';
import type { BotLevel, IslandData, BotStyle, IslandKind, ParticipantSpec, PlayerId, RoundConfig } from '../sim/types';
import { simulateRound } from './autoplay';

const KINDS: readonly IslandKind[] = ['twin', 'crescent', 'atoll'];
const cache = new Map<string, IslandData>();
/** 島の生成は重いので、同じ島は使い回す。 */
function island(kind: IslandKind, seed: number): IslandData {
  const key = `${kind}:${seed}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const made = generateIsland(kind, seed);
  cache.set(key, made);
  return made;
}

const STYLES: readonly BotStyle[] = ['rusher', 'camper', 'opportunist', 'rusher'];

function config(kind: IslandKind, seed: number, level: BotLevel, whim: RoundConfig['whim'] = 'none'): RoundConfig {
  const participants: ParticipantSpec[] = ([0, 1, 2, 3] as PlayerId[]).map((id) => ({
    id, team: id, isBot: true, botLevel: level, botStyle: STYLES[id] ?? 'rusher', mods: DEFAULT_MODS,
  }));
  return { seed, roundIndex: 0, islandKind: kind, whim, tideInterval: 18, participants, leaderIds: [], botGustInterval: 2.5 };
}

describe('自動対戦の煙テスト', () => {
  for (const kind of KINDS) {
    for (const seed of [0, 1]) {
      it(`${kind} 種${seed}: 例外なく110秒以内に決着する`, () => {
        const isl = island(kind, seed);
        const result = simulateRound(config(kind, seed, 'normal'), isl, 130);
        expect(result.final.phase).toBe('ended');
        expect(result.duration).toBeLessThanOrEqual(110);
        expect(result.final.ranking.length).toBeGreaterThan(0);
        expect(result.eventCounts.roundEnd).toBe(1);
      }, 60_000);
    }
  }

  it('同じ設定なら同じ結果 (決定的)', () => {
    const isl = island('crescent', 0);
    const a = simulateRound(config('crescent', 4, 'hard'), isl, 130);
    const b = simulateRound(config('crescent', 4, 'hard'), isl, 130);
    expect(a.duration).toBe(b.duration);
    expect(a.eventCounts).toEqual(b.eventCounts);
    expect(a.final.ranking).toEqual(b.final.ranking);
  }, 60_000);

  it('気まぐれ (濃霧、流星) と2人だけの参加でも決着する', () => {
    const isl = island('atoll', 0);
    const duo = { ...config('atoll', 2, 'normal', 'meteor'), participants: config('atoll', 2, 'normal').participants.filter((p) => p.id === 0 || p.id === 2) };
    const fog = simulateRound(config('atoll', 3, 'hard', 'fog'), isl, 130);
    const meteor = simulateRound(duo, isl, 130);
    expect(fog.final.phase).toBe('ended');
    expect(meteor.final.phase).toBe('ended');
    expect(meteor.final.players.map((p) => p.id)).toEqual([0, 2]);
  }, 60_000);

  it('火力ダメージの内訳と、1 人あたりの奥義の最大回数を数える', () => {
    const isl = island('twin', 0);
    const r = simulateRound(config('twin', 5, 'hard'), isl, 130);
    const hits = (r.eventCounts.dashHit ?? 0) + (r.eventCounts.burstHit ?? 0) + (r.eventCounts.superHit ?? 0);
    expect(hits).toBeGreaterThan(0);
    expect(r.dashDamage > 0 || r.burstDamage > 0 || r.superDamage > 0).toBe(true);
    // 灯気の段の倍率は 1〜1.45 倍。命中 1 回の基本ダメージ以上、1.45 倍以下で積み上がる。
    expect(r.dashDamage).toBeGreaterThanOrEqual((r.eventCounts.dashHit ?? 0) * DASH.flameDamage);
    expect(r.dashDamage).toBeLessThanOrEqual((r.eventCounts.dashHit ?? 0) * DASH.flameDamage * 1.45 + 1e-9);
    expect(r.burstDamage).toBeLessThanOrEqual((r.eventCounts.burstHit ?? 0) * BURST.flameDamage * 1.45 + 1e-9);
    expect(r.superDamage).toBeLessThanOrEqual((r.eventCounts.superHit ?? 0) * SUPER.flameDamage * 1.45 + 1e-9);
    expect(r.maxSupersByOne).toBeLessThanOrEqual(r.eventCounts.superRelease ?? 0);
    expect(r.maxSupersByOne >= 1).toBe((r.eventCounts.superRelease ?? 0) >= 1);
  }, 60_000);

  it('maxSeconds で打ち切れる', () => {
    const isl = island('twin', 0);
    const result = simulateRound(config('twin', 1, 'normal'), isl, 5);
    expect(result.final.phase).toBe('fight');
    expect(result.duration).toBeLessThanOrEqual(5.1);
  }, 60_000);
});
