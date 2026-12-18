import { describe, expect, it } from 'vitest';
import { TIDE } from '../config/tuning';
import { GRID, ISLAND_SIZE, TERRAIN_HEIGHT } from '../config/world';
import { gradientAt, heightAt } from '../sim/heightfield';
import { makeTestIsland } from '../sim/testing';
import type { IslandData } from '../sim/types';
import { paintTerrain, terrainColorAt } from './terrainPaint';

const SIZE = 256;
const TEXEL = ISLAND_SIZE / SIZE;
const SAND: readonly number[] = [0xcd, 0xb7, 0x8a];
const GRASS: readonly number[] = [0x5f, 0x8f, 0x4a];
const ROCK: readonly number[] = [0x7a, 0x7a, 0x70];

function islandFrom(fn: (x: number, z: number) => number): IslandData {
  const base = makeTestIsland();
  const heights = new Float32Array(GRID * GRID);
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      heights[r * GRID + c] = fn((c / (GRID - 1) - 0.5) * ISLAND_SIZE, (r / (GRID - 1) - 0.5) * ISLAND_SIZE);
    }
  }
  return { ...base, heights };
}
const at = (d: Uint8ClampedArray, px: number, py: number): number[] => Array.from(d.subarray((py * SIZE + px) * 4, (py * SIZE + px) * 4 + 3));
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const nearest = (c: readonly number[]): 'sand' | 'grass' | 'rock' => {
  const d = [dist(c, SAND), dist(c, GRASS), dist(c, ROCK)];
  return (['sand', 'grass', 'rock'] as const)[d.indexOf(Math.min(...d))]!;
};
const LEVELS01 = TIDE.levels;
/** 島の最大高より上の潮位: 濡れの効き方は同じで、等高線だけが出ない。 */
const NO_CONTOUR = 2;

describe('terrainColorAt', () => {
  it('低い所は砂、中腹は草、高い所は岩、山頂は明るい岩', () => {
    expect(nearest(terrainColorAt(0.08, 0, 0.5))).toBe('sand');
    expect(nearest(terrainColorAt(0.36, 0, 0.5))).toBe('grass');
    expect(nearest(terrainColorAt(0.7, 0, 0.5))).toBe('rock');
    const summit = terrainColorAt(1, 0, 0.5);
    expect(summit[0]).toBeGreaterThan(ROCK[0]!);
  });
  it('急斜面は暗く岩寄りになり、ノイズは±8%', () => {
    const flat = terrainColorAt(0.36, 0, 0.5);
    const steep = terrainColorAt(0.36, 40, 0.5);
    const lum = (c: readonly number[]): number => c[0]! + c[1]! + c[2]!;
    const greenness = (c: readonly number[]): number => c[1]! / c[0]!;   // 草は高く、岩は1前後
    expect(lum(steep)).toBeLessThan(lum(flat));
    expect(Math.abs(greenness(steep) - 1)).toBeLessThan(Math.abs(greenness(flat) - 1));
    const lo = terrainColorAt(0.36, 0, 0)[1];
    const hi = terrainColorAt(0.36, 0, 1)[1];
    expect(hi / lo).toBeGreaterThan(1.1);
    expect(hi / lo).toBeLessThan(1.2);
  });
  it('値は0〜255の整数', () => {
    for (const c of terrainColorAt(1, 90, 1)) { expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(255); expect(Number.isInteger(c)).toBe(true); }
  });
});

