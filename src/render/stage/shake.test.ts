import { describe, expect, it } from 'vitest';
import { SHAKE } from '../../config/feel/camera';
import { addTrauma, holdFloor, kickFovState, shakeOffset, stepFovKick, stepShake, type ShakeState } from './shake';

const zero: ShakeState = { trauma: 0, floor: 0, floorT: 0 };

describe('shake', () => {
  it('addTrauma は加算して上限 1', () => {
    expect(addTrauma(zero, 0.3).trauma).toBeCloseTo(0.3, 9);
    expect(addTrauma(addTrauma(zero, 0.7), 0.7).trauma).toBe(1);
    expect(addTrauma(zero, -1).trauma).toBe(0);
  });

  it('元の状態を書き換えない', () => {
    const s: ShakeState = { trauma: 0.2, floor: 0, floorT: 0 };
    addTrauma(s, 0.5);
    stepShake(s, 1);
    expect(s.trauma).toBe(0.2);
  });

  it('毎秒 1.6 ずつ減衰し、0 で止まる', () => {
    const s = stepShake({ trauma: 1, floor: 0, floorT: 0 }, 0.25);
    expect(s.trauma).toBeCloseTo(1 - SHAKE.decayPerSec * 0.25, 9);
    expect(stepShake({ trauma: 0.1, floor: 0, floorT: 0 }, 5).trauma).toBe(0);
  });

  it('下限 (潮の上昇中) は保持時間のあいだ trauma を下回らせない', () => {
    let s = holdFloor(zero, SHAKE.tideFloor, SHAKE.tideFloorSec);
    s = stepShake(s, 0.1);
    expect(s.trauma).toBeCloseTo(SHAKE.tideFloor, 9);
    for (let i = 0; i < 20; i++) s = stepShake(s, 0.1);   // 2.1 秒
    expect(s.trauma).toBeCloseTo(SHAKE.tideFloor, 9);
    for (let i = 0; i < 10; i++) s = stepShake(s, 0.1);   // 3.1 秒 (保持切れ)
    expect(s.trauma).toBe(0);
  });

  it('大きな trauma は下限があっても通常どおり減る', () => {
    let s = holdFloor({ trauma: 1, floor: 0, floorT: 0 }, SHAKE.tideFloor, 2.5);
    s = stepShake(s, 0.2);
    expect(s.trauma).toBeCloseTo(1 - SHAKE.decayPerSec * 0.2, 9);
  });

  it('scale 0 では常にオフセット 0', () => {
    const s: ShakeState = { trauma: 1, floor: 0, floorT: 0 };
    for (let t = 0; t < 3; t += 0.13) {
      expect(shakeOffset(s, t, 0)).toEqual({ x: 0, y: 0, roll: 0 });
    }
  });

  it('trauma が 0 ならオフセット 0。大きいほど振れ幅の上限が増え、14px / 10px / 0.02rad を超えない', () => {
    expect(shakeOffset(zero, 1.23, 1)).toEqual({ x: 0, y: 0, roll: 0 });
    let maxX = 0;
    let maxSmallX = 0;
    for (let t = 0; t < 20; t += 0.037) {
      const o = shakeOffset({ trauma: 1, floor: 0, floorT: 0 }, t, 1);
      expect(Math.abs(o.x)).toBeLessThanOrEqual(SHAKE.offsetX + 1e-9);
      expect(Math.abs(o.y)).toBeLessThanOrEqual(SHAKE.offsetY + 1e-9);
      expect(Math.abs(o.roll)).toBeLessThanOrEqual(SHAKE.maxRoll + 1e-9);
      maxX = Math.max(maxX, Math.abs(o.x));
      maxSmallX = Math.max(maxSmallX, Math.abs(shakeOffset({ trauma: 0.3, floor: 0, floorT: 0 }, t, 1).x));
    }
    expect(maxX).toBeGreaterThan(3);
    expect(maxSmallX).toBeLessThan(maxX * 0.2);
  });

  it('同じ時刻なら同じ値 (決定的)、scale 0.5 は半分', () => {
    const s: ShakeState = { trauma: 0.8, floor: 0, floorT: 0 };
    expect(shakeOffset(s, 4.2, 1)).toEqual(shakeOffset(s, 4.2, 1));
    const full = shakeOffset(s, 4.2, 1);
    const half = shakeOffset(s, 4.2, 0.5);
    expect(half.x).toBeCloseTo(full.x / 2, 9);
    expect(half.roll).toBeCloseTo(full.roll / 2, 9);
  });
});

describe('fov キック', () => {
  it('加算して上限 +4 度、保持のあと毎秒 10 度で戻る', () => {
    let k = kickFovState({ kick: 0, holdT: 0 }, 3, 1.2);
    k = kickFovState(k, 3, 0);
    expect(k.kick).toBe(4);
    k = stepFovKick(k, 1);
    expect(k.kick).toBe(4);
    expect(k.holdT).toBeCloseTo(0.2, 9);
    k = stepFovKick(k, 0.3);
    expect(k.holdT).toBe(0);
    k = stepFovKick(k, 0.2);
    expect(k.kick).toBeCloseTo(2, 9);
    expect(stepFovKick(k, 5).kick).toBe(0);
  });
});
