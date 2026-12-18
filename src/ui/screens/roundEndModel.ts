// 決着の表の行 (純粋。phaser を import しない)。そのラウンドの順位と得点だけ (合計はスコア発表が出す)。
import type { PlayerId, RoundSummary } from '../../sim/types';

export interface RoundEndRow {
  readonly id: PlayerId;
  readonly rank: number;
  /** そのラウンドで入った点。 */
  readonly points: number;
  /** 勝者の行 (落款と大きい文字)。引き分け (先頭が複数で組の勝ちでない) は誰も勝ちにしない。 */
  readonly win: boolean;
}

/** 個人戦は同順位 (ranking の同じ組) に同じ番号を振り、次は人数ぶん飛ばす。チーム戦は組の順位。 */
export function roundEndRows(summary: RoundSummary, teamed: boolean): readonly RoundEndRow[] {
  const top = summary.ranking[0] ?? [];
  const decided = top.length > 0 && (top.length === 1 || summary.winnerTeam !== null);
  let before = 0;
  return summary.ranking.flatMap((group, gi) => {
    const rank = teamed ? gi + 1 : before + 1;
    before += group.length;
    return group.map((id): RoundEndRow => ({
      id, rank,
      points: summary.gains.filter((g) => g.id === id).reduce((sum, g) => sum + g.points, 0),
      win: decided && gi === 0,
    }));
  });
}
