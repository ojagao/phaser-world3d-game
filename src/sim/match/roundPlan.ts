// ラウンドの計画: 島の種類、気まぐれ、種 (A-3-7、A-4)。match.rng を消費せず、baseSeed と roundIndex から決める。
import { GHOST, TIDE, WHIM } from '../../config/tuning';
import { hash2 } from '../../shared/rng';
import type { IslandKind, MatchState, RoundConfig, WhimKind } from '../types';
import { leaders } from './match';

const ISLAND_KINDS: readonly IslandKind[] = ['twin', 'crescent', 'atoll'];
const DRAWN_WHIMS: readonly { readonly kind: WhimKind; readonly rate: number }[] = [
  { kind: 'none', rate: WHIM.noneRate },
  { kind: 'fog', rate: WHIM.fogRate },
  { kind: 'meteor', rate: WHIM.meteorRate },
];

const SALT_SEED = 0x51;
const SALT_WHIM = 0x77;

/** 'random' は3種を順に回す (連続しない)。回り始めの位置だけ seed で変わる。 */
export function pickIslandKind(choice: IslandKind | 'random', seed: number, roundIndex: number): IslandKind {
  if (choice !== 'random') return choice;
  const offset = (seed >>> 0) % ISLAND_KINDS.length;
  return ISLAND_KINDS[(offset + roundIndex) % ISLAND_KINDS.length] ?? 'twin';
}

function drawWhim(match: MatchState): WhimKind {
  const { baseSeed } = match.config;
  const pool = DRAWN_WHIMS.filter((w) => w.kind !== match.lastWhim);
  const total = pool.reduce((sum, w) => sum + w.rate, 0);
  let roll = hash2(baseSeed, match.roundIndex, SALT_WHIM) * total;
  for (const w of pool) {
    roll -= w.rate;
    if (roll < 0) return w.kind;
  }
  return pool[pool.length - 1]?.kind ?? 'none';
}

function presetFor(match: MatchState) {
  const { presets } = match.config;
  if (presets === null || presets.length === 0) return null;
  return presets[Math.min(match.roundIndex, presets.length - 1)] ?? null;
}

/** 優先順: nextWhimOverride → whimOverride → presets → 抽選 (ラウンド1はなし)。 */
function chooseWhim(match: MatchState, presetWhim: WhimKind | null): WhimKind {
  if (match.nextWhimOverride !== null) return match.nextWhimOverride;
  if (match.config.whimOverride !== null) return match.config.whimOverride;
  if (presetWhim !== null) return presetWhim;
  return match.roundIndex === 0 ? 'none' : drawWhim(match);
}

/** 島の種類、気まぐれ、種、首位、botGustInterval を決める。 */
export function nextRoundConfig(match: MatchState): RoundConfig {
  const { config, roundIndex } = match;
  const preset = presetFor(match);
  const seed = preset?.seed ?? Math.floor(hash2(config.baseSeed, roundIndex, SALT_SEED) * 4294967296);
  return {
    seed,
    roundIndex,
    islandKind: preset?.islandKind ?? pickIslandKind(config.islandChoice, config.baseSeed, roundIndex),
    whim: chooseWhim(match, preset?.whim ?? null),
    tideInterval: preset?.tideInterval ?? TIDE.interval,
    participants: config.participants,
    leaderIds: leaders(match),
    botGustInterval: config.mode === 'journey' ? GHOST.BOT_GUST_INTERVAL_JOURNEY : GHOST.gustInterval,
  };
}

export function setNextWhim(match: MatchState, whim: WhimKind): MatchState {
  return { ...match, nextWhimOverride: whim };
}
