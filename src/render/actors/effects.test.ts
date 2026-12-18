import { describe, expect, it } from 'vitest';
import type { MeteorState } from '../../sim/types';
import { flashIntensity } from './flashes';
import { dotPosition, meteorBallPosition } from './meteors';
import { easeOutCubic, ringState } from './rings';

const meteor = (t: number): MeteorState => ({ id: 1, x: 3, z: -2, groundY: 5, t, radius: 3.6 });

describe('ringState (衝撃波リング)', () => {
  it('0.3 から半径へ 0.25 秒で広がり、alpha は 1 → 0', () => {
    expect(ringState(0, 4)).toEqual({ radius: 0.3, alpha: 1 });
    const end = ringState(0.25, 4);
    expect(end.radius).toBeCloseTo(4, 9);
    expect(end.alpha).toBeCloseTo(0, 9);
    expect(ringState(0.1, 4).radius).toBeGreaterThan(ringState(0.05, 4).radius);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 9);
  });
});

describe('flashIntensity', () => {
  it('強度 i → 0 を sec 秒で', () => {
    expect(flashIntensity(5, 0, 0.35)).toBe(5);
    expect(flashIntensity(5, 0.175, 0.35)).toBeCloseTo(2.5, 9);
    expect(flashIntensity(5, 0.35, 0.35)).toBe(0);
  });
});

describe('流星', () => {
  it('予告の点は半径の円周に 12 個並び、時間とともに内側へ収束する', () => {
    const n = 12;
    const r0 = Math.hypot(dotPosition(meteor(0), 0, n).x - 3, dotPosition(meteor(0), 0, n).z + 2);
    const r1 = Math.hypot(dotPosition(meteor(1.5), 0, n).x - 3, dotPosition(meteor(1.5), 0, n).z + 2);
    expect(r0).toBeCloseTo(3.6, 9);
    expect(r1).toBeLessThan(r0);
    expect(r1).toBeGreaterThan(0.5 * 3.6);
    const spacing = Math.hypot(dotPosition(meteor(0), 0, n).x - dotPosition(meteor(0), 1, n).x, dotPosition(meteor(0), 0, n).z - dotPosition(meteor(0), 1, n).z);
    expect(spacing).toBeGreaterThan(1.5);
  });
  it('球は予告の最後の 0.6 秒だけ、(標的 + (6, 30, −4)) から標的へ落ちる', () => {
    expect(meteorBallPosition(meteor(1.0))).toBeNull();
    const start = meteorBallPosition(meteor(1.6));
    expect(start).toMatchObject({ x: 9, y: 35, z: -6 });
    const end = meteorBallPosition(meteor(2.2));
    expect(end?.x).toBeCloseTo(3, 9);
    expect(end?.y).toBeCloseTo(5, 9);
    expect(end?.z).toBeCloseTo(-2, 9);
  });
});
