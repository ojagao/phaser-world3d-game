// 地面と水位に関する問い合わせ (sim-core の公開関数と内部の探索)。
import { ARENA_LIMIT, FLOAT_DEPTH, WATER_SINK } from '../../config/world';
import { heightAt } from '../heightfield';
import type { Circle, IslandData, Vec2 } from '../types';

/** 地面が水位より WATER_SINK 以上低いと水中。 */
export function isInWater(island: IslandData, x: number, z: number, waterY: number): boolean {
  return heightAt(island, x, z) < waterY - WATER_SINK;
}

/** 足場の高さ = max(地面, 水位 − FLOAT_DEPTH)。 */
export function footingY(island: IslandData, x: number, z: number, waterY: number): number {
  return Math.max(heightAt(island, x, z), waterY - FLOAT_DEPTH);
}

function vertexArea(island: IslandData): number {
  const cell = island.size / (island.cols - 1);
  return cell * cell;
}

/** level より高い格子点が代表する面積の合計 (u²)。outside を渡すとその円の内側を除く。 */
function landArea(island: IslandData, level: number, outside: Circle | null): number {
  const { cols, rows, size, heights, maxHeight } = island;
  let count = 0;
  for (let r = 0; r < rows; r++) {
    const z = (r / (rows - 1) - 0.5) * size;
    for (let c = 0; c < cols; c++) {
      if ((heights[r * cols + c] ?? 0) * maxHeight <= level) continue;
      if (outside !== null) {
        const x = (c / (cols - 1) - 0.5) * size;
        if (Math.hypot(x - outside.x, z - outside.z) < outside.r) continue;
      }
      count++;
    }
  }
  return count * vertexArea(island);
}

/** その高さより上の陸地の面積 u² (流星と bot が使う)。 */
export function landAreaAbove(island: IslandData, level: number): number {
  return landArea(island, level, null);
}

/** level より上の陸地のうち、円の外に残る面積 u²。 */
export function landAreaOutside(island: IslandData, level: number, circle: Circle): number {
  return landArea(island, level, circle);
}

const SHORE_DIRECTIONS = 32;
const SHORE_STEP = 0.5;

/** 最寄りの岸 (水中でない地点) への単位ベクトル。見つからなければ fallback。 */
export function nearestShoreDir(island: IslandData, x: number, z: number, waterY: number, fallback: Vec2): Vec2 {
  for (let d = SHORE_STEP; d <= ARENA_LIMIT; d += SHORE_STEP) {
    for (let i = 0; i < SHORE_DIRECTIONS; i++) {
      const a = (i / SHORE_DIRECTIONS) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      if (!isInWater(island, x + dx * d, z + dz * d, waterY)) return { x: dx, z: dz };
    }
  }
  return fallback;
}
