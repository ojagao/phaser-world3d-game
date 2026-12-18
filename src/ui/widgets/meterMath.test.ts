import { describe, expect, it } from 'vitest';
import { chargeBarModel, chargeLevelOf, flameBarModel, sliderRatio, sliderValue } from './meterMath';

describe('chargeLevelOf', () => {
  it('REV9 の境界 (33/34、66/67、99/100)', () => {
    expect([0, 33, 33.9].map(chargeLevelOf)).toEqual([0, 0, 0]);
    expect([34, 66].map(chargeLevelOf)).toEqual([1, 1]);
    expect([67, 99].map(chargeLevelOf)).toEqual([2, 2]);
    expect(chargeLevelOf(100)).toBe(3);
  });
});

describe('chargeBarModel', () => {
  it('0 は空、100 は 3 つとも満ちて奥義', () => {
    expect(chargeBarModel(0)).toMatchObject({ fills: [0, 0, 0], level: 0, lit: [false, false, false], full: false });
    expect(chargeBarModel(100)).toMatchObject({ fills: [1, 1, 1], level: 3, lit: [true, true, true], full: true });
  });
  it('途中は左の区切りから順に満ちる', () => {
    const m = chargeBarModel(50);
    expect(m.fills[0]).toBe(1);
    expect(m.fills[1]).toBeCloseTo(0.5, 5);
    expect(m.fills[2]).toBe(0);
    expect(m.lit).toEqual([true, false, false]);
  });
  it('範囲外は丸める', () => {
    expect(chargeBarModel(-5).fills).toEqual([0, 0, 0]);
    expect(chargeBarModel(250).level).toBe(3);
  });
});

describe('flameBarModel', () => {
  it('25 未満で low', () => {
    expect(flameBarModel(24.9).low).toBe(true);
    expect(flameBarModel(25).low).toBe(false);
    expect(flameBarModel(0)).toEqual({ ratio: 0, low: true });
    expect(flameBarModel(100).ratio).toBe(1);
  });
});

describe('slider', () => {
  it('値と位置が往復し、step に丸まる', () => {
    expect(sliderRatio(5, 0, 10)).toBe(0.5);
    expect(sliderRatio(20, 0, 10)).toBe(1);
    expect(sliderRatio(1, 1, 1)).toBe(0);
    expect(sliderValue(0.5, 0, 10, 1)).toBe(5);
    expect(sliderValue(0.46, 0, 10, 1)).toBe(5);
    expect(sliderValue(0.33, 0, 1, 0.1)).toBeCloseTo(0.3, 9);
    expect(sliderValue(2, 0, 10)).toBe(10);
  });
});