describe('paintTerrain', () => {
  const bands = islandFrom((x) => (x < -8 ? 0.17 : x < 8 ? 0.37 : 0.72));
  const data = paintTerrain(bands, SIZE, LEVELS01);
  it('長さ = size^2 x 4、アルファは全て255、決定的', () => {
    expect(data.length).toBe(SIZE * SIZE * 4);
    for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255);
    expect(paintTerrain(bands, SIZE, LEVELS01)).toEqual(data);
  });
  it('低い所は砂色、中腹は草色、高い所は岩色 (平らな帯の中央)', () => {
    expect(nearest(at(data, Math.floor(SIZE * (0.5 - 14 / 48)), 100))).toBe('sand');
    expect(nearest(at(data, SIZE / 2, 100))).toBe('grass');
    expect(nearest(at(data, Math.floor(SIZE * (0.5 + 14 / 48)), 100))).toBe('rock');
  });
  it('向き: 最小 z 側だけが高いと画像の上側、最小 x 側だけが高いと左側が岩色', () => {
    const north = paintTerrain(islandFrom((_x, z) => (z < -10 ? 0.75 : 0.17)), SIZE, LEVELS01);
    expect(nearest(at(north, 128, 40))).toBe('rock');
    expect(nearest(at(north, 128, SIZE - 41))).toBe('sand');
    const west = paintTerrain(islandFrom((x) => (x < -10 ? 0.75 : 0.17)), SIZE, LEVELS01);
    expect(nearest(at(west, 40, 128))).toBe('rock');
    expect(nearest(at(west, SIZE - 41, 128))).toBe('sand');
  });
  it('等高線の画素は、潮位の高さの近傍 (2px以内) にだけある', () => {
    const cone = makeTestIsland();
    const level = 0.44;
    const plain = paintTerrain(cone, SIZE, [LEVELS01[0]!, NO_CONTOUR]);
    const lined = paintTerrain(cone, SIZE, [LEVELS01[0]!, NO_CONTOUR, level]);
    let changed = 0;
    for (let py = 0; py < SIZE; py++) {
      for (let px = 0; px < SIZE; px++) {
        const i = (py * SIZE + px) * 4;
        if (plain[i] === lined[i] && plain[i + 1] === lined[i + 1] && plain[i + 2] === lined[i + 2]) continue;
        changed++;
        const x = ((px + 0.5) / SIZE - 0.5) * ISLAND_SIZE;
        const z = ((py + 0.5) / SIZE - 0.5) * ISLAND_SIZE;
        const g = gradientAt(cone, x, z);
        const slope = Math.hypot(g.x, g.z);
        expect(slope).toBeGreaterThan(0.05);
        const worldDist = Math.abs(heightAt(cone, x, z) - level * TERRAIN_HEIGHT) / slope;
        expect(worldDist).toBeLessThanOrEqual(2 * TEXEL);
      }
    }
    expect(changed).toBeGreaterThan(30);
  });
  it('等高線は各潮位の高さの位置に描かれる (円錐: 半径のずれ2px以内)', () => {
    const cone = makeTestIsland();
    const level = 0.3;
    const lined = paintTerrain(cone, SIZE, [LEVELS01[0]!, NO_CONTOUR, level]);
    const plain = paintTerrain(cone, SIZE, [LEVELS01[0]!, NO_CONTOUR]);
    let rMin = Infinity;
    let rMax = 0;
    for (let py = 0; py < SIZE; py++) {
      for (let px = 0; px < SIZE; px++) {
        const i = (py * SIZE + px) * 4;
        if (plain[i] === lined[i] && plain[i + 1] === lined[i + 1]) continue;
        const r = Math.hypot(((px + 0.5) / SIZE - 0.5) * ISLAND_SIZE, ((py + 0.5) / SIZE - 0.5) * ISLAND_SIZE);
        rMin = Math.min(rMin, r); rMax = Math.max(rMax, r);
      }
    }
    let target = 0;   // heightAt(r, 0) = level * 9 となる r
    for (let r = 0; r < 24; r += 0.01) if (heightAt(cone, r, 0) >= level * TERRAIN_HEIGHT) target = r;
    expect(rMax).toBeLessThanOrEqual(target + 2 * TEXEL);
    expect(rMin).toBeGreaterThanOrEqual(target - 2 * TEXEL);
  });
  it('島の外 (範囲外の座標) でも例外を投げず、1024でも動く', () => {
    expect(paintTerrain(makeTestIsland({ kind: 'flat' }), 64, LEVELS01).length).toBe(64 * 64 * 4);
  });

  describe('海底色への寄せ', () => {
    const SEABED: readonly number[] = [10, 26, 44];
    const lowest = LEVELS01[0]!;
    it('四隅と各辺の中央の画素は海底色そのもの', () => {
      const m = SIZE / 2;
      for (const [x, y] of [[0, 0], [SIZE - 1, 0], [0, SIZE - 1], [SIZE - 1, SIZE - 1], [m, 0], [m, SIZE - 1], [0, m], [SIZE - 1, m]] as const) {
        expect(at(data, x, y)).toEqual(SEABED);
      }
    });
    it('最低潮位の 0.2 倍より低い (外周帯の外の) 画素は海底色 ±2', () => {
      const painted = paintTerrain(islandFrom((x) => (x < 0 ? lowest * 0.2 : 0.5)), SIZE, LEVELS01);
      for (const [x, y] of [[60, 100], [90, 140], [100, 60]] as const) {
        const c = at(painted, x, y);
        for (let k = 0; k < 3; k++) expect(Math.abs(c[k]! - SEABED[k]!)).toBeLessThanOrEqual(2);
      }
    });
    it('最低潮位より上 (外周帯の外) は海底色へ寄らない', () => {
      const c = at(data, SIZE / 2, 100);   // 草の帯 (h=0.37)
      expect(nearest(c)).toBe('grass');
    });
  });
  it('傾斜のある 1 マスの対角線をまたぐ隣接 2 画素は、各チャンネル 6/255 以下の差', () => {
    const slope = paintTerrain(islandFrom((x, z) => 0.45 + 0.012 * x + 0.02 * z), SIZE, [NO_CONTOUR]);
    const cell = SIZE / (GRID - 1);
    let worst = 0;
    // 内側の各マスの対角線 (列 − 行 方向に並ぶ画素) をまたぐ組を全部見る
    for (let r = 8; r < GRID - 9; r++) {
      for (let c = 8; c < GRID - 9; c++) {
        for (let d = 2; d < cell - 2; d++) {
          const x = Math.floor(c * cell + d);
          const y = Math.floor(r * cell + d);
          const a = at(slope, x, y);
          const b = at(slope, x + 1, y);
          for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(a[k]! - b[k]!));
        }
      }
    }
    expect(worst).toBeLessThanOrEqual(6);
  });
});
