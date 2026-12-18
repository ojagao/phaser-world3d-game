// ラウンドの得点 (A-8)。純粋関数。
import { SCORE } from '../../config/tuning';
import { getPlayer } from '../players';
import type {
  MatchState, PlayerId, PlayerRoundStats, RoundState, RoundSummary, ScoreGain, TeamId,
} from '../types';

const SEATS: readonly PlayerId[] = [0, 1, 2, 3];

function gain(id: PlayerId, reason: ScoreGain['reason'], points: number): readonly ScoreGain[] {
  return points > 0 ? [{ id, reason, points }] : [];
}

/** 勝ちチームの集合 (`ranking[0]` にいるプレイヤーのチーム。同時全滅なら複数)。 */
export function winnerTeamsOf(final: RoundState): readonly TeamId[] {
  const teams = (final.ranking[0] ?? []).flatMap((id) => {
    const team = getPlayer(final, id)?.team;
    return team === undefined ? [] : [team];
  });
  return [...new Set(teams)];
}

/** 勝ちチームが1つならその TeamId。複数 (同時全滅) か、いなければ null。 */
export function winnerTeamOf(final: RoundState): TeamId | null {
  const teams = winnerTeamsOf(final);
  return teams.length === 1 ? (teams[0] ?? null) : null;
}

/** 順位の得点。個人戦: 1位 +3 (同着は全員)、3体以上で1位が単独なら2位 +1。チーム戦: 勝ちチームの全員に +3 (2位点なし)。 */
function placementGains(match: MatchState, final: RoundState): readonly ScoreGain[] {
  const [firstGroup = [], secondGroup = []] = final.ranking;
  if (match.config.teamMode !== 'ffa') {
    const winners = new Set(winnerTeamsOf(final));
    return final.players.filter((p) => winners.has(p.team)).flatMap((p) => gain(p.id, 'first', SCORE.first));
  }
  const gains = firstGroup.flatMap((id) => gain(id, 'first', SCORE.first));
  const soloWin = match.config.teamMode === 'ffa' && final.players.length >= 3 && firstGroup.length === 1;
  return soloWin ? [...gains, ...secondGroup.flatMap((id) => gain(id, 'second', SCORE.second))] : gains;
}

function combatGains(final: RoundState): readonly ScoreGain[] {
  return final.players.flatMap((p) => [
    ...gain(p.id, 'ko', p.stats.kos * SCORE.ko),
    ...gain(p.id, 'assist', p.stats.assists * SCORE.assist),
  ]);
}

export function roundGains(match: MatchState, final: RoundState): readonly ScoreGain[] {
  return [...placementGains(match, final), ...combatGains(final)];
}

function addTo(values: readonly number[], index: number, points: number): readonly number[] {
  return values.map((v, i) => (i === index ? v + points : v));
}

/** 個人の得点。 */
export function applyGains(scores: readonly number[], gains: readonly ScoreGain[]): readonly number[] {
  return gains.reduce((acc, g) => addTo(acc, g.id, g.points), scores);
}

/** チームの得点。チーム戦のときだけ増える。勝ちは1チームに1回だけ (+3)、KO と道連れは本人のチームへ。 */
export function applyTeamGains(match: MatchState, final: RoundState, gains: readonly ScoreGain[]): readonly number[] {
  if (match.config.teamMode === 'ffa') return match.teamScores;
  const base = winnerTeamsOf(final).reduce((acc, t) => addTo(acc, t, SCORE.teamWin), match.teamScores);
  return gains
    .filter((g) => g.reason === 'ko' || g.reason === 'assist')
    .reduce((acc, g) => addTo(acc, getPlayer(final, g.id)?.team ?? g.id, g.points), base);
}

/** 得点が入った順 (流し灯籠)。 */
export function appendLedger(ledger: readonly PlayerId[], gains: readonly ScoreGain[]): readonly PlayerId[] {
  return [...ledger, ...gains.flatMap((g) => Array.from({ length: g.points }, () => g.id))];
}

export function summarizeRound(final: RoundState, roundIndex: number, gains: readonly ScoreGain[], winnerTeam: TeamId | null): RoundSummary {
  const stats: (PlayerRoundStats | null)[] = SEATS.map((id) => getPlayer(final, id)?.stats ?? null);
  return {
    roundIndex,
    islandKind: final.config.islandKind,
    whim: final.config.whim,
    duration: final.endedAt ?? final.time,
    ranking: final.ranking,
    winnerTeam,
    gains,
    stats,
  };
}
