// マッチの状態遷移 (A-8)。入力は変えず、新しい MatchState を返す。
import { BOT_JOURNEY } from '../../config/bots';
import { seedRng } from '../../shared/rng';
import type { BotContext } from '../../contracts/bots';
import type { MatchConfig, MatchState, ParticipantSpec, PlayerId, RoundState, RoundSummary } from '../types';
import {
  appendLedger, applyGains, applyTeamGains, roundGains, summarizeRound, winnerTeamOf,
} from './scoring';

export function createMatch(config: MatchConfig): MatchState {
  return {
    config,
    roundIndex: 0,
    scores: [0, 0, 0, 0],
    teamScores: [0, 0, 0, 0],
    history: [],
    lastWhim: 'none',
    nextWhimOverride: null,
    lanternLedger: [],
    finished: false,
    winners: [],
    rng: seedRng(config.baseSeed),
  };
}

/** 個人戦は本人、チーム戦はチームを1単位として、その得点を返す。 */
function unitScore(match: MatchState, p: ParticipantSpec): number {
  return (match.config.teamMode === 'ffa' ? match.scores[p.id] : match.teamScores[p.team]) ?? 0;
}

/** マッチの現在の首位。チーム戦ではチーム得点の首位チームの全員。得点が0のうちは首位なし。 */
export function leaders(match: MatchState): readonly PlayerId[] {
  const entries = match.config.participants.map((p) => ({ id: p.id, team: p.team, score: unitScore(match, p) }));
  const top = Math.max(0, ...entries.map((e) => e.score));
  if (top <= 0) return [];
  return entries.filter((e) => e.score === top).map((e) => e.id).sort((a, b) => a - b);
}

function topUnits(match: MatchState, top: readonly PlayerId[]): number {
  const teamMode = match.config.teamMode !== 'ffa';
  const unitOf = (id: PlayerId): number => (teamMode ? match.config.participants.find((p) => p.id === id)?.team : id) ?? id;
  return new Set(top.map(unitOf)).size;
}

/** 終了判定。fixedRounds があればその回数、なければ目標点以上の単独首位 (チーム戦はチーム得点)。 */
function decideFinish(match: MatchState): { readonly finished: boolean; readonly winners: readonly PlayerId[] } {
  const { fixedRounds, goal, participants } = match.config;
  const top = leaders(match);
  const open = { finished: false, winners: [] as readonly PlayerId[] };
  if (fixedRounds !== null) return match.roundIndex >= fixedRounds ? { finished: true, winners: top } : open;
  const leader = participants.find((p) => p.id === top[0]);
  if (leader === undefined || topUnits(match, top) !== 1) return open;
  return unitScore(match, leader) >= goal ? { finished: true, winners: top } : open;
}

export function scoreRound(match: MatchState, final: RoundState): { readonly match: MatchState; readonly summary: RoundSummary } {
  const gains = roundGains(match, final);
  const winnerTeam = match.config.teamMode === 'ffa' ? null : winnerTeamOf(final);
  const summary = summarizeRound(final, match.roundIndex, gains, winnerTeam);
  const scored: MatchState = {
    ...match,
    roundIndex: match.roundIndex + 1,
    scores: applyGains(match.scores, gains),
    teamScores: applyTeamGains(match, final, gains),
    history: [...match.history, summary],
    lastWhim: final.config.whim,
    nextWhimOverride: null,
    lanternLedger: appendLedger(match.lanternLedger, gains),
  };
  return { match: { ...scored, ...decideFinish(scored) }, summary };
}

/** ラバーバンドとひとり旅の標的の補正 (A-7、A-12)。 */
export function botContextOf(match: MatchState): BotContext {
  const journey = match.config.mode === 'journey';
  return {
    matchScores: match.scores,
    rubberBand: match.config.rubberBand,
    humanTargetMul: journey ? BOT_JOURNEY.humanTargetMul : 1,
    singleHunter: journey,
  };
}
