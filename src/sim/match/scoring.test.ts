import { describe, expect, it } from 'vitest';
import { createMatch, scoreRound } from './index';
import { endedRound, makeConfig, spec } from './matchFixtures.test';

describe('scoreRound: 個人戦の得点', () => {
  it('1位 +3、単独1位なら2位 +1', () => {
    const m = createMatch(makeConfig());
    const { match, summary } = scoreRound(m, endedRound([[2], [1], [0], [3]]));
    expect(match.scores).toEqual([0, 1, 3, 0]);
    expect(summary.gains).toContainEqual({ id: 2, reason: 'first', points: 3 });
    expect(summary.gains).toContainEqual({ id: 1, reason: 'second', points: 1 });
  });

  it('KO と道連れが +1 ずつ、自滅 (stats に出ない) は 0', () => {
    const m = createMatch(makeConfig());
    const final = endedRound([[0], [1], [2], [3]], { stats: { 0: { kos: 2 }, 3: { assists: 1 } } });
    const { match, summary } = scoreRound(m, final);
    expect(match.scores).toEqual([3 + 2, 1, 0, 1]);
    expect(summary.gains).toContainEqual({ id: 0, reason: 'ko', points: 2 });
    expect(summary.gains).toContainEqual({ id: 3, reason: 'assist', points: 1 });
  });

  it('同着1位は全員 +3、2位点なし', () => {
    const m = createMatch(makeConfig());
    const { match } = scoreRound(m, endedRound([[0, 1], [2], [3]]));
    expect(match.scores).toEqual([3, 3, 0, 0]);
  });

  it('参加が2体だけなら2位点なし', () => {
    const m = createMatch(makeConfig({ participants: [spec(0), spec(1)] }));
    const { match } = scoreRound(m, endedRound([[1], [0]], { participants: [spec(0), spec(1)] }));
    expect(match.scores).toEqual([0, 3, 0, 0]);
  });

  it('参加者が id 0 と 2 だけでも正しい席に入る (3体以上でないので2位点なし)', () => {
    const parts = [spec(0), spec(2)];
    const m = createMatch(makeConfig({ participants: parts }));
    const final = endedRound([[2], [0]], { participants: parts, stats: { 2: { kos: 1 } } });
    const { match, summary } = scoreRound(m, final);
    expect(match.scores).toEqual([0, 0, 4, 0]);
    expect(summary.stats[1]).toBeNull();
    expect(summary.stats[2]?.kos).toBe(1);
  });

  it('lanternLedger に得点の数だけ積まれる', () => {
    const m = createMatch(makeConfig());
    const final = endedRound([[2], [1], [0], [3]], { stats: { 2: { kos: 1 } } });
    const { match } = scoreRound(m, final);
    expect([...match.lanternLedger].sort()).toEqual([1, 2, 2, 2, 2]);
    const next = scoreRound(match, endedRound([[1], [0], [2], [3]], { roundIndex: 1 })).match;
    expect(next.lanternLedger).toHaveLength(5 + 4);
    expect(next.lanternLedger.slice(0, 5)).toEqual(match.lanternLedger);
  });

  it('入力の MatchState を変えない', () => {
    const m = createMatch(makeConfig());
    const snapshot = JSON.stringify(m);
    scoreRound(m, endedRound([[0], [1], [2], [3]]));
    expect(JSON.stringify(m)).toBe(snapshot);
  });

  it('履歴、roundIndex、lastWhim、duration が進む', () => {
    const m = createMatch(makeConfig());
    const { match, summary } = scoreRound(m, endedRound([[0], [1], [2], [3]], { whim: 'fog', endedAt: 81 }));
    expect(match.roundIndex).toBe(1);
    expect(match.lastWhim).toBe('fog');
    expect(match.history).toEqual([summary]);
    expect(summary.duration).toBe(81);
    expect(summary.winnerTeam).toBeNull();
  });
});

