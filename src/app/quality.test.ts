import { describe, expect, it } from 'vitest';
import { createQuality, sampleQuality, type QualityState } from './quality';
import type { QualityTier } from '../contracts/render';

/** 2秒の窓を frameMs のフレームで n 回ぶん流す。 */
function windows(s: QualityState, frameMs: number, n: number): { state: QualityState; changes: QualityTier[] } {
  let state = s;
  const changes: QualityTier[] = [];
  const perWindow = Math.ceil(2000 / frameMs);
  for (let i = 0; i < n * perWindow; i++) {
    const r = sampleQuality(state, frameMs);
    state = r.state;
    if (r.changeTo !== null) changes.push(r.changeTo);
  }
  return { state, changes };
}

describe('quality', () => {
  it('19ms 超の窓が3回で1段下げる', () => {
    expect(windows(createQuality('high'), 25, 2).changes).toEqual([]);
    const r = windows(createQuality('high'), 25, 3);
    expect(r.changes).toEqual(['mid']);
    expect(r.state.tier).toBe('mid');
  });
  it('速い窓が挟まると数え直す', () => {
    let s = windows(createQuality('high'), 25, 2).state;
    s = windows(s, 10, 1).state;
    expect(s.slowWindows).toBe(0);
    expect(windows(s, 25, 2).changes).toEqual([]);
  });
  it('さらに下げても速くならなければ、元の段へ戻して固定する (30ms 一定)', () => {
    const r = windows(createQuality('high'), 30, 9);
    expect(r.changes).toEqual(['mid', 'low', 'high']);
    expect(r.state.locked).toBe(true);
    expect(windows(r.state, 30, 6).changes).toEqual([]);
    expect(windows(r.state, 30, 6).state.tier).toBe('high');
  });
  it('locked では変えない', () => {
    const r = windows(createQuality('high', true), 40, 10);
    expect(r.changes).toEqual([]);
    expect(r.state.tier).toBe('high');
  });
  it('ちょうど 19ms の窓は遅くない', () => {
    expect(windows(createQuality('high'), 19, 6).changes).toEqual([]);
  });
  it('33.3ms 一定: high → mid → low → high に戻って locked', () => {
    const r = windows(createQuality('high'), 33.3, 8);
    expect(r.changes).toEqual(['mid', 'low', 'high']);
    expect(r.state.locked).toBe(true);
  });
  it('20ms 一定: 同じく high に戻って locked', () => {
    const r = windows(createQuality('high'), 20, 8);
    expect(r.changes).toEqual(['mid', 'low', 'high']);
    expect(r.state.locked).toBe(true);
  });
  it('high 25ms → mid 17ms は mid のまま (locked でない)', () => {
    const a = windows(createQuality('high'), 25, 3);
    const b = windows(a.state, 17, 4);
    expect(b.changes).toEqual([]);
    expect(b.state.tier).toBe('mid');
    expect(b.state.locked).toBe(false);
    expect(b.state.probing).toBe(false);
  });
  it('high 30ms → mid 29ms → low 18ms は low のまま', () => {
    const a = windows(createQuality('high'), 30, 3);
    const b = windows(a.state, 29, 1);
    expect(b.changes).toEqual(['low']);
    const c = windows(b.state, 18, 4);
    expect(c.changes).toEqual([]);
    expect(c.state.tier).toBe('low');
    expect(c.state.locked).toBe(false);
  });
  it('状態を書き換えない', () => {
    const s = createQuality('high');
    sampleQuality(s, 3000);
    expect(s.windowFrames).toBe(0);
  });
});
