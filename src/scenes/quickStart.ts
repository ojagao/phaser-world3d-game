// デバッグ用 quickStart の引数の検証と MatchConfig の組み立て (H-3)。純粋関数。
import { DEFAULT_MODS } from '../config/tuning';
import { dailyMatchConfig } from '../app/daily';
import type { DeviceId } from '../app/flowTypes';
import { journeyMatchConfig } from '../app/journey';
import { planTeams } from '../sim/match';
import type { BotLevel, BotStyle, GameMode, IslandKind, MatchConfig, ParticipantSpec, PlayerId, TeamId, TeamMode, WhimKind } from '../sim/types';

export interface QuickStartOpts {
  readonly humans: number; readonly bots: number; readonly goal: 5 | 10 | 15; readonly fixedRounds: number | null; readonly seed: number | null;
  readonly island: IslandKind | 'random'; readonly whim: WhimKind | null; readonly botLevel: BotLevel; readonly teamMode: TeamMode; readonly mode: GameMode;
}

const GOALS = [5, 10, 15] as const;
const ISLANDS: readonly IslandKind[] = ['twin', 'crescent', 'atoll'];
const WHIMS: readonly WhimKind[] = ['none', 'fog', 'meteor'];
const LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard'];
const TEAM_MODES: readonly TeamMode[] = ['ffa', 'humansVsCpu', 'pairs'];
const MODES: readonly GameMode[] = ['versus', 'journey', 'daily'];
const BOT_STYLES: readonly BotStyle[] = ['rusher', 'camper', 'opportunist'];
const KEYBOARDS: readonly DeviceId[] = ['kb1', 'kb2', 'kb3', 'kb4'];
const SEATS: readonly PlayerId[] = [0, 1, 2, 3];
const MAX_SEATS = 4;
const MIN_SEATS = 2;
const MAX_ROUNDS = 99;
const SEED_MAX = 2 ** 31;

type Raw = Readonly<Record<string, unknown>>;
const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const pick = <T extends string>(v: unknown, list: readonly T[]): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

/** 範囲外の値は既定値にして、理由を warnings に積む。 */
export function normalizeQuickStart(raw: unknown): { readonly opts: QuickStartOpts; readonly warnings: readonly string[] } {
  const warnings: string[] = [];
  const src: Raw = typeof raw === 'object' && raw !== null ? (raw as Raw) : {};
  if (raw !== undefined && src !== raw) warnings.push('quickStart: 引数がオブジェクトではないため既定値を使います');
  const take = <T>(key: string, ok: (v: unknown) => v is T, fallback: T): T => {
    const v = src[key];
    if (v === undefined) return fallback;
    if (ok(v)) return v;
    warnings.push(`quickStart: ${key} の値が範囲外のため無視します (${String(v)})`);
    return fallback;
  };
  const humans = take('humans', (v): v is number => isInt(v, 0, 4), 1);
  const wantBots = take('bots', (v): v is number => isInt(v, 0, 4), Math.max(0, MAX_SEATS - humans));
  const bots = Math.min(MAX_SEATS - humans, Math.max(MIN_SEATS - humans, wantBots, 0));
  if (bots !== wantBots && isInt(src['bots'], 0, 4)) {
    warnings.push(`quickStart: bots を ${wantBots} から ${bots} に直しました (人間 ${humans} 人、合計 ${MIN_SEATS}〜${MAX_SEATS})`);
  }
  const opts: QuickStartOpts = {
    humans, bots,
    goal: take('goal', (v): v is 5 | 10 | 15 => GOALS.includes(v as 5), 10),
    fixedRounds: take('fixedRounds', (v): v is number => isInt(v, 1, MAX_ROUNDS), null),
    seed: take('seed', (v): v is number => isInt(v, 0, SEED_MAX), null),
    island: take('island', (v): v is IslandKind => pick(v, ISLANDS), 'random' as IslandKind | 'random'),
    whim: take('whim', (v): v is WhimKind => pick(v, WHIMS), null as WhimKind | null),
    botLevel: take('botLevel', (v): v is BotLevel => pick(v, LEVELS), 'normal'),
    teamMode: take('teamMode', (v): v is TeamMode => pick(v, TEAM_MODES), 'ffa'),
    mode: take('mode', (v): v is GameMode => pick(v, MODES), 'versus'),
  };
  return { opts, warnings };
}

function spec(id: PlayerId, team: TeamId, isBot: boolean, botIndex: number, level: BotLevel): ParticipantSpec {
  return { id, team, isBot, botLevel: level, botStyle: BOT_STYLES[botIndex % BOT_STYLES.length] ?? 'rusher', mods: DEFAULT_MODS };
}

/** 人間が1人以上なら planTeams (A-4)。0人は CPU だけの席を作る。 */
function participantsOf(opts: QuickStartOpts): { readonly participants: readonly ParticipantSpec[]; readonly teamMode: TeamMode } {
  if (opts.humans === 0) {
    const teamMode: TeamMode = opts.teamMode === 'pairs' ? 'pairs' : 'ffa';
    const ids = SEATS.slice(0, opts.bots);
    return { participants: ids.map((id, i) => spec(id, (teamMode === 'pairs' ? (id < 2 ? 0 : 1) : id) as TeamId, true, i, opts.botLevel)), teamMode };
  }
  const humanIds = SEATS.slice(0, opts.humans);
  const plan = planTeams(opts.teamMode, humanIds, opts.bots);
  const teamMode: TeamMode = plan.ok ? opts.teamMode : 'ffa';
  const seats = plan.ok ? plan.seats : planTeams('ffa', humanIds, opts.bots).seats;
  let botIndex = 0;
  return { participants: seats.map((s) => spec(s.id, s.team, s.isBot, s.isBot ? botIndex++ : 0, opts.botLevel)), teamMode };
}

export function buildQuickStart(
  opts: QuickStartOpts, defaults: { readonly dateKey: string; readonly seed: number },
): { readonly config: MatchConfig; readonly bindings: readonly (DeviceId | null)[] } {
  const seed = opts.seed ?? defaults.seed;
  if (opts.mode === 'journey') {
    return { config: { ...journeyMatchConfig(1, seed), whimOverride: opts.whim }, bindings: ['kb1', null, null, null] };
  }
  const { participants, teamMode } = participantsOf(opts);
  const bindings = SEATS.map((id) => (participants.some((p) => p.id === id && !p.isBot) ? (KEYBOARDS[id] ?? null) : null));
  if (opts.mode === 'daily') return { config: { ...dailyMatchConfig(defaults.dateKey, participants, teamMode), whimOverride: opts.whim }, bindings };
  const config: MatchConfig = {
    mode: 'versus', teamMode, goal: opts.goal, fixedRounds: opts.fixedRounds, participants, islandChoice: opts.island,
    baseSeed: seed, presets: null, whimOverride: opts.whim, rubberBand: true,
  };
  return { config, bindings };
}
