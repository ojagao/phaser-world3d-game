import { describe, expect, it } from 'vitest';
import { tileableNoise2D } from './noise2d';
import { paintWater, paintWaterPreview, WATER_PREVIEW_SIZE, WATER_SIZE } from './water';

describe('paintWater', () => {
  const data = paintWater();
  it('長さ = size^2 x 4、alpha はすべて255、決定的', () => {
    expect(data.length).toBe(WATER_SIZE * WATER_SIZE * 4);
    for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255);
    expect(paintWater()).toEqual(data);
  });
  it('左右の端がつながる (折り返しの差が、隣り合う画素の差と同程度)', () => {
    const lum = (x: number, y: number): number => data[(y * WATER_SIZE + x) * 4] ?? 0;
    let wrap = 0;
    let neighbor = 0;
    for (let y = 0; y < WATER_SIZE; y++) {
      wrap += Math.abs(lum(0, y) - lum(WATER_SIZE - 1, y));
      neighbor += Math.abs(lum(100, y) - lum(101, y));
    }
    expect(wrap).toBeLessThan(neighbor * 1.5 + WATER_SIZE);
  });
  it('明るい (tint で色を決めるため)。かつ模様がある', () => {
    let min = 255;
    let max = 0;
    for (let i = 0; i < data.length; i += 4) { min = Math.min(min, data[i]!); max = Math.max(max, data[i]!); }
    expect(min).toBeGreaterThan(80);
    expect(max - min).toBeGreaterThan(40);
  });
});

/** 変更前の式 (軸に沿った ridge を 2 層)。格子感の比較の基準。size 256 固定。 */
function legacyLuminance(): Float64Array {
  const n = 256;
  const ridge = (v: number): number => 1 - Math.abs(2 * v - 1);
  const out = new Float64Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    out[y * n + x] = ridge(tileableNoise2D(11, x / 32, y / 32, 8, 8)) * 0.6 + ridge(tileableNoise2D(23, x / 16, y / 16, 16, 16)) * 0.4;
  }
  return out;
}

/** 行方向 (または列方向) に、一定の画素ずれだけ離した輝度の相関 (巡回)。縦横の筋が強いほど大きい。 */
function axisCorrelationPeak(lum: ArrayLike<number>, n: number, minLag: number): number {
  const mean = Array.from({ length: n * n }, (_, i) => lum[i] ?? 0).reduce((a, b) => a + b, 0) / (n * n);
  let variance = 0;
  for (let i = 0; i < n * n; i++) variance += ((lum[i] ?? 0) - mean) ** 2;
  let peak = 0;
  for (let lag = minLag; lag <= n / 2; lag += 2) {
    let row = 0;
    let col = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const c = (lum[y * n + x] ?? 0) - mean;
      row += c * ((lum[y * n + ((x + lag) % n)] ?? 0) - mean);
      col += c * ((lum[((y + lag) % n) * n + x] ?? 0) - mean);
    }
    peak = Math.max(peak, row / variance, col / variance);
  }
  return peak;
}

describe('水面の格子感', () => {
  it('行方向・列方向の自己相関のピークが、変更前より小さい', () => {
    const data = paintWater();
    const lum = Float64Array.from({ length: WATER_SIZE * WATER_SIZE }, (_, i) => ((data[i * 4] ?? 0) - 150) / 105);
    const after = axisCorrelationPeak(lum, WATER_SIZE, WATER_SIZE / 8);
    const before = axisCorrelationPeak(legacyLuminance(), 256, 256 / 8);
    expect(after).toBeLessThan(before);
  });
  it('上下の端もつながる', () => {
    const data = paintWater();
    const at = (x: number, y: number): number => data[(y * WATER_SIZE + x) * 4] ?? 0;
    let wrap = 0;
    let neighbor = 0;
    for (let x = 0; x < WATER_SIZE; x++) { wrap += Math.abs(at(x, 0) - at(x, WATER_SIZE - 1)); neighbor += Math.abs(at(x, 100) - at(x, 101)); }
    expect(wrap).toBeLessThan(neighbor * 1.5 + WATER_SIZE);
  });
});

describe('paintWaterPreview', () => {
  const data = paintWaterPreview();
  const S = WATER_PREVIEW_SIZE;
  const lum = (x: number, y: number): number => data[(y * S + x) * 4] ?? 0;
  it('四隅と四辺の中央は 0', () => {
    for (const [x, y] of [[0, 0], [S - 1, 0], [0, S - 1], [S - 1, S - 1], [S / 2, 0], [S / 2, S - 1], [0, S / 2], [S - 1, S / 2]] as const) expect(lum(x, y)).toBe(0);
  });
  it('辺上の画素はすべて 0', () => {
    for (let i = 0; i < S; i++) { expect(lum(i, 0)).toBe(0); expect(lum(i, S - 1)).toBe(0); expect(lum(0, i)).toBe(0); expect(lum(S - 1, i)).toBe(0); }
  });
  it('中心付近は 150 以上', () => {
    for (let y = S / 2 - 8; y < S / 2 + 8; y++) for (let x = S / 2 - 8; x < S / 2 + 8; x++) expect(lum(x, y)).toBeGreaterThanOrEqual(150);
  });
  it('決定的で alpha は 255', () => {
    expect(paintWaterPreview()).toEqual(data);
    expect(data[3]).toBe(255);
  });
});
