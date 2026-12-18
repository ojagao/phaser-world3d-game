import { describe, expect, it } from 'vitest';
import type { MatchState } from '../../sim/types';
import { BASE_FLOW, MATCH, PARTS, TEAM_MATCH } from '../sandboxFrames/shared';
import { awardLines, journeyLine, resultNote, resultTableRows } from './resultRows';

describe('awardLines', () => {
  it('新しい称号 2 つも名前になる。最大 5 つ', () => {
    const lines = awardLines([
      { id: 'snuffer', playerId: 0, value: 2 }, { id: 'collector', playerId: 1, value: 9 }, { id: 'mostKo', playerId: 2, value: 1 },
      { id: 'survivor', playerId: 3, value: 1 }, { id: 'ghost', playerId: 0, value: 1 }, { id: 'clasher', playerId: 1, value: 1 },
    ], PARTS);
    expect(lines).toHaveLength(5);
    expect(lines[0]).toMatchObject({ title: '吹き消し名人', who: '1P' });
    expect(lines[1]).toMatchObject({ title: '火種あつめ名人', who: '2P' });
    expect(lines[2]?.who).toBe('CPU3');
  });
  it('称号がなければ空', () => {
    expect(awardLines([], PARTS)).toEqual([]);
  });
});

describe('journeyLine', () => {
  it('残機が 0 の負けは案内だけ', () => {
    expect(journeyLine({ night: 4, lives: 0, cleared: false, lastStars: null })).toContain('残機');
  });
  it('クリアは星を出す', () => {
    expect(journeyLine({ night: 1, lives: 2, cleared: true, lastStars: 3 })).toContain('星');
  });
});

describe('resultNote', () => {
  it('今日の島の新記録は強調する', () => {
    const flow = { ...BASE_FLOW, mode: 'daily' as const, newDailyBest: true };
    expect(resultNote(flow, null)).toMatchObject({ strong: true });
    expect(resultNote(flow, null).text).toContain('ベスト更新');
  });
  it('新記録でなければベストを灰で出す', () => {
    const r = resultNote({ ...BASE_FLOW, mode: 'daily' as const }, null);
    expect(r.strong).toBe(false);
    expect(r.text).toContain('14');
  });
  it('対戦は空', () => {
    expect(resultNote(BASE_FLOW, null).text).toBe('');
  });
});

describe('resultTableRows: 組と組のあいだの余白', () => {
  const rowsOf = (match: MatchState): readonly string[] => resultTableRows(match, match.config.participants, null).map((r) => (r.emphasis === 'gap' ? 'gap' : String(r.cells[0] ?? '')));

  it('チーム戦は 2 つ目の組の見出しの前に余白の行が 1 つ入る (先頭の前と末尾のあとには入れない)', () => {
    const rows = rowsOf(TEAM_MATCH);
    expect(rows.filter((r) => r === 'gap')).toHaveLength(1);
    expect(rows[0]).not.toBe('gap');
    expect(rows[rows.length - 1]).not.toBe('gap');
    const at = rows.indexOf('gap');
    expect(resultTableRows(TEAM_MATCH, TEAM_MATCH.config.participants, null)[at + 1]?.cells[1]).toBe('');   // 次は組の見出し
  });
  it('個人戦には余白の行が無い', () => {
    expect(rowsOf(MATCH)).not.toContain('gap');
  });
});
