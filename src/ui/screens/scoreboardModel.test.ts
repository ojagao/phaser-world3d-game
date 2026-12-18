import { describe, expect, it } from 'vitest';
import { createMatch } from '../../sim/match';
import { makeConfig } from '../../sim/match/matchFixtures.test';
import type { MatchState, ScoreGain } from '../../sim/types';
import { COUNT_UP, countUpValue, fixedFooter, goalFooter, leadersOf, scoreBefore, scoreboardOrder, teamRoundGain } from './scoreboardModel';

function teamMatch(teamScores: readonly number[]): MatchState {
  const parts = makeConfig().participants.map((p, i) => ({ ...p, team: (i < 2 ? 0 : 1) as 0 | 1 }));
  return { ...createMatch(makeConfig({ teamMode: 'pairs', participants: parts })), teamScores };
}

describe('teamRoundGain', () => {
  it('勝ちは組に 1 回だけ、KO と道連れはメンバー分を足す', () => {
    const gains: ScoreGain[] = [
      { id: 0, reason: 'first', points: 3 }, { id: 1, reason: 'first', points: 3 },
      { id: 0, reason: 'ko', points: 2 }, { id: 1, reason: 'assist', points: 1 }, { id: 2, reason: 'ko', points: 4 },
    ];
    expect(teamRoundGain(gains, [0, 1])).toBe(6);
    expect(teamRoundGain(gains, [2, 3])).toBe(4);
    expect(teamRoundGain([], [0, 1])).toBe(0);
  });
});

describe('scoreboardOrder / leadersOf', () => {
  it('チーム戦は合計の高い組が先 (同点は 0 → 1)。チーム内は id 順', () => {
    const m = teamMatch([2, 5, 0, 0]);
    expect(scoreboardOrder(m, m.config.participants)).toEqual({ teams: [1, 0], ids: [2, 3, 0, 1] });
    const tie = teamMatch([4, 4, 0, 0]);
    expect(scoreboardOrder(tie, tie.config.participants).teams).toEqual([0, 1]);
  });

  it('首位: 個人戦は最高得点の人、チーム戦は最高合計の組の名前', () => {
    const solo: MatchState = { ...createMatch(makeConfig()), scores: [1, 7, 3, 0] };
    expect(leadersOf(solo, solo.config.participants).score).toBe(7);
    const m = teamMatch([2, 5, 0, 0]);
    expect(leadersOf(m, m.config.participants)).toEqual({ labels: ['紫組'], score: 5 });
  });
});

describe('goalFooter', () => {
  const ffa = (scores: readonly number[], goal = 5, finished = false): MatchState => {
    const base = createMatch(makeConfig({ goal }));
    return { ...base, scores, finished };
  };
  it('首位が 1 人で目標点に届いていない: 「あと N 点で決着」', () => {
    const m = ffa([3, 1, 0, 0]);
    expect(goalFooter(m, m.config.participants)).toBe('あと 2 点で決着');
  });
  it('首位が同点 2 人で目標点未満: 同じく「あと N 点で決着」', () => {
    const m = ffa([3, 3, 1, 0]);
    expect(goalFooter(m, m.config.participants)).toBe('あと 2 点で決着');
  });
  it('首位が同点で目標点以上: 同点で続く案内 (「あと 0 点」を出さない)', () => {
    const m = ffa([6, 6, 1, 0]);
    expect(goalFooter(m, m.config.participants)).toBe('同点! 単独首位になるまで続く');
  });
  it('決着した試合: 「あと 0 点」ではなく勝ちの表示', () => {
    const m = ffa([2, 5, 1, 1], 5, true);
    expect(goalFooter(m, m.config.participants)).toBe('CPU2 の勝ち!');
  });
  it('チーム戦は首位の組の合計から数える', () => {
    const m = teamMatch([3, 3, 0, 0]);
    expect(goalFooter({ ...m, config: { ...m.config, goal: 5 } }, m.config.participants)).toBe('あと 2 点で決着');
  });
  it('固定ラウンドは残りのラウンド数。最後のラウンドのあとは空 (「ラウンド n / m」は右上だけ)', () => {
    expect(fixedFooter(1, 3)).toBe('あと 2 ラウンドで決着');
    expect(fixedFooter(3, 3)).toBe('');
  });
});

describe('countUpValue', () => {
  it('始まる前は元の得点、終わったら新しい得点', () => {
    expect(countUpValue(3, 8, 0)).toBe(3);
    expect(countUpValue(3, 8, COUNT_UP.delay)).toBe(3);
    expect(countUpValue(3, 8, COUNT_UP.delay + COUNT_UP.duration)).toBe(8);
    expect(countUpValue(3, 8, 99)).toBe(8);
  });
  it('途中は整数で、戻らずに増える', () => {
    let prev = 3;
    for (let t = 0; t <= 3; t += 0.05) {
      const v = countUpValue(3, 8, t);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it('増えない (同じ点) ならそのまま', () => {
    expect(countUpValue(5, 5, 0.7)).toBe(5);
  });
});

describe('scoreBefore', () => {
  it('個人戦はそのラウンドの得点を引く', () => {
    const gains: ScoreGain[] = [{ id: 1, reason: 'first', points: 3 }, { id: 1, reason: 'ko', points: 1 }, { id: 0, reason: 'second', points: 1 }];
    const m: MatchState = { ...teamMatch([0, 0, 0, 0]), scores: [7, 10, 3, 1] };
    const ffa: MatchState = { ...m, config: { ...m.config, teamMode: 'ffa' } };
    expect(scoreBefore(ffa, gains, 1)).toBe(6);
    expect(scoreBefore(ffa, gains, 0)).toBe(6);
    expect(scoreBefore(ffa, gains, 2)).toBe(3);
  });
  it('チーム戦はチームの合計から、そのラウンドでチームに入った分を引く (0 未満にしない)', () => {
    const gains: ScoreGain[] = [{ id: 0, reason: 'first', points: 3 }, { id: 1, reason: 'first', points: 3 }, { id: 0, reason: 'ko', points: 2 }];
    const m = teamMatch([6, 5, 0, 0]);
    expect(scoreBefore(m, gains, 0, 0)).toBe(1);
    expect(scoreBefore(teamMatch([1, 0, 0, 0]), gains, 0, 0)).toBe(0);
  });
});
