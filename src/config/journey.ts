// ひとり旅の6夜 (A-4)。値の所有: match (0-3)
import type { BotLevel, BotStyle, IslandKind, WhimKind } from '../sim/types';

export interface JourneyBot { readonly level: BotLevel; readonly style: BotStyle }
export interface JourneyNight {
  readonly night: number;            // 1〜6
  readonly name: string;
  readonly islandKind: IslandKind;
  readonly whim: WhimKind;
  readonly tideInterval: number;
  readonly bots: readonly JourneyBot[];
  /** 勝ちの条件: この順位以内。第1〜2夜は2、以降は1。 */
  readonly winRank: 1 | 2;
}

const b = (level: BotLevel, style: BotStyle): JourneyBot => ({ level, style });

export const JOURNEY_NIGHTS: readonly JourneyNight[] = [
  { night: 1, name: '宵の口', islandKind: 'twin', whim: 'none', tideInterval: 16, winRank: 2, bots: [b('easy', 'rusher'), b('easy', 'camper'), b('easy', 'opportunist')] },
  { night: 2, name: '霧の夜', islandKind: 'crescent', whim: 'fog', tideInterval: 16, winRank: 2, bots: [b('easy', 'rusher'), b('normal', 'opportunist'), b('normal', 'camper')] },
  { night: 3, name: '星降る夜', islandKind: 'atoll', whim: 'meteor', tideInterval: 16, winRank: 1, bots: [b('easy', 'rusher'), b('normal', 'camper'), b('normal', 'opportunist')] },
  { night: 4, name: '大潮の夜', islandKind: 'twin', whim: 'none', tideInterval: 13, winRank: 1, bots: [b('normal', 'rusher'), b('normal', 'rusher'), b('normal', 'opportunist')] },
  { night: 5, name: '霧と大潮', islandKind: 'crescent', whim: 'fog', tideInterval: 13, winRank: 1, bots: [b('easy', 'camper'), b('normal', 'opportunist'), b('hard', 'camper')] },
  { night: 6, name: '夜明け前', islandKind: 'atoll', whim: 'meteor', tideInterval: 13, winRank: 1, bots: [b('normal', 'rusher'), b('normal', 'opportunist'), b('hard', 'camper')] },
];

/** 残機 (夜ごとに3)。 */
export const JOURNEY_LIVES = 3;

/** 星の条件 (勝ったときだけ記録。最大★3)。 */
export const STAR_RULES = {
  win: 1,
  koThreshold: 2,
  koBonus: 1,
  noWaterBonus: 1,
  max: 3,
} as const;
