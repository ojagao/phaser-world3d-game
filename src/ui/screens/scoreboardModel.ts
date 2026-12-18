// スコア発表の表示用の純関数 (phaser を import しない)。チーム戦はチーム単位で並べ、チーム合計だけを大きく見せる。
import { SCORE } from '../../config/tuning';
import { NAMES, UI_TEXT } from '../../config/text';
import type { MatchState, ParticipantSpec, PlayerId, ScoreGain, TeamId } from '../../sim/types';
import { labelWithSlot, pickLabel, sortByScore } from '../format';

const TEAMS: readonly TeamId[] = [0, 1];

export const teamMembers = (parts: readonly ParticipantSpec[], t: TeamId): readonly ParticipantSpec[] => parts.filter((p) => p.team === t);

/** チーム戦の並び: チーム合計の高い組から (同点は 0 → 1)、チーム内は id 順。個人戦は得点順。 */
export function scoreboardOrder(match: MatchState, parts: readonly ParticipantSpec[]): { readonly teams: readonly TeamId[]; readonly ids: readonly PlayerId[] } {
  if (match.config.teamMode === 'ffa') return { teams: [], ids: sortByScore(parts.map((p) => p.id), match.scores) };
  const teams = TEAMS.filter((t) => teamMembers(parts, t).length > 0)
    .sort((a, b) => (match.teamScores[b] ?? 0) - (match.teamScores[a] ?? 0) || a - b);
  return { teams, ids: teams.flatMap((t) => teamMembers(parts, t).map((p) => p.id).sort((a, b) => a - b)) };
}

/**
 * そのラウンドでチームの合計に入った点。勝ちは組に 1 回だけ (メンバー全員に同じ点が付くので最大値を 1 回)、
 * KO と道連れはメンバーそれぞれの分を足す。チーム合計 (applyTeamGains) と同じ数え方。
 */
export function teamRoundGain(gains: readonly ScoreGain[], members: readonly PlayerId[]): number {
  const own = gains.filter((g) => members.includes(g.id));
  const win = Math.max(0, ...own.filter((g) => g.reason === 'first').map((g) => g.points));
  const combat = own.filter((g) => g.reason === 'ko' || g.reason === 'assist').reduce((sum, g) => sum + g.points, 0);
  return (win > 0 ? SCORE.teamWin : 0) + combat;
}

/** 首位 (個人戦は最高得点の人たち、チーム戦は最高合計の組たち) の名前の一覧と得点。同点なら全員を並べる。 */
export function leadersOf(match: MatchState, parts: readonly ParticipantSpec[]): { readonly labels: readonly string[]; readonly score: number } {
  if (match.config.teamMode !== 'ffa') {
    const { teams } = scoreboardOrder(match, parts);
    const top = match.teamScores[teams[0] ?? 0] ?? 0;
    const tied = teams.filter((t) => (match.teamScores[t] ?? 0) === top);
    return { labels: tied.map((t) => NAMES.team[t === 0 ? 0 : 1]), score: top };
  }
  const order = sortByScore(parts.map((p) => p.id), match.scores);
  const top = match.scores[order[0] ?? 0] ?? 0;
  const tied = order.filter((id) => (match.scores[id] ?? 0) === top).sort((a, b) => a - b);
  const labels = tied.flatMap((id) => {
    const p = parts.find((q) => q.id === id);
    return p === undefined ? [] : [labelWithSlot(pickLabel(id, p.isBot), id)];
  });
  return { labels, score: labels.length === 0 ? 0 : top };
}

/**
 * スコア発表の、表の下の補足 1 行 (得点制のとき)。目標点までの残りは首位から数える: 「あと N 点で決着」。
 * 決着 (finished) か、首位が 1 組で目標点に届いた: 勝ちの表示。首位が複数で目標点以上: 同点で続く案内。
 */
export function goalFooter(match: MatchState, parts: readonly ParticipantSpec[]): string {
  const lead = leadersOf(match, parts);
  const remaining = Math.max(0, match.config.goal - lead.score);
  const names = lead.labels.join('・');
  if (match.finished) return UI_TEXT.roundEnd.win(names);
  if (remaining > 0) return UI_TEXT.scoreboard.decide(remaining);
  return lead.labels.length > 1 ? UI_TEXT.scoreboard.tieBreak : UI_TEXT.roundEnd.win(names);
}

/** 固定ラウンド (今日の島) の残り。最後のラウンドを終えたら空。 */
export function fixedFooter(roundNo: number, fixed: number): string {
  const left = fixed - roundNo;
  return left > 0 ? UI_TEXT.scoreboard.roundsLeft(left) : '';
}

/** 得点のカウントアップ (秒)。delay の間は元の得点、duration で新しい得点へ。 */
export const COUNT_UP = { delay: 0.45, duration: 0.9 } as const;

/** from → to の途中の得点 (整数)。t = 画面が出てからの秒。ゆっくり始まって最後は止まる (出 → 入の easeOut)。 */
export function countUpValue(from: number, to: number, t: number): number {
  const k = Math.min(1, Math.max(0, (t - COUNT_UP.delay) / COUNT_UP.duration));
  const eased = 1 - (1 - k) * (1 - k);
  return Math.round(from + (to - from) * eased);
}

/**
 * そのラウンドの前の得点。個人戦は id の合計から gains を引く。チーム戦 (team を渡す) はチームの合計から、
 * そのラウンドでチームに入った分 (teamRoundGain) を引く。0 未満にはしない。
 */
export function scoreBefore(match: MatchState, gains: readonly ScoreGain[], id: PlayerId, team?: TeamId): number {
  if (team !== undefined) {
    const members = match.config.participants.filter((p) => p.team === team).map((p) => p.id);
    return Math.max(0, (match.teamScores[team] ?? 0) - teamRoundGain(gains, members));
  }
  const own = gains.filter((g) => g.id === id).reduce((sum, g) => sum + g.points, 0);
  return Math.max(0, (match.scores[id] ?? 0) - own);
}
