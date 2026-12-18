// 島の生成の手順 (F-3 の1〜8)。純粋で決定的。
// 形 → ノイズ → 傾斜の緩和 → 配置 → 平地 → 傾斜の緩和 (最後。この後に定数倍をしない)。
import { GRID, ISLAND_SIZE, TERRAIN_HEIGHT } from '../../config/world';
import { smoothstep } from '../../shared/math';
import { seedRng } from '../../shared/rng';
import type { IslandData, IslandKind, Vec2 } from '../types';
import { BACK_SLOPE_LIMIT, SLOPE_LIMIT } from './limits';
import { fbm } from './noise';
import {
  DISC_RADIUS, type Disc, cellPos, landCentroid, nearestCell, placeBonfires, placeSpawnsAndRocks, scatterInBand, spreadOnShore,
} from './placement';
import { levelDiscs, relaxSlopes } from './relax';
import { PLATEAU_RADIUS, buildBaseHeights, shapeParams, summitOfShape, summitsOfShape } from './shapes';

const RELAX_SWEEPS = 64;
const NOISE_AMPLITUDE = 0.02;
const NOISE_SPACING = 14;
const MAX_ATTEMPTS = 6;

/** 平地の高さが緩和の前後で変わってよい誤差。 */
const CENTER_TOLERANCE = 1e-6;
const FLAT_TOLERANCE = 0.012;

function withBorderZero(h: Float64Array): Float64Array {
  const out = Float64Array.from(h);
  for (let k = 0; k < GRID; k++) {
    out[k] = 0; out[(GRID - 1) * GRID + k] = 0; out[k * GRID] = 0; out[k * GRID + GRID - 1] = 0;
  }
  return out;
}

/** 手順2〜3: fbm ノイズ (高さを上げる向きだけ。下げる向きの凹みは、急な斜面で上の側を削り、山頂の平地まで崩すので)。山頂の平地とその縁にはノイズを足さない。 */
function roughened(base: Float64Array, seed: number, tops: readonly Vec2[]): Float64Array {
  const out = new Float64Array(base.length);
  for (let i = 0; i < base.length; i++) {
    const { x, z } = cellPos(i);
    const b = base[i] ?? 0;
    const near = Math.min(...tops.map((t) => Math.hypot(x - t.x, z - t.z)));
    const mask = smoothstep(PLATEAU_RADIUS + 0.3, PLATEAU_RADIUS + 3, near);
    const v = b + Math.max(0, fbm(seed, x, z, NOISE_SPACING, 3)) * NOISE_AMPLITUDE * mask;
    out[i] = Math.min(1, Math.max(0, v));
  }
  return out;
}

function decor(heights: Float32Array, rng: number): { reeds: Vec2[]; poles: Vec2[] } {
  const sample = (x: number, z: number): number => {
    const c = (x / ISLAND_SIZE + 0.5) * (GRID - 1);
    const r = (z / ISLAND_SIZE + 0.5) * (GRID - 1);
    return heights[Math.round(r) * GRID + Math.round(c)] ?? 0;
  };
  const [reeds, r1] = scatterInBand(sample, 0.17, 0.33, 90, rng);
  const shore: Vec2[] = [];
  for (let i = 0; i < heights.length; i++) {
    const v = heights[i] ?? 0;
    if (v >= 0.165 && v <= 0.195) shore.push(cellPos(i));
  }
  const [poles] = spreadOnShore(shore, 4, r1);
  return { reeds, poles };
}

/** 平地の高さの許容 (山頂の平地はちょうど 1.0、かがり火の平地は円どうしの両立の許容 DISC_SLACK 以内)。 */
const flatTolerance = (d: Disc): number => (d.h === 1 ? CENTER_TOLERANCE : FLAT_TOLERANCE);

/** 平地の中心の高さが、緩和の前後で変わっていないか (変わっていたらその試行は失格)。 */
function flatsHold(before: Float64Array, after: Float64Array, discs: readonly Disc[]): boolean {
  return discs.every((d) => {
    const i = nearestCell(d);
    return Math.abs((after[i] ?? 0) - (before[i] ?? 0)) <= CENTER_TOLERANCE && Math.abs((after[i] ?? 0) - d.h) <= flatTolerance(d);
  });
}

