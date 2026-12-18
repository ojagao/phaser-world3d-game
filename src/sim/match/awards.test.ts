import { describe, expect, it } from 'vitest';
import { computeAwards, createMatch, scoreRound } from './index';
import { endedRound, makeConfig } from './matchFixtures.test';
import type { AwardId, MatchState, PlayerId, PlayerRoundStats } from '../types';

function play(rounds: readonly Partial<Record<PlayerId, Partial<PlayerRoundStats>>>[]): MatchState {
  let m = createMatch(makeConfig({ goal: 999 }));
  rounds.forEach((stats, i) => {
    m = scoreRound(m, endedRound([[0], [1], [2], [3]], { stats, roundIndex: i })).match;
  });
  return m;
}
const find = (m: MatchState, id: AwardId) => computeAwards(m).find((a) => a.id === id);

describe('computeAwards', () => {
  it('履歴が空なら称号なし', () => {
    expect(computeAwards(createMatch(makeConfig()))).toEqual([]);
  });

  it('押し出し名人: KO 最多 (1以上)、ラウンドをまたいで合算', () => {
    const m = play([{ 1: { kos: 1 }, 2: { kos: 1 } }, { 2: { kos: 1 } }]);
    expect(find(m, 'mostKo')).toEqual({ id: 'mostKo', playerId: 2, value: 2 });
    expect(find(play([{}]), 'mostKo')).toBeUndefined();
  });

  it('しぶとい灯: 生存時間の合計が最長', () => {
    const m = play([{ 0: { surviveTime: 30 }, 3: { surviveTime: 40 } }, { 0: { surviveTime: 20 } }]);
    expect(find(m, 'survivor')).toEqual({ id: 'survivor', playerId: 0, value: 50 });
  });

  it('水切り名人: 水から戻った回数が最多 (1以上)', () => {
    expect(find(play([{ 3: { waterRecoveries: 2 }, 1: { waterRecoveries: 1 } }]), 'recoverer')).toEqual({ id: 'recoverer', playerId: 3, value: 2 });
    expect(find(play([{}]), 'recoverer')).toBeUndefined();
  });

  it('相殺職人: 相殺が最多で2以上', () => {
    expect(find(play([{ 1: { clashes: 1 } }]), 'clasher')).toBeUndefined();
    expect(find(play([{ 1: { clashes: 1 } }, { 1: { clashes: 1 } }]), 'clasher')).toEqual({ id: 'clasher', playerId: 1, value: 2 });
  });

  it('道連れ上手: 道連れ点が最多 (1以上)', () => {
    expect(find(play([{ 2: { assists: 1 } }]), 'ghost')).toEqual({ id: 'ghost', playerId: 2, value: 1 });
    expect(find(play([{}]), 'ghost')).toBeUndefined();
  });

  it('同数なら id の小さい方', () => {
    expect(find(play([{ 3: { kos: 2 }, 1: { kos: 2 } }]), 'mostKo')?.playerId).toBe(1);
  });

  it('不参加の席は対象外', () => {
    const m = createMatch(makeConfig({ goal: 999 }));
    const s = scoreRound(m, endedRound([[2], [0]], { stats: { 2: { kos: 1 } } })).match;
    expect(computeAwards(s).every((a) => a.playerId === 0 || a.playerId === 2)).toBe(true);
  });

  it('吹き消し名人: 吹き消しの KO が最多 (1 以上)。同数なら id の小さい方', () => {
    const m = play([{ 1: { snuffs: 1 }, 3: { snuffs: 2 } }, { 1: { snuffs: 1 } }]);
    expect(find(m, 'snuffer')).toEqual({ id: 'snuffer', playerId: 1, value: 2 });
    expect(find(play([{ 0: { kos: 3 } }]), 'snuffer')).toBeUndefined();
  });

  it('火種あつめ名人: 拾った火種が最多 (1 以上)', () => {
    const m = play([{ 2: { embers: 5 }, 0: { embers: 4 } }, { 0: { embers: 2 } }]);
    expect(find(m, 'collector')).toEqual({ id: 'collector', playerId: 0, value: 6 });
    expect(find(play([{}]), 'collector')).toBeUndefined();
  });
});
