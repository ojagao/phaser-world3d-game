import { describe, expect, it } from 'vitest';
import type { RoundSummary } from '../../sim/types';
import { roundEndRows } from './roundEndModel';

const summary = (ranking: RoundSummary['ranking'], gains: RoundSummary['gains'], winnerTeam: RoundSummary['winnerTeam'] = null): RoundSummary => ({
  roundIndex: 0, islandKind: 'twin', whim: 'none', duration: 60, ranking, winnerTeam, gains, stats: [null, null, null, null],
});

describe('roundEndRows', () => {
  it('個人戦は順位順。同順位は同じ番号、次の番号は人数ぶん飛ぶ', () => {
    const rows = roundEndRows(summary([[1], [0, 2], [3]], [{ id: 1, reason: 'first', points: 3 }, { id: 1, reason: 'ko', points: 1 }, { id: 0, reason: 'second', points: 1 }]), false);
    expect(rows.map((r) => [r.id, r.rank])).toEqual([[1, 1], [0, 2], [2, 2], [3, 4]]);
    expect(rows[0]).toMatchObject({ points: 4, win: true });
    expect(rows[1]).toMatchObject({ points: 1, win: false });
    expect(rows[3]).toMatchObject({ points: 0, win: false });
  });
  it('チーム戦は組の順位。勝った組の全員が勝ち', () => {
    const rows = roundEndRows(summary([[0, 2], [1, 3]], [{ id: 0, reason: 'first', points: 3 }, { id: 2, reason: 'first', points: 3 }], 0), true);
    expect(rows.map((r) => [r.id, r.rank, r.win])).toEqual([[0, 1, true], [2, 1, true], [1, 2, false], [3, 2, false]]);
  });
  it('同点の先頭同士 (引き分け) は誰も勝ちにしない', () => {
    const rows = roundEndRows(summary([[0, 1], [2], [3]], []), false);
    expect(rows.every((r) => !r.win)).toBe(true);
  });
  it('ranking が空なら行なし', () => {
    expect(roundEndRows(summary([], []), false)).toEqual([]);
  });
});
