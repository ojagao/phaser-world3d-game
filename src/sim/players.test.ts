import { describe, expect, it } from 'vitest';
import { chargeLevel, getPlayer } from './players';
import { makeTestRound } from './testing';
import type { PlayerId } from './types';

describe('getPlayer', () => {
  it('4人の状態で id どおりの人を返す', () => {
    const round = makeTestRound();
    for (const id of [0, 1, 2, 3] as const) expect(getPlayer(round, id)?.id).toBe(id);
  });

  it('ids: [0, 2] の状態では添字ではなく id で引く', () => {
    const round = makeTestRound({}, { ids: [0, 2] });
    expect(round.players.map((p) => p.id)).toEqual([0, 2]);
    expect(getPlayer(round, 0)?.id).toBe(0);
    expect(getPlayer(round, 2)?.id).toBe(2);
    // players[1] は id 2。添字で引いてはいけない
    expect(round.players[1]?.id).toBe(2);
  });

  it('不参加の id は null', () => {
    const round = makeTestRound({}, { ids: [0, 2] });
    expect(getPlayer(round, 1)).toBeNull();
    expect(getPlayer(round, 3)).toBeNull();
    expect(getPlayer(round, 7 as PlayerId)).toBeNull();
  });
});

describe('chargeLevel (改訂9 1-3)', () => {
  it('段の境目: 33 / 34、66 / 67、99 / 100', () => {
    const levels = [0, 1, 33, 34, 66, 67, 99, 100].map(chargeLevel);
    expect(levels).toEqual([0, 0, 0, 1, 1, 2, 2, 3]);
  });

  it('端数でも境目の手前は低い段のまま、範囲外は端の段', () => {
    expect(chargeLevel(33.9)).toBe(0);
    expect(chargeLevel(66.9)).toBe(1);
    expect(chargeLevel(99.9)).toBe(2);
    expect(chargeLevel(-5)).toBe(0);
    expect(chargeLevel(250)).toBe(3);
  });
});
