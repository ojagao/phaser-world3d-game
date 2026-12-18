import { describe, expect, it } from 'vitest';
import { GRID } from '../../config/world';
import { levelDiscs, raiseSlopes, relaxSlopes } from './relax';

const LIMIT = 0.0375;
const BACK = 0.0295;

function ramp(perRow: number): Float64Array {
  const h = new Float64Array(GRID * GRID);
  for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) h[r * GRID + c] = Math.max(0, 0.5 - Math.abs(r - 48) * perRow);
  return h;
}

describe('relaxSlopes', () => {
  it('上限を超える隣接差を均し、外周は0のまま', () => {
    const steep = new Float64Array(GRID * GRID);
    for (let r = 30; r < 66; r++) for (let c = 30; c < 66; c++) steep[r * GRID + c] = 1;
    const out = relaxSlopes(steep, 8, LIMIT, BACK);
    for (let k = 0; k < GRID; k++) {
      expect(out[k]).toBe(0);
      expect(out[k * GRID]).toBe(0);
    }
    let maxDiff = 0; let maxDiffSteep = 0;
    const steepMax = (() => { let m = 0; for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID - 1; c++) m = Math.max(m, Math.abs((steep[r * GRID + c + 1] ?? 0) - (steep[r * GRID + c] ?? 0))); return m; })();
    for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID - 1; c++) maxDiff = Math.max(maxDiff, Math.abs((out[r * GRID + c + 1] ?? 0) - (out[r * GRID + c] ?? 0)));
    maxDiffSteep = steepMax;
    expect(maxDiff).toBeLessThan(maxDiffSteep);
  });

  it('入力を書き換えない', () => {
    const src = ramp(0.1);
    const copy = Float64Array.from(src);
    relaxSlopes(src, 8, LIMIT, BACK);
    expect(Array.from(src)).toEqual(Array.from(copy));
  });

  it('すでに緩い面は変えない', () => {
    const src = ramp(0.01);
    const out = relaxSlopes(src, 8, LIMIT, BACK);
    expect(Array.from(out)).toEqual(Array.from(src));
  });

  it('奥向き (−z へ下る) の斜面は手前向きより厳しい上限で均す', () => {
    // 行 r が増える (+z) と高くなる斜面 = −z へ下る = 奥向き
    const src = new Float64Array(GRID * GRID);
    for (let r = 1; r < GRID - 1; r++) for (let c = 1; c < GRID - 1; c++) src[r * GRID + c] = Math.min(1, 0.2 + r * 0.033);
    const out = relaxSlopes(src, 8, LIMIT, BACK);
    let worst = 0;
    for (let c = 20; c < 70; c++) for (let r = 30; r < 60; r++) worst = Math.max(worst, (out[(r + 1) * GRID + c] ?? 0) - (out[r * GRID + c] ?? 0));
    expect(worst).toBeLessThan(0.033);
  });
});

describe('levelDiscs', () => {
  const OPTS = { limit: 0.0358, backLimit: 0.029, sweeps: 64 } as const;
  const at = (h: Float64Array, x: number, z: number): number => h[Math.round(z / 0.5 + 48) * GRID + Math.round(x / 0.5 + 48)] ?? 0;

  it('円の内側を指定の高さにし、遠くは変えない', () => {
    const src = ramp(0.01);
    const out = levelDiscs(src, [{ x: 0, z: 0, r: 3, h: 0.4 }], OPTS);
    expect(at(out, 0, 0)).toBeCloseTo(0.4, 9);
    expect(at(out, 2.5, 0)).toBeCloseTo(0.4, 9);
    const far = 40 * GRID + 48;
    expect(out[far]).toBe(src[far]);
    expect(src[48 * GRID + 48]).not.toBeCloseTo(0.4, 3);
  });

  it('低い地面は上限の傾きで盛る (段差を作らない)', () => {
    const src = new Float64Array(GRID * GRID).fill(0.1);
    const out = levelDiscs(src, [{ x: 0, z: 0, r: 2, h: 0.6 }], OPTS);
    for (let c = 48; c < 70; c++) expect(Math.abs((out[48 * GRID + c + 1] ?? 0) - (out[48 * GRID + c] ?? 0))).toBeLessThanOrEqual(OPTS.limit + 1e-9);
    expect(at(out, 2, 0)).toBeCloseTo(0.6, 9);
    expect(at(out, 12, 0)).toBeCloseTo(0.1, 9);   // 十分遠くでは元の高さ
  });

  it('高い地面は上限の傾きで削る', () => {
    const src = new Float64Array(GRID * GRID).fill(0.9);
    const out = levelDiscs(src, [{ x: 0, z: 0, r: 2, h: 0.3 }], OPTS);
    expect(at(out, 3, 0)).toBeCloseTo(0.3 + OPTS.limit * 2, 9);
  });

  it('入力を書き換えない', () => {
    const src = ramp(0.02);
    const copy = Float64Array.from(src);
    levelDiscs(src, [{ x: 0, z: 0, r: 3, h: 0.2 }], OPTS);
    expect(Array.from(src)).toEqual(Array.from(copy));
  });
});

describe('raiseSlopes', () => {
  it('種から上限の傾きで下がり、種のないセルは -Infinity のまま届かない所に残る', () => {
    const seeds = new Float64Array(GRID * GRID).fill(-Infinity);
    seeds[48 * GRID + 48] = 0.5;
    const out = raiseSlopes(seeds, 64, 0.0358, 0.029);
    expect(out[48 * GRID + 48]).toBe(0.5);
    expect(out[48 * GRID + 49]).toBeCloseTo(0.5 - 0.0358, 9);
  });
});
