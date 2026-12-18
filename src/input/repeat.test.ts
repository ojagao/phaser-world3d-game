import { describe, expect, it } from 'vitest';
import { IDLE_REPEAT, stepRepeat } from './repeat';

describe('stepRepeat', () => {
  it('fires on the first held frame, then after 0.25 s, then every 0.12 s', () => {
    let s = IDLE_REPEAT;
    const fires: number[] = [];
    for (let t = 0; t <= 800; t += 10) {
      const r = stepRepeat(s, true, t, false);
      s = r.state;
      if (r.fire) fires.push(t);
    }
    expect(fires).toEqual([0, 250, 370, 490, 610, 730]);
  });
  it('does not fire when the press was already emitted externally, but keeps the timing', () => {
    let s = IDLE_REPEAT;
    const first = stepRepeat(s, true, 0, true);
    expect(first.fire).toBe(false);
    s = first.state;
    expect(stepRepeat(s, true, 100, false).fire).toBe(false);
    expect(stepRepeat(s, true, 250, false).fire).toBe(true);
  });
  it('resets on release', () => {
    const held = stepRepeat(IDLE_REPEAT, true, 0, false).state;
    const released = stepRepeat(held, false, 50, false);
    expect(released.fire).toBe(false);
    expect(released.state).toEqual(IDLE_REPEAT);
    expect(stepRepeat(released.state, true, 60, false).fire).toBe(true);
  });
  it('does not burst-fire after a long frame', () => {
    const s = stepRepeat(IDLE_REPEAT, true, 0, false).state;
    const r = stepRepeat(s, true, 5000, false);
    expect(r.fire).toBe(true);
    expect(stepRepeat(r.state, true, 5010, false).fire).toBe(false);
  });
});
