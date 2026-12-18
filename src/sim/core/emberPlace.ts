// 火種を置く場所の探索 (改訂9 1-3)。純粋関数。乱数は呼び出し側が持つ。
import { EMBER } from '../../config/tuning';
import { nextFloat } from '../../shared/rng';
import { heightAt } from '../heightfield';
import type { EmberState, EmberWarnState, IslandData, Vec2 } from '../types';

export interface Spot { readonly x: number; readonly z: number; readonly groundY: number }
export interface Found { readonly spot: Spot; readonly rng: number }

export interface PlaceRules {
  /** 地面の高さの下限 (ワールド y)。 */
  readonly minY: number;
  /** すでにある点との最小間隔。 */
  readonly gap: number;
  /** 遠ざける点 (開始位置)。 */
  readonly avoid: readonly Vec2[];
  readonly avoidDist: number;
}

function inRock(island: IslandData, x: number, z: number): boolean {
  return island.rocks.some((r) => Math.hypot(x - r.x, z - r.z) < r.r + EMBER.rockMargin);
}

function accepts(island: IslandData, others: readonly Vec2[], x: number, z: number, rules: PlaceRules): boolean {
  const groundY = heightAt(island, x, z);
  if (groundY < rules.minY || inRock(island, x, z)) return false;
  if (rules.avoid.some((a) => Math.hypot(x - a.x, z - a.z) < rules.avoidDist)) return false;
  return others.every((o) => Math.hypot(x - o.x, z - o.z) >= rules.gap);
}

/** 島の中心まわりの円の中の乱択点。見つからなければ null (乱数は進めて返す)。 */
export function findSpot(island: IslandData, others: readonly Vec2[], rules: PlaceRules, rng: number): { readonly spot: Spot | null; readonly rng: number } {
  let r = rng;
  for (let i = 0; i < EMBER.spawnTries; i++) {
    const [u, r1] = nextFloat(r);
    const [a, r2] = nextFloat(r1);
    r = r2;
    const rad = Math.sqrt(u) * EMBER.spawnRadius;
    const x = island.center.x + Math.cos(a * Math.PI * 2) * rad;
    const z = island.center.z + Math.sin(a * Math.PI * 2) * rad;
    if (accepts(island, others, x, z, rules)) return { spot: { x, z, groundY: heightAt(island, x, z) }, rng: r };
  }
  return { spot: null, rng: r };
}

/** 立てる場所 (岩の中を除く) で最も高い格子点。同じ高さなら先に見つけた方。 */
export function highestStandable(island: IslandData): Spot {
  const { cols, rows, size } = island;
  let best: Spot = { x: island.summit.x, z: island.summit.z, groundY: -Infinity };
  for (let r = 0; r < rows; r++) {
    const z = (r / (rows - 1) - 0.5) * size;
    for (let c = 0; c < cols; c++) {
      const x = (c / (cols - 1) - 0.5) * size;
      if (inRock(island, x, z)) continue;
      const groundY = heightAt(island, x, z);
      if (groundY > best.groundY + 1e-12) best = { x, z, groundY };
    }
  }
  return best;
}

/** 置く場所の候補と干渉する点: 火種と予告。 */
export function occupied(embers: readonly EmberState[], warns: readonly EmberWarnState[]): readonly Vec2[] {
  return [...embers, ...warns];
}
