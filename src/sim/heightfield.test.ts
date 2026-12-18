import { describe, expect, it } from 'vitest';
import { hash2 } from '../shared/rng';
import { GRID, ISLAND_SIZE, TERRAIN_HEIGHT } from '../config/world';
import { gradientAt, heightAt, normalAt, slopeAngleAt } from './heightfield';
import { makeTestIsland } from './testing';
import type { IslandData } from './types';

function randomIsland(): IslandData {
  const base = makeTestIsland({ kind: 'flat' });
  const heights = new Float32Array(GRID * GRID);
  for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) heights[r * GRID + c] = hash2(5, c, r);
  return { ...base, heights };
}

const island = randomIsland();
const cell = ISLAND_SIZE / (GRID - 1);
const H = (r: number, c: number): number => island.heights[r * GRID + c]! * TERRAIN_HEIGHT;
const worldX = (c: number): number => (c / (GRID - 1) - 0.5) * ISLAND_SIZE;

describe('heightAt', () => {
  it('格子点で配列の値と一致する (row 0 = 最小 z、col 0 = 最小 x)', () => {
    for (const [r, c] of [[0, 0], [0, 96], [96, 0], [96, 96], [10, 20], [50, 50], [77, 3]] as const) {
      expect(heightAt(island, worldX(c), worldX(r))).toBeCloseTo(H(r, c), 4);
    }
  });

  it('セル内の2つの三角形: fz ≥ fx と fz < fx', () => {
    const r = 30;
    const c = 40;
    const h00 = H(r, c);
    const h10 = H(r, c + 1);
    const h01 = H(r + 1, c);
    const h11 = H(r + 1, c + 1);
    // fz ≥ fx (fx = 0.2, fz = 0.7)
    let fx = 0.2;
    let fz = 0.7;
    let x = worldX(c) + fx * cell;
    let z = worldX(r) + fz * cell;
    expect(heightAt(island, x, z)).toBeCloseTo(h00 + (h01 - h00) * fz + (h11 - h01) * fx, 4);
    // fz < fx (fx = 0.8, fz = 0.3)
    fx = 0.8;
    fz = 0.3;
    x = worldX(c) + fx * cell;
    z = worldX(r) + fz * cell;
    expect(heightAt(island, x, z)).toBeCloseTo(h00 + (h10 - h00) * fx + (h11 - h10) * fz, 4);
  });

  it('地形の外は端の高さ', () => {
    expect(heightAt(island, -100, -100)).toBeCloseTo(H(0, 0), 4);
    expect(heightAt(island, 100, 100)).toBeCloseTo(H(96, 96), 4);
    expect(heightAt(island, 100, worldX(20))).toBeCloseTo(H(20, 96), 4);
    expect(heightAt(island, worldX(33), -99)).toBeCloseTo(H(0, 33), 4);
  });

  it('最後のセルの境界 (x = +24) は最後の格子点の値', () => {
    expect(heightAt(island, 24, 24)).toBeCloseTo(H(96, 96), 4);
  });
});

describe('normalAt / gradientAt / slopeAngleAt', () => {
  it('平地では法線 (0,1,0)、勾配 0、傾斜 0', () => {
    const flat = makeTestIsland({ kind: 'flat', peak01: 0.4 });
    const n = normalAt(flat, 3, -2);
    expect(n.x).toBeCloseTo(0, 10);
    expect(n.y).toBeCloseTo(1, 10);
    expect(n.z).toBeCloseTo(0, 10);
    const g = gradientAt(flat, 3, -2);
    expect(g.x).toBeCloseTo(0, 10);
    expect(g.z).toBeCloseTo(0, 10);
    expect(slopeAngleAt(flat, 3, -2)).toBeCloseTo(0, 10);
  });

  it('斜面では傾き、長さ1、傾斜角は設定に近い', () => {
    const ramp = makeTestIsland({ kind: 'ramp', slopeDeg: 20 });
    const n = normalAt(ramp, 0, 0);
    expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 10);
    expect(n.x).toBeLessThan(-0.1); // +x へ上る斜面の法線は −x 側へ傾く
    expect(n.y).toBeLessThan(1);
    expect(n.z).toBeCloseTo(0, 6);
    expect(slopeAngleAt(ramp, 0, 0)).toBeCloseTo((20 * Math.PI) / 180, 2);
    expect(gradientAt(ramp, 0, 0).x).toBeGreaterThan(0.3);
  });
});
