import { describe, expect, it } from 'vitest';
import { makeTestIsland } from '../../sim/testing';
import { createRingBuffer, isSubmerged, trailPlacement } from './decals';

describe('trailPlacement', () => {
  const cone = makeTestIsland({ kind: 'cone' });
  it('緩い斜面の陸には置ける。法線は上向き寄り、y は地面のすぐ上', () => {
    const p = trailPlacement(cone, 6, 0, 1.4);
    expect(p).not.toBeNull();
    expect(p?.ny).toBeGreaterThan(0.85);
    expect(p?.y).toBeGreaterThan(0);
  });
  it('水没している場所には置けない', () => {
    expect(trailPlacement(cone, 17, 0, 1.4)).toBeNull();
    expect(isSubmerged(1.0, 1.4)).toBe(true);
    expect(isSubmerged(1.35, 1.4)).toBe(false);
  });
  it('32° を超える斜面には置けない (30° は置ける)', () => {
    const steep = makeTestIsland({ kind: 'ramp', slopeDeg: 40 });
    const gentle = makeTestIsland({ kind: 'ramp', slopeDeg: 30 });
    expect(trailPlacement(steep, 0, 0, 0)).toBeNull();
    expect(trailPlacement(gentle, 0, 0, 0)).not.toBeNull();
  });
});

describe('createRingBuffer', () => {
  it('上限を超えると古いものから返す', () => {
    const buf = createRingBuffer<number>(3);
    expect([1, 2, 3].map((n) => buf.push(n))).toEqual([null, null, null]);
    expect(buf.push(4)).toBe(1);
    expect(buf.items()).toEqual([2, 3, 4]);
    expect(buf.size()).toBe(3);
  });
  it('removeWhere と clear', () => {
    const buf = createRingBuffer<number>(5);
    [1, 2, 3, 4].forEach((n) => buf.push(n));
    expect(buf.removeWhere((n) => n % 2 === 0)).toEqual([2, 4]);
    expect(buf.items()).toEqual([1, 3]);
    expect(buf.clear()).toEqual([1, 3]);
    expect(buf.size()).toBe(0);
  });
});
