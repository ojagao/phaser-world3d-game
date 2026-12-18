// ひとり旅 (A-4)。設定は config/journey.ts の6夜の表。純粋関数。
import { JOURNEY_NIGHTS, STAR_RULES, type JourneyNight } from '../config/journey';
import { DEFAULT_MODS, SCORE } from '../config/tuning';
import { hash2 } from '../shared/rng';
import type { MatchConfig, ParticipantSpec, PlayerId, RoundSummary } from '../sim/types';

const HUMAN_ID: PlayerId = 0;
const SALT_JOURNEY = 0x4a;

function nightOf(night: number): JourneyNight {
  const index = Math.min(JOURNEY_NIGHTS.length, Math.max(1, Math.round(night))) - 1;
  return JOURNEY_NIGHTS[index] as JourneyNight;
}

function participantsOf(def: JourneyNight): readonly ParticipantSpec[] {
  const human: ParticipantSpec = { id: HUMAN_ID, team: 0, isBot: false, botLevel: 'normal', botStyle: 'rusher', mods: DEFAULT_MODS };
  const bots = def.bots.map((b, i): ParticipantSpec => {
    const id = (i + 1) as PlayerId;
    return { id, team: id, isBot: true, botLevel: b.level, botStyle: b.style, mods: DEFAULT_MODS };
  });
  return [human, ...bots];
}

/** night は 1〜6 (範囲外は丸める)。1夜 = 1ラウンドで、島・気まぐれ・潮・CPU が固定。 */
export function journeyMatchConfig(night: number, baseSeed: number): MatchConfig {
  const def = nightOf(night);
  const seed = Math.floor(hash2(baseSeed, def.night, SALT_JOURNEY) * 4294967296);
  return {
    mode: 'journey',
    teamMode: 'ffa',
    goal: SCORE.first,
    fixedRounds: 1,
    participants: participantsOf(def),
    islandChoice: def.islandKind,
    baseSeed,
    presets: [{ islandKind: def.islandKind, whim: def.whim, tideInterval: def.tideInterval, seed }],
    whimOverride: null,
    rubberBand: false,
  };
}

/** 同着は先の順位に数える (同着1位は2人とも1位)。 */
function rankOf(summary: RoundSummary, id: PlayerId): number | null {
  let ahead = 0;
  for (const group of summary.ranking) {
    if (group.includes(id)) return ahead + 1;
    ahead += group.length;
  }
  return null;
}

/** 第1〜2夜は2位以内、第3夜からは1位 (JOURNEY_NIGHTS[n].winRank)。 */
export function journeyWon(summary: RoundSummary, humanId: PlayerId, night: number): boolean {
  const rank = rankOf(summary, humanId);
  return rank !== null && rank <= nightOf(night).winRank;
}

/** 負けは0。勝利1 + KO 2以上で+1 + 無入水で+1。 */
export function journeyStars(summary: RoundSummary, humanId: PlayerId, night: number): number {
  if (!journeyWon(summary, humanId, night)) return 0;
  const stats = summary.stats[humanId];
  if (stats === null || stats === undefined) return STAR_RULES.win;
  const kos = stats.kos >= STAR_RULES.koThreshold ? STAR_RULES.koBonus : 0;
  const dry = stats.waterEntries === 0 ? STAR_RULES.noWaterBonus : 0;
  return Math.min(STAR_RULES.max, STAR_RULES.win + kos + dry);
}
