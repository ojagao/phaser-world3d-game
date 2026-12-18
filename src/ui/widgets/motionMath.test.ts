import { describe, expect, it } from 'vitest';
import { enterState, MOTION, staggerDelays } from './motionMath';

describe('MOTION', () => {
  it('REV9 の値', () => {
    expect(MOTION.enterMs).toBe(180);
    expect(MOTION.staggerMs).toBe(30);
    expect(MOTION.cursorMs).toBe(120);
    expect(MOTION.liftPx).toBe(4);
  });
});

describe('staggerDelays', () => {
  it('30ms ずつ増える', () => {
    expect(staggerDelays(4)).toEqual([0, 30, 60, 90]);
    expect(staggerDelays(0)).toEqual([]);
  });
  it('最大で頭打ち', () => {
    expect(staggerDelays(20).at(-1)).toBe(300);
  });
});

describe('enterState', () => {
  it('遅れの間は透明でずれたまま、終わると不透明で元の位置', () => {
    expect(enterState(10, 30)).toEqual({ alpha: 0, offset: MOTION.slidePx });
    const done = enterState(30 + 180, 30);
    expect(done.alpha).toBe(1);
    expect(done.offset).toBe(0);
  });
  it('途中は単調に進む', () => {
    const a = enterState(60, 0).alpha;
    const b = enterState(120, 0).alpha;
    expect(b).toBeGreaterThan(a);
    expect(a).toBeGreaterThan(0);
  });
});
