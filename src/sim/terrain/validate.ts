// 島の検証 (手順9)。IslandData だけから、F-3 の受け入れ条件を数える。
import { TIDE } from '../../config/tuning';
import { GRID } from '../../config/world';
import { gradientAt, heightAt, slopeAngleAt } from '../heightfield';
import type { IslandData, Vec2 } from '../types';
import type { IslandReport } from './index';
import { cellPos, dist2, nearestCell } from './placement';
import { shapeParams } from './shapes';

const DEG = 180 / Math.PI;
const CELL_AREA = 0.25;   // セル 0.5u の面積 (u²)
const SHORE = 0.16;
const WALK_SLOPE_DEG = 35;
/** 陸地が収まる原点からの距離 (u)。 */
const LAND_LIMIT = 25;
/** 潮位ごとの、緩い場所 (傾斜20°未満) の割合の下限。 */
const GENTLE_MIN = [0.15, 0.15, 0.15, 0.15, 0.15, 0.15] as const;
/** 環礁の礁湖 (原点から LAGOON_RADIUS 以内の、高さ0.30未満のセル) の最小個数。 */
export const LAGOON_MIN_CELLS = 4;
const LAGOON_RADIUS = 9;

const h01 = (isl: IslandData, p: Vec2): number => heightAt(isl, p.x, p.z) / isl.maxHeight;

interface Grid { readonly slopeDeg: Float64Array; readonly backFacing: Uint8Array }

function slopeCells(isl: IslandData): Grid {
  const slopeDeg = new Float64Array(GRID * GRID);
  const backFacing = new Uint8Array(GRID * GRID);
  for (let i = 0; i < slopeDeg.length; i++) {
    const { x, z } = cellPos(i);
    slopeDeg[i] = slopeAngleAt(isl, x, z) * DEG;
    const g = gradientAt(isl, x, z);
    backFacing[i] = g.z > 0 && g.z >= Math.abs(g.x) ? 1 : 0;   // 下り方向が −z から45°以内
  }
  return { slopeDeg, backFacing };
}

/** 水位 level (0〜1) より上の面積 u² と、そのうち傾斜 20° 未満の割合。 */
function tideStats(isl: IslandData, grid: Grid): { area: number[]; gentle: number[] } {
  const area: number[] = [];
  const gentle: number[] = [];
  for (const level of TIDE.levels) {
    let n = 0; let ok = 0;
    for (let i = 0; i < isl.heights.length; i++) {
      if ((isl.heights[i] ?? 0) <= level) continue;
      n++;
      if ((grid.slopeDeg[i] ?? 90) < 20) ok++;
    }
    area.push(n * CELL_AREA);
    gentle.push(n === 0 ? 0 : ok / n);
  }
  return { area, gentle };
}

function borderAndPeak(isl: IslandData): string[] {
  const out: string[] = [];
  for (let k = 0; k < GRID; k++) {
    const edges = [k, (GRID - 1) * GRID + k, k * GRID, k * GRID + GRID - 1];
    if (edges.some((e) => (isl.heights[e] ?? 0) !== 0)) { out.push('外周の高さが0でない'); break; }
  }
  let max = 0;
  for (const v of isl.heights) max = Math.max(max, v);
  if (Math.abs(max - 1) > 1e-6) out.push(`最大値が1.0でない (${max})`);
  return out;
}

function areaReasons(isl: IslandData, area: readonly number[]): string[] {
  const out: string[] = [];
  const a = (i: number): number => area[i] ?? 0;
  if (a(0) < 600 || a(0) > 1300) out.push(`潮位0.16より上の面積が範囲外 (${a(0)})`);
  if (a(5) < 12 || a(5) > 80) out.push(`潮位0.84より上の面積が範囲外 (${a(5)})`);
  if (a(4) < 40) out.push(`潮位0.72より上の面積が不足 (${a(4)})`);
  for (let i = 0; i < isl.heights.length; i++) {
    if ((isl.heights[i] ?? 0) > SHORE && Math.hypot(cellPos(i).x, cellPos(i).z) > LAND_LIMIT) { out.push(`陸地が原点から${LAND_LIMIT}uを超える`); break; }
  }
  return out;
}