describe('scoreRound: チーム戦', () => {
  const parts = [spec(0, 0, false), spec(1, 0, true), spec(2, 1, true), spec(3, 1, true)];
  const cfg = makeConfig({ teamMode: 'humansVsCpu', participants: parts });

  it('勝ちチームに +3、2位点なし、KO はその人のチームに +1', () => {
    const m = createMatch(cfg);
    const final = endedRound([[0, 1], [2, 3]], { participants: parts, stats: { 2: { kos: 1 } } });
    const { match, summary } = scoreRound(m, final);
    expect(match.teamScores).toEqual([3, 1, 0, 0]);
    expect(match.scores).toEqual([3, 3, 1, 0]);
    expect(summary.winnerTeam).toBe(0);
    expect(summary.gains.some((g) => g.reason === 'second')).toBe(false);
  });

  const teamsCfg = makeConfig({ teamMode: 'pairs', participants: [spec(0, 0, true), spec(1, 0, true), spec(2, 1, true), spec(3, 1, true)] });
  const teamParts = [spec(0, 0, true), spec(1, 0, true), spec(2, 1, true), spec(3, 1, true)];

  it('勝ちチームで先に消灯した仲間にも +3 (生存者が1人でも)', () => {
    const m = createMatch(teamsCfg);
    const { match, summary } = scoreRound(m, endedRound([[0], [2], [3], [1]], { participants: teamParts }));
    expect(match.scores).toEqual([3, 3, 0, 0]);
    expect(match.teamScores).toEqual([3, 0, 0, 0]);
    expect(match.lanternLedger).toHaveLength(6);
    expect(summary.winnerTeam).toBe(0);
  });

  it('両チーム同時全滅は両方 +3、winnerTeam は null、同点首位で続行', () => {
    const m = createMatch(teamsCfg);
    const { match, summary } = scoreRound(m, endedRound([[0, 2], [1], [3]], { participants: teamParts }));
    expect(match.teamScores).toEqual([3, 3, 0, 0]);
    expect(match.scores).toEqual([3, 3, 3, 3]);
    expect(summary.winnerTeam).toBeNull();
    expect(match.finished).toBe(false);
  });
});

describe('マッチ終了', () => {
  it('目標点以上の単独首位で終了', () => {
    const m = createMatch(makeConfig({ goal: 5 }));
    const r1 = scoreRound(m, endedRound([[0], [1], [2], [3]])).match;     // 0:3 1:1
    expect(r1.finished).toBe(false);
    const r2 = scoreRound(r1, endedRound([[0], [1], [2], [3]], { roundIndex: 1 })).match;   // 0:6
    expect(r2.finished).toBe(true);
    expect(r2.winners).toEqual([0]);
  });

  it('同点首位は続行', () => {
    const m = createMatch(makeConfig({ goal: 3 }));
    const r = scoreRound(m, endedRound([[0, 1], [2], [3]])).match;   // 3対3
    expect(r.finished).toBe(false);
    expect(r.winners).toEqual([]);
  });

  it('目標点未満なら続行', () => {
    const m = createMatch(makeConfig({ goal: 10 }));
    expect(scoreRound(m, endedRound([[0], [1], [2], [3]])).match.finished).toBe(false);
  });

  it('fixedRounds はその回数で終了 (同点首位は全員が勝者)', () => {
    const m = createMatch(makeConfig({ mode: 'daily', fixedRounds: 2, goal: 99 }));
    const r1 = scoreRound(m, endedRound([[0], [1], [2], [3]])).match;
    expect(r1.finished).toBe(false);
    const r2 = scoreRound(r1, endedRound([[1], [0], [2], [3]], { roundIndex: 1 })).match;   // 0:4 1:4
    expect(r2.finished).toBe(true);
    expect(r2.winners).toEqual([0, 1]);
  });

  it('チーム戦の勝者は勝ちチームの全員', () => {
    const parts = [spec(0, 0, false), spec(1, 0, true), spec(2, 1, true), spec(3, 1, true)];
    const m = createMatch(makeConfig({ teamMode: 'pairs', participants: parts, goal: 3 }));
    const r = scoreRound(m, endedRound([[2, 3], [0, 1]], { participants: parts })).match;
    expect(r.finished).toBe(true);
    expect(r.winners).toEqual([2, 3]);
  });
});
