// 結果画面の行の組み立て (純関数。phaser を import しない)。チーム戦はチーム単位 (見出し + メンバー) で並べる。
import { SCORE } from '../../config/tuning';
import type { MatchState, ParticipantSpec, PlayerId, TeamId } from '../../sim/types';
import { rankOf, sortByScore, textWidthPx } from '../format';

const TEAMS: readonly TeamId[] = [0, 1];

export interface Contrib { readonly kos: number; readonly assists: number }

/** その人の KO 数と道連れ数 (各ラウンドの gains のうち reason が ko / assist のものを、1 回あたりの点で割って数える)。 */
export function contribOf(match: MatchState | null, id: PlayerId): Contrib {
  let kos = 0;
  let assists = 0;
  for (const round of match?.history ?? []) {
    for (const g of round.gains) {
      if (g.id !== id) continue;
      if (g.reason === 'ko') kos += Math.round(g.points / SCORE.ko);
      else if (g.reason === 'assist') assists += Math.round(g.points / SCORE.assist);
    }
  }
  return { kos, assists };
}

export type ResultRowModel =
  | { readonly kind: 'solo'; readonly id: PlayerId; readonly rank: number; readonly score: number }
  | { readonly kind: 'head'; readonly team: TeamId; readonly rank: number; readonly total: number; readonly won: boolean }
  | { readonly kind: 'member'; readonly id: PlayerId; readonly kos: number; readonly assists: number };

/**
 * 結果の行。個人戦は得点順の solo 行。チーム戦は順位の高い組から、見出し (組の順位と合計) の下にメンバー行
 * (チーム内は id 順。右端は個人の合計ではなく KO 数と道連れ数)。同点の組は 0 → 1 の順で、順位は同じ。
 */
export function buildResultRows(match: MatchState | null, parts: readonly ParticipantSpec[]): readonly ResultRowModel[] {
  const scores = match?.scores ?? [];
  if (match === null || match.config.teamMode === 'ffa') {
    const order = sortByScore(parts.map((p) => p.id), scores);
    const ranks = rankOf(order, scores);
    return order.map((id, i): ResultRowModel => ({ kind: 'solo', id, rank: ranks.get(id) ?? i + 1, score: scores[id] ?? 0 }));
  }
  const present = TEAMS.filter((t) => parts.some((p) => p.team === t));
  const teamOrder = [...present].sort((a, b) => (match.teamScores[b] ?? 0) - (match.teamScores[a] ?? 0) || a - b);
  const teamRank = rankOf(teamOrder, match.teamScores);
  return teamOrder.flatMap((team): ResultRowModel[] => {
    const members = parts.filter((p) => p.team === team).map((p) => p.id).sort((a, b) => a - b);
    const head: ResultRowModel = {
      kind: 'head', team, rank: teamRank.get(team) ?? 1, total: match.teamScores[team] ?? 0, won: members.some((id) => match.winners.includes(id)),
    };
    return [head, ...members.map((id): ResultRowModel => ({ kind: 'member', id, ...contribOf(match, id) }))];
  });
}

/** text が maxWidth に収まる文字サイズ。baseSize の minScale 倍までしか縮めない (それでも収まらなければ minScale 倍を返す)。 */
export function fitFontSize(text: string, baseSize: number, maxWidth: number, minScale = 0.9): number {
  const widest = Math.max(1, ...text.split('\n').map((line) => textWidthPx(line, baseSize)));
  const scale = Math.min(1, maxWidth / widest);
  return Math.round(baseSize * Math.max(minScale, scale));
}