function slopeReasons(isl: IslandData, grid: Grid, gentle: readonly number[]): { reasons: string[]; maxDeg: number } {
  let land = 0; let ok35 = 0; let back = 0; let ok30 = 0; let maxDeg = 0;
  for (let i = 0; i < isl.heights.length; i++) {
    if ((isl.heights[i] ?? 0) <= SHORE) continue;
    const s = grid.slopeDeg[i] ?? 0;
    land++; maxDeg = Math.max(maxDeg, s);
    if (s <= 35) ok35++;
    if (grid.backFacing[i]) { back++; if (s <= 30) ok30++; }
  }
  const reasons: string[] = [];
  if (land > 0 && ok35 / land < 0.95) reasons.push(`傾斜35°以下のセルが95%未満 (${(ok35 / land).toFixed(3)})`);
  if (back > 0 && ok30 / back < 0.95) reasons.push(`奥向きの傾斜30°以下のセルが95%未満 (${(ok30 / back).toFixed(3)})`);
  gentle.forEach((g, stage) => {
    const min = GENTLE_MIN[stage] ?? 0.15;
    if (g < min) reasons.push(`潮位${stage}の緩い場所が${Math.round(min * 100)}%未満 (${g.toFixed(3)})`);
  });
  return { reasons, maxDeg };
}

/** 傾斜35°以下の陸 (0.16 より上) を4近傍でたどって、from から山頂へ着けるか。 */
function canWalkToSummit(isl: IslandData, grid: Grid, from: Vec2): boolean {
  const idx = (p: Vec2): number => {
    const c = Math.round((p.x / isl.size + 0.5) * (GRID - 1));
    const r = Math.round((p.z / isl.size + 0.5) * (GRID - 1));
    return r * GRID + c;
  };
  const open = (i: number): boolean => (isl.heights[i] ?? 0) > SHORE && (grid.slopeDeg[i] ?? 90) <= WALK_SLOPE_DEG;
  const start = idx(from);
  const seen = new Set<number>([start]);
  const queue = [start];
  while (queue.length > 0) {
    const cur = queue.pop() as number;
    if (dist2(cellPos(cur), isl.summit) < 1.2) return true;
    const c = cur % GRID;
    for (const n of [c > 0 ? cur - 1 : -1, c < GRID - 1 ? cur + 1 : -1, cur - GRID, cur + GRID]) {
      if (n < 0 || n >= GRID * GRID || seen.has(n) || !open(n)) continue;
      seen.add(n); queue.push(n);
    }
  }
  return false;
}

function minPairDistance(pts: readonly Vec2[]): number {
  let m = Infinity;
  pts.forEach((p, i) => pts.slice(i + 1).forEach((q) => { m = Math.min(m, dist2(p, q)); }));
  return m;
}

function spawnReasons(isl: IslandData, grid: Grid): string[] {
  const out: string[] = [];
  if (isl.spawns.length !== 4) return ['開始位置が4つない'];
  if (minPairDistance(isl.spawns) < 6) out.push('開始位置が互いに6u未満');
  if (isl.spawns.some((p) => h01(isl, p) < 0.34)) out.push('開始位置が高さ0.34未満');
  if (isl.spawns.some((p) => dist2(p, isl.center) > 12)) out.push('開始位置が中心から12uより遠い');
  if (isl.spawns.some((p) => !canWalkToSummit(isl, grid, p))) out.push('開始位置から山頂へ歩けない');
  return out;
}

