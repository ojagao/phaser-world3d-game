// 高さ・勾配・法線。Terrain3D.getHeightAt と同じ式 (G-3)。地形の位置は原点、y の下端は 0。
import { clamp } from '../shared/math';
import type { IslandData, Vec2, Vec3 } from './types';

/** 勾配の中心差分の刻み (u)。 */
const GRADIENT_STEP = 0.25;

/** ワールド y。地形の外は端の高さ。 */
export function heightAt(island: IslandData, x: number, z: number): number {
  const { cols, rows, size, heights } = island;
  const gridX = clamp((x / size + 0.5) * (cols - 1), 0, cols - 1);
  const gridZ = clamp((z / size + 0.5) * (rows - 1), 0, rows - 1);
  const cellX = Math.min(cols - 2, Math.floor(gridX));
  const cellZ = Math.min(rows - 2, Math.floor(gridZ));
  const fx = gridX - cellX;
  const fz = gridZ - cellZ;
  const at = (r: number, c: number): number => heights[r * cols + c] ?? 0;
  const h00 = at(cellZ, cellX);
  const h10 = at(cellZ, cellX + 1);
  const h01 = at(cellZ + 1, cellX);
  const h11 = at(cellZ + 1, cellX + 1);
  const h = fz >= fx
    ? h00 + (h01 - h00) * fz + (h11 - h01) * fx
    : h00 + (h10 - h00) * fx + (h11 - h10) * fz;
  return h * island.maxHeight;
}

/** (∂h/∂x, ∂h/∂z)。中心差分。 */
export function gradientAt(island: IslandData, x: number, z: number): Vec2 {
  const s = GRADIENT_STEP;
  return {
    x: (heightAt(island, x + s, z) - heightAt(island, x - s, z)) / (2 * s),
    z: (heightAt(island, x, z + s) - heightAt(island, x, z - s)) / (2 * s),
  };
}

/** 長さ1の法線。 */
export function normalAt(island: IslandData, x: number, z: number): Vec3 {
  const g = gradientAt(island, x, z);
  const len = Math.hypot(g.x, 1, g.z);
  return { x: -g.x / len, y: 1 / len, z: -g.z / len };
}

/** 水平面からの傾斜角 (ラジアン)。 */
export function slopeAngleAt(island: IslandData, x: number, z: number): number {
  const g = gradientAt(island, x, z);
  return Math.atan(Math.hypot(g.x, g.z));
}
