// 今日の島 (A-4)。日付の文字列から種を作る。純粋関数 (Date を使わない)。
import { DAILY_ROUNDS } from '../config/flow';
import { SCORE } from '../config/tuning';
import type { MatchConfig, ParticipantSpec, TeamMode } from '../sim/types';

export { DAILY_ROUNDS };
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** FNV-1a (32bit)。'YYYY-MM-DD' → uint32。 */
export function dailySeed(dateKey: string): number {
  let h = FNV_OFFSET;
  for (let i = 0; i < dateKey.length; i++) {
    h = Math.imul(h ^ dateKey.charCodeAt(i), FNV_PRIME);
  }
  return h >>> 0;
}

export function dailyMatchConfig(dateKey: string, participants: readonly ParticipantSpec[], teamMode: TeamMode): MatchConfig {
  return {
    mode: 'daily',
    teamMode,
    goal: SCORE.first * DAILY_ROUNDS,
    fixedRounds: DAILY_ROUNDS,
    participants,
    islandChoice: 'random',
    baseSeed: dailySeed(dateKey),
    presets: null,
    whimOverride: null,
    rubberBand: false,
  };
}