function flatnessRange(isl: IslandData, b: Vec2): number {
  let lo = Infinity; let hi = -Infinity;
  for (let k = 0; k < 24; k++) {
    for (const rad of [0, 1.25, 2.5]) {
      const y = heightAt(isl, b.x + Math.cos(k) * rad, b.z + Math.sin(k) * rad);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
  }
  return hi - lo;
}

function propReasons(isl: IslandData): string[] {
  const out: string[] = [];
  if (isl.bonfires.length !== 6) return ['かがり火が6つない'];
  if (minPairDistance(isl.bonfires) < 7) out.push('かがり火が互いに7u未満');
  if (isl.bonfires.some((b) => isl.spawns.some((s) => dist2(b, s) < 3))) out.push('かがり火が開始位置に3u未満');
  if (isl.bonfires.some((b) => flatnessRange(isl, b) > 0.3)) out.push('かがり火の足元が平らでない');
  const fixed = [...isl.spawns, ...isl.bonfires];
  if (isl.rocks.some((r) => fixed.some((p) => dist2(r, p) < 2.5))) out.push('岩が開始位置かかがり火に2.5u未満');
  return out;
}

/** 形ごとの特徴。形の媒介変数は (kind, seed) から再計算する。 */
function shapeReasons(isl: IslandData): string[] {
  const shape = shapeParams(isl.kind, isl.seed);
  const out: string[] = [];
  if (shape.kind === 'twin') {
    const twin = twinPeaks(isl);
    if (twin.second < 0.8) out.push(`ふたご山の第二の頂上が低い (${twin.second.toFixed(2)})`);
    else if (twin.saddle > twin.second - 0.08) out.push(`ふたご山の頂上の間に鞍部がない (${twin.saddle.toFixed(2)})`);
  } else if (shape.kind === 'crescent') {
    const bay = shape.p.center;
    const lowAlongFront = [4, 6, 8, 10].every((d) => h01(isl, { x: bay.x, z: bay.z + d }) < 0.3);
    if (h01(isl, bay) >= 0.3 || !lowAlongFront) out.push('みかづきの湾が手前に開いていない');
    if (h01(isl, { x: bay.x, z: bay.z - shape.p.radius }) < 0.45) out.push('みかづきの尾根が奥にない');
  } else {
    const lagoon = lagoonCells(isl);
    if (lagoon < LAGOON_MIN_CELLS) out.push(`環礁の礁湖が小さい (原点から9u以内で高さ0.30未満のセルが${lagoon}個)`);
    if (!peakOnSide(isl)) out.push('環礁の峰が原点から6〜8u、x軸から±50°以内にない');
    if (!ringClosed(isl)) out.push('環礁の輪が閉じていない');
  }
  return out;
}

/** 礁湖: 原点から 9u 以内で、高さ 0.30 未満のセルの数。 */
function lagoonCells(isl: IslandData): number {
  let n = 0;
  for (let i = 0; i < isl.heights.length; i++) {
    const p = cellPos(i);
    if (Math.hypot(p.x, p.z) <= LAGOON_RADIUS && (isl.heights[i] ?? 1) < 0.3) n++;
  }
  return n;
}

/** 峰 (最高点) は原点から 6〜8u、x 軸から ±50° 以内 (左右どちらか)。 */
function peakOnSide(isl: IslandData): boolean {
  const { x, z } = isl.summit;
  const r = Math.hypot(x, z);
  const fromAxis = (Math.atan2(Math.abs(z), Math.abs(x)) * 180) / Math.PI;
  return r >= 6 - 0.05 && r <= 8 + 0.05 && fromAxis <= 50 + 0.05;
}

function ringClosed(isl: IslandData): boolean {
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    let peak = 0;
    for (let r = 6; r <= 15; r += 0.25) peak = Math.max(peak, h01(isl, { x: Math.cos(a) * r, z: Math.sin(a) * r }));
    if (peak < 0.3) return false;
  }
  return true;
}

/** 高さ threshold 以上のセル (8近傍) で、a から b へたどれるか。 */
function connectedAbove(isl: IslandData, a: number, b: number, threshold: number): boolean {
  const seen = new Uint8Array(GRID * GRID);
  const stack = [a];
  seen[a] = 1;
  while (stack.length > 0) {
    const cur = stack.pop() as number;
    if (cur === b) return true;
    const r = Math.floor(cur / GRID); const c = cur % GRID;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr; const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= GRID || cc >= GRID) continue;
        const n = rr * GRID + cc;
        if (!seen[n] && (isl.heights[n] ?? 0) >= threshold) { seen[n] = 1; stack.push(n); }
      }
    }
  }
  return false;
}

/** ふたご山: 最高の頂上 (summit) と、そこから 7u 以上離れた最も高い点 (第二の頂上) と、その間の鞍部の高さ。 */
function twinPeaks(isl: IslandData): { second: number; saddle: number } {
  const top = nearestCell(isl.summit);
  let other = -1;
  for (let i = 0; i < isl.heights.length; i++) {
    if (dist2(cellPos(i), isl.summit) < 7) continue;
    if (other < 0 || (isl.heights[i] ?? 0) > (isl.heights[other] ?? 0)) other = i;
  }
  if (other < 0) return { second: 0, saddle: 1 };
  const second = isl.heights[other] ?? 0;
  let lo = 0; let hi = second;
  for (let k = 0; k < 14; k++) {
    const mid = (lo + hi) / 2;
    if (connectedAbove(isl, top, other, mid)) lo = mid; else hi = mid;
  }
  return { second, saddle: lo };
}

export function inspect(isl: IslandData): IslandReport {
  const grid = slopeCells(isl);
  const { area, gentle } = tideStats(isl, grid);
  const slope = slopeReasons(isl, grid, gentle);
  const reasons = [
    ...borderAndPeak(isl), ...areaReasons(isl, area), ...slope.reasons,
    ...spawnReasons(isl, grid), ...propReasons(isl), ...shapeReasons(isl),
  ];
  return {
    landArea: area, gentleShare: gentle, maxSlopeDeg: slope.maxDeg, summitArea: area[5] ?? 0,
    ok: reasons.length === 0, reasons,
  };
}
