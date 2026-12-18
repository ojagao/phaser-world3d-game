import { describe, expect, it } from 'vitest';
import { makeConfig } from '../../sim/match/matchFixtures.test';
import { createMatch } from '../../sim/match';
import type { MatchState, RoundSummary, ScoreGain } from '../../sim/types';
import { buildResultRows, contribOf, fitFontSize } from './resultModel';

function round(index: number, gains: readonly ScoreGain[]): RoundSummary {
  return { roundIndex: index, islandKind: 'twin', whim: 'none', duration: 30, ranking: [[0], [1]], winnerTeam: null, gains, stats: [null, null, null, null] };
}

function teamMatch(): MatchState {
  const parts = makeConfig().participants.map((p, i) => ({ ...p, team: (i < 2 ? 1 : 0) as 0 | 1 }));
  const base = createMatch(makeConfig({ teamMode: 'pairs', participants: parts, fixedRounds: 2 }));
  return {
    ...base,
    scores: [4, 4, 5, 1],            // 個人の合計 (勝ちの +3 が全員に入る) は順位と食い違って見える
    teamScores: [6, 5, 0, 0],        // チーム 0 (2P, 3P) 合計 6、チーム 1 (0P, 1P) 合計 5
    winners: [2, 3],
    history: [
      round(0, [{ id: 2, reason: 'first', points: 3 }, { id: 3, reason: 'first', points: 3 }, { id: 2, reason: 'ko', points: 2 }, { id: 0, reason: 'assist', points: 1 }]),
      round(1, [{ id: 2, reason: 'ko', points: 1 }, { id: 3, reason: 'assist', points: 2 }]),
    ],
  };
}

describe('contribOf', () => {
  it('ko と assist だけを人ごとに数える (first / second は数えない)', () => {
    const m = teamMatch();
    expect(contribOf(m, 2)).toEqual({ kos: 3, assists: 0 });
    expect(contribOf(m, 3)).toEqual({ kos: 0, assists: 2 });
    expect(contribOf(m, 0)).toEqual({ kos: 0, assists: 1 });
    expect(contribOf(m, 1)).toEqual({ kos: 0, assists: 0 });
    expect(contribOf(null, 0)).toEqual({ kos: 0, assists: 0 });
  });
});

describe('buildResultRows', () => {
  it('チーム戦: 順位の高い組から、見出しの下にメンバー行。見出し 2 + メンバー 4 = 6 行', () => {
    const m = teamMatch();
    const rows = buildResultRows(m, m.config.participants);
    expect(rows.map((r) => r.kind)).toEqual(['head', 'member', 'member', 'head', 'member', 'member']);
    expect(rows[0]).toEqual({ kind: 'head', team: 0, rank: 1, total: 6, won: true });
    expect(rows[3]).toEqual({ kind: 'head', team: 1, rank: 2, total: 5, won: false });
    expect(rows.flatMap((r) => (r.kind === 'member' ? [r.id] : []))).toEqual([2, 3, 0, 1]);
  });

  it('同点の組は 0 → 1 の順で、どちらも 1 位', () => {
    const m = { ...teamMatch(), teamScores: [4, 4, 0, 0] };
    const rows = buildResultRows(m, m.config.participants);
    expect(rows.filter((r) => r.kind === 'head').map((r) => (r.kind === 'head' ? [r.team, r.rank] : []))).toEqual([[0, 1], [1, 1]]);
  });

  it('個人戦: 得点順の solo 行 (同点は同順位、id 昇順)', () => {
    const base = createMatch(makeConfig());
    const m: MatchState = { ...base, scores: [3, 5, 3, 0] };
    const rows = buildResultRows(m, m.config.participants);
    expect(rows).toEqual([
      { kind: 'solo', id: 1, rank: 1, score: 5 }, { kind: 'solo', id: 0, rank: 2, score: 3 },
      { kind: 'solo', id: 2, rank: 2, score: 3 }, { kind: 'solo', id: 3, rank: 4, score: 0 },
    ]);
  });
});

describe('fitFontSize', () => {
  it('収まるなら基準のまま、超えるなら 0.9 倍まで縮める', () => {
    expect(fitFontSize('あいう', 24, 200)).toBe(24);
    expect(fitFontSize('あいうえおかきくけこ', 24, 230)).toBe(23);   // 240px を 230px に縮める
    expect(fitFontSize('あいうえおかきくけこ', 24, 100)).toBe(22);   // 0.9 倍が下限
  });
});
