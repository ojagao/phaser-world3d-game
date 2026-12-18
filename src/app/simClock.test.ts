import { describe, expect, it } from 'vitest';
import { advanceClock, createClock, crowdCount, requestHitstop, requestSlow, setSpeed, type SimClock } from './simClock';

const F = 1 / 60;

function run(clock: SimClock, frames: number, dt: number): { clock: SimClock; steps: number } {
  let c = clock;
  let steps = 0;
  for (let i = 0; i < frames; i++) {
    const a = advanceClock(c, dt);
    c = a.clock;
    steps += a.steps;
  }
  return { clock: c, steps };
}

describe('advanceClock', () => {
  it('1/60 の累積で60フレームに60ステップ', () => {
    expect(run(createClock(), 60, F).steps).toBe(60);
  });
  it('端数は alpha に出る', () => {
    const a = advanceClock(createClock(), F * 1.5);
    expect(a.steps).toBe(1);
    expect(a.alpha).toBeCloseTo(0.5, 6);
  });
  it('1フレーム最大 5 ステップ。超えた分は捨てる', () => {
    const a = advanceClock(createClock(), 1);
    expect(a.steps).toBe(5);
    expect(a.alpha).toBeLessThan(1);
    expect(advanceClock(a.clock, 0).steps).toBe(0);
  });
  it('speed 3 で3倍進み、上限は 15', () => {
    const c = setSpeed(createClock(), 3);
    expect(advanceClock(c, F).steps).toBe(3);
    expect(advanceClock(c, 1).steps).toBe(15);
  });
  it('setSpeed は 1〜8 に収める', () => {
    expect(setSpeed(createClock(), 99).speed).toBe(8);
    expect(setSpeed(createClock(), 0).speed).toBe(1);
  });
  it('ヒットストップ中は0ステップで残りが減る', () => {
    const c = requestHitstop(createClock(), 100, 2);
    const a = advanceClock(c, F);
    expect(a.steps).toBe(0);
    expect(a.frozen).toBe(true);
    expect(a.clock.hitstop).toBeCloseTo(0.1 - F, 9);
  });
  it('ヒットストップが途中で終わると残りの実時間でステップする', () => {
    const c = requestHitstop(createClock(), 10, 2);
    const a = advanceClock(c, 0.05);
    expect(a.frozen).toBe(false);
    expect(a.steps).toBe(2);
  });
  it('スローは倍率で進み、終わると 1 に戻る', () => {
    const c = requestSlow(createClock(), 0.3, 2);
    expect(run(c, 60, F).steps).toBe(18);
    const done = run(c, 130, F).clock;
    expect(done.slowRemaining).toBe(0);
    expect(done.timeScale).toBe(1);
    expect(run(done, 60, F).steps).toBe(60);
  });
  it('スローの最後の戻し時間は倍率が 1 に近づく', () => {
    const base = requestSlow(createClock(), 0.3, 0.4);
    const early = advanceClock({ ...base, slowRemaining: 0.4 }, F);
    const late = advanceClock({ ...base, slowRemaining: 0.05 }, F);
    expect(late.clock.accumulator + late.steps * F).toBeGreaterThan(early.clock.accumulator + early.steps * F);
  });
});

describe('requestHitstop', () => {
  it('残りと新規の大きい方。上限150ms', () => {
    const a = requestHitstop(createClock(), 70, 2);
    expect(requestHitstop(a, 40, 2).hitstop).toBeCloseTo(0.07, 9);
    expect(requestHitstop(a, 400, 2).hitstop).toBeCloseTo(0.15, 9);
  });
  it('生存3人以上で0.6倍', () => {
    expect(requestHitstop(createClock(), 100, 3).hitstop).toBeCloseTo(0.06, 9);
    expect(requestHitstop(createClock(), 100, 2).hitstop).toBeCloseTo(0.1, 9);
  });
  it('0以下の要求は無視する', () => {
    const c = createClock();
    expect(requestHitstop(c, 0, 2)).toBe(c);
  });
  it('予算は 0.18 を超えて積めず、時間とともに戻る', () => {
    let c = createClock();
    for (let i = 0; i < 5; i++) c = requestHitstop(c, 70, 2);
    expect(c.stopBudget).toBeLessThanOrEqual(0.18 + 1e-9);
    // 止まった合計 (実時間 t の間) は 0.18 + 0.18 × t 以下
    let clock = createClock();
    let frozen = 0;
    let elapsed = 0;
    for (let i = 0; i < 60; i++) {
      if (i % 12 === 0) clock = requestHitstop(clock, 70, 2);
      const a = advanceClock(clock, F);
      clock = a.clock;
      elapsed += F;
      if (a.frozen) frozen += F;
    }
    expect(frozen).toBeLessThanOrEqual(0.18 + 0.18 * elapsed + 1e-9);
    const rested = run(clock, 60, F).clock;
    expect(rested.stopBudget).toBe(0);
    expect(requestHitstop(rested, 70, 2).hitstop).toBeCloseTo(0.07, 9);
  });
});

describe('crowdCount', () => {
  it('人間が 2 人以上生存なら生存者数、そうでなければ 1', () => {
    expect(crowdCount(4, 2)).toBe(4);
    expect(crowdCount(4, 4)).toBe(4);
    expect(crowdCount(4, 1)).toBe(1);
    expect(crowdCount(3, 0)).toBe(1);
  });
  it('人間 2 人生存で 3 人以上なら ×0.6、人間 1 人なら表の値のまま', () => {
    expect(requestHitstop(createClock(), 100, crowdCount(4, 2)).hitstop).toBeCloseTo(0.06, 9);
    expect(requestHitstop(createClock(), 110, crowdCount(4, 1)).hitstop).toBeCloseTo(0.11, 9);
  });
});
