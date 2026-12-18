// 結果画面の称号 (A-8)。マッチの履歴の統計を合算して決める。同数なら id の小さい方。
import type { Award, AwardId, MatchState, PlayerId, PlayerRoundStats } from '../types';

type StatKey = keyof PlayerRoundStats;

const AWARD_RULES: readonly { readonly id: AwardId; readonly key: StatKey; readonly min: number }[] = [
  { id: 'mostKo', key: 'kos', min: 1 },
  { id: 'survivor', key: 'surviveTime', min: Number.MIN_VALUE },
  { id: 'recoverer', key: 'waterRecoveries', min: 1 },
  { id: 'clasher', key: 'clashes', min: 2 },
  { id: 'ghost', key: 'assists', min: 1 },
  { id: 'snuffer', key: 'snuffs', min: 1 },
  { id: 'collector', key: 'embers', min: 1 },
];

function totals(match: MatchState, key: StatKey): readonly number[] {
  return [0, 1, 2, 3].map((id) => match.history.reduce((sum, r) => sum + (r.stats[id]?.[key] ?? 0), 0));
}

function bestOf(values: readonly number[], min: number): { readonly playerId: PlayerId; readonly value: number } | null {
  const value = Math.max(...values);
  if (!(value >= min)) return null;
  return { playerId: values.indexOf(value) as PlayerId, value };
}

export function computeAwards(match: MatchState): readonly Award[] {
  return AWARD_RULES.flatMap((rule) => {
    const best = bestOf(totals(match, rule.key), rule.min);
    return best === null ? [] : [{ id: rule.id, ...best }];
  });
}
