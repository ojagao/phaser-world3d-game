import { describe, expect, it } from 'vitest';
import { EMPTY_SKIP_VOTE, stepSkipVote, type SkipVote } from './skipVote';
import type { PlayerId } from '../sim/types';

function hold(vote: SkipVote, holding: readonly boolean[], voters: readonly PlayerId[], frames: number) {
  let v = vote;
  let last = stepSkipVote(v, holding, voters, 0, 0.8);
  for (let i = 0; i < frames; i++) {
    last = stepSkipVote(v, holding, voters, 1 / 60, 0.8);
    v = last.vote;
  }
  return last;
}

describe('skipVote', () => {
  it('全員が0.8秒押し続けると成立する', () => {
    const r = hold(EMPTY_SKIP_VOTE, [true, true, false, false], [0, 1], 48);
    expect(r.passed).toBe(true);
    expect(r.progress01[0]).toBe(1);
  });
  it('0.8秒に届く前は成立しない。進みは割合で出る', () => {
    const r = hold(EMPTY_SKIP_VOTE, [true, true, false, false], [0, 1], 24);
    expect(r.passed).toBe(false);
    expect(r.progress01[0]).toBeCloseTo(0.5, 6);
  });
  it('1人でも離すとその人の進みが0に戻る', () => {
    const mid = hold(EMPTY_SKIP_VOTE, [true, true, false, false], [0, 1], 36);
    const r = stepSkipVote(mid.vote, [true, false, false, false], [0, 1], 1 / 60, 0.8);
    expect(r.progress01[1]).toBe(0);
    expect(r.progress01[0]).toBeGreaterThan(0.5);
    expect(r.passed).toBe(false);
  });
  it('voters が空なら成立しない', () => {
    expect(hold(EMPTY_SKIP_VOTE, [true, true, true, true], [], 60).passed).toBe(false);
  });
  it('voters 以外が押さなくても成立する。添字は PlayerId (id 0 と 2 だけ)', () => {
    const r = hold(EMPTY_SKIP_VOTE, [true, false, true, false], [0, 2], 48);
    expect(r.passed).toBe(true);
    expect(r.progress01).toHaveLength(4);
  });
  it('引数を書き換えない', () => {
    const vote: SkipVote = { held: [0.1, 0, 0, 0] };
    stepSkipVote(vote, [true, false, false, false], [0], 0.5, 0.8);
    expect(vote.held).toEqual([0.1, 0, 0, 0]);
  });
});
