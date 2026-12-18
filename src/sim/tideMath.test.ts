import { describe, expect, it } from 'vitest';
import { TERRAIN_HEIGHT } from '../config/world';
import { TIDE } from '../config/tuning';
import { dawnWaterLevel, nextTideLevel, tideLevelAt } from './tideMath';
import { makeTestRound } from './testing';
import type { TideState } from './types';

const ratios = [0.16, 0.30, 0.44, 0.58, 0.72, 0.84];

describe('tideLevelAt', () => {
  it('各段の水位は B-4 の割合 × 9', () => {
    ratios.forEach((r, stage) => {
      expect(tideLevelAt(stage)).toBeCloseTo(r * TERRAIN_HEIGHT, 10);
    });
    expect(TIDE.levels).toEqual(ratios);
  });

  it('範囲外の段は端の値に収まる', () => {
    expect(tideLevelAt(-1)).toBeCloseTo(0.16 * 9, 10);
    expect(tideLevelAt(9)).toBeCloseTo(0.84 * 9, 10);
  });
});

describe('nextTideLevel', () => {
  const base = makeTestRound().tide;
  const at = (stage: number, suddenDeath = false): TideState => ({ ...base, stage, suddenDeath });

  it('段 0〜4 では次の段の水位', () => {
    for (let s = 0; s <= 4; s++) expect(nextTideLevel(at(s))).toBeCloseTo(tideLevelAt(s + 1), 10);
  });

  it('段 5 では null', () => {
    expect(nextTideLevel(at(5))).toBeNull();
  });

  it('サドンデス中は null', () => {
    expect(nextTideLevel(at(2, true))).toBeNull();
    expect(nextTideLevel(at(5, true))).toBeNull();
  });
});

describe('dawnWaterLevel', () => {
  const high = tideLevelAt(5);
  it('dawn 0 は水位そのまま、1 は最低潮位', () => {
    expect(dawnWaterLevel(high, 0)).toBe(high);
    expect(dawnWaterLevel(high, 1)).toBeCloseTo(tideLevelAt(0), 10);
  });
  it('途中は単調に下がる', () => {
    expect(dawnWaterLevel(high, 0.5)).toBeLessThan(high);
    expect(dawnWaterLevel(high, 0.5)).toBeGreaterThan(tideLevelAt(0));
  });
  it('最低潮位以下の水位は変えない', () => {
    expect(dawnWaterLevel(0.5, 1)).toBe(0.5);
    expect(dawnWaterLevel(tideLevelAt(0), 0.7)).toBeCloseTo(tideLevelAt(0), 10);
  });
  it('範囲外の dawn は端に収める', () => {
    expect(dawnWaterLevel(high, 5)).toBeCloseTo(tideLevelAt(0), 10);
    expect(dawnWaterLevel(high, -1)).toBe(high);
  });
});