/** 平地の内側 (半径 d.r) の高さが、h から許容以内か。 */
function discsFlat(h: Float64Array, discs: readonly Disc[]): boolean {
  return discs.every((d) => {
    for (let i = 0; i < h.length; i++) {
      const p = cellPos(i);
      if (Math.hypot(p.x - d.x, p.z - d.z) <= d.r && Math.abs((h[i] ?? 0) - d.h) > flatTolerance(d)) return false;
    }
    return true;
  });
}

interface Attempt { readonly island: IslandData; readonly consistent: boolean }

interface Leveled {
  readonly placed: ReturnType<typeof placeBonfires>;
  readonly leveled: Float64Array;
  readonly final: Float64Array;
  readonly flats: readonly Disc[];
  readonly ok: boolean;
}

/** かがり火の置き直しの上限 (平地が崩れる置き方を避けるため、同じ地形に別の乱数で置き直す)。 */
const PLACE_TRIES = 6;

/** かがり火の平地を置いて均す。平地が崩れる (中心が動く、内側が平らでない) 置き方なら、乱数を変えて置き直す。 */
function placeAndLevel(relaxed: Float64Array, caps: readonly Disc[], seed: number): Leveled {
  const peak = caps.filter((c) => c.h === 1);
  let last: Leveled | null = null;
  for (let k = 0; k < PLACE_TRIES; k++) {
    const placed = placeBonfires(relaxed, TERRAIN_HEIGHT, seedRng((seed ^ 0x2545f491) + k * 7919), caps);
    const leveled = withBorderZero(levelDiscs(relaxed, placed.discs, {
      limit: SLOPE_LIMIT, backLimit: BACK_SLOPE_LIMIT, sweeps: RELAX_SWEEPS,
    }));
    const final = relaxSlopes(leveled, RELAX_SWEEPS, SLOPE_LIMIT, BACK_SLOPE_LIMIT);
    const flats = [...peak, ...placed.discs];
    const ok = placed.bonfires.length === 6 && flatsHold(leveled, final, flats) && discsFlat(final, flats);
    last = { placed, leveled, final, flats, ok };
    if (ok || placed.bonfires.length < 6) break;   // 6つ置けない地形は、乱数を変えても置けない (探索を尽くした後)
  }
  return last as Leveled;
}

/** 1回の生成。 */
export function build(kind: IslandKind, seed: number): Attempt {
  const shape = shapeParams(kind, seed);
  const summit = summitOfShape(shape);
  const caps: Disc[] = summitsOfShape(shape).map((s) => ({ x: s.x, z: s.z, r: DISC_RADIUS.summit, h: s.h }));
  const relaxed = relaxSlopes(withBorderZero(roughened(buildBaseHeights(shape), seed, caps)), RELAX_SWEEPS, SLOPE_LIMIT, BACK_SLOPE_LIMIT);
  const { placed, final, flats, ok } = placeAndLevel(relaxed, caps, seed);
  const heights = Float32Array.from(final);
  const rest = placeSpawnsAndRocks(heights, TERRAIN_HEIGHT, placed.rng, [...caps, ...placed.discs]);
  const { reeds, poles } = decor(heights, rest.rng);
  const consistent = ok && rest.spawns.length === 4 && Math.abs(Math.max(...final) - 1) < 1e-9 && flats.length > 0;
  const island: IslandData = {
    kind, seed, size: ISLAND_SIZE, maxHeight: TERRAIN_HEIGHT, cols: GRID, rows: GRID, heights,
    center: landCentroid(heights, 0.44), summit,
    spawns: rest.spawns, bonfires: placed.bonfires, rocks: rest.rocks, reeds, poles,
  };
  return { island, consistent };
}

/** 失格の試行に足す減点 (検証の失敗の数より大きく)。 */
const INCONSISTENT_PENALTY = 100;

/** 種 + 1 でやり直し (最大6回。最初に通った島をすぐ返す)。score は検証の失敗の数 (小さいほど良い)。 */
export function generate(kind: IslandKind, seed: number, score: (island: IslandData) => number): IslandData {
  let best: IslandData | null = null;
  let bestScore = Infinity;
  for (let a = 0; a < MAX_ATTEMPTS; a++) {
    const { island, consistent } = build(kind, seed + a);
    const s = score(island) + (consistent ? 0 : INCONSISTENT_PENALTY);
    if (s === 0) return island;
    if (s < bestScore) { best = island; bestScore = s; }
  }
  return best as IslandData;
}
