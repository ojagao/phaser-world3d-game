// 日本語の名前 (A 章)。値の所有: scaffold (共有ファイル。0-3)
import type { AwardId, BotLevel, BotStyle, GameMode, IslandKind, TeamMode, WhimKind } from '../../sim/types';

export const NAMES = {
  island: { twin: 'ふたご山', crescent: 'みかづき', atoll: '環礁' } satisfies Record<IslandKind, string>,
  islandChoice: { random: 'おまかせ', twin: 'ふたご山', crescent: 'みかづき', atoll: '環礁' } satisfies Record<IslandKind | 'random', string>,
  whim: { none: 'なし', fog: '濃霧', meteor: '流星' } satisfies Record<WhimKind, string>,
  whimDescription: {
    none: '',
    fog: '霧で奥が見えない。近くの灯りが頼り',
    meteor: '9秒ごとに流星が落ちる。予告の輪から離れろ',
  } satisfies Record<WhimKind, string>,
  mode: { versus: 'みんなで対戦', journey: 'ひとり旅', daily: '今日の島' } satisfies Record<GameMode, string>,
  modeDescription: {
    versus: '1〜4人 + CPU。先取点で決着',
    journey: '6夜の勝ち抜き。星を集めよう',
    daily: '日付で決まる島を3ラウンド',
  } satisfies Record<GameMode, string>,
  teamMode: { ffa: '個人戦', humansVsCpu: '協力', pairs: '2対2' } satisfies Record<TeamMode, string>,
  award: {
    mostKo: '押し出し名人',
    survivor: 'しぶとい灯',
    recoverer: '水切り名人',
    clasher: '相殺職人',
    ghost: '道連れ上手',
    snuffer: '吹き消し名人',
    collector: '火種あつめ名人',
  } satisfies Record<AwardId, string>,
  botLevel: { easy: 'よわい', normal: 'ふつう', hard: 'つよい' } satisfies Record<BotLevel, string>,
  botStyle: { rusher: '突撃', camper: '待ち伏せ', opportunist: '漁夫' } satisfies Record<BotStyle, string>,
  player: ['1P', '2P', '3P', '4P'] as const,
  team: ['白組', '紫組'] as const,
  cpu: 'CPU',
} as const;
