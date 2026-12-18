// 高さ配列 (Float64Array、一辺 GRID) の加工。どれも新しい配列を返し、入力は書き換えない。
import { GRID, ISLAND_SIZE } from '../../config/world';

/** 8近傍の半分 (走査の向きごと)。 */
const FORWARD: readonly (readonly [number, number])[] = [[-1, -1], [-1, 0], [-1, 1], [0, -1]];
const BACKWARD: readonly (readonly [number, number])[] = [[1, 1], [1, 0], [1, -1], [0, 1]];

/**
 * 隣 (dr, dc) から自分へ登れる高さ。+z へ登る (= −z へ下る、奥向きの) 斜面と、+z 寄りの斜めは backLimit。
 * 横と −z 寄りへ登る (正面の) 斜面は limit。
 */
function climbLimit(dr: number, dc: number, limit: number, backLimit: number): number {
  const rate = dr <= 0 ? limit : backLimit;
  return Math.hypot(dr, dc) * rate;
}

function sweep(h: Float64Array, order: readonly (readonly [number, number])[], rows: Iterable<number>, limit: number, backLimit: number): boolean {
  let changed = false;
  for (const r of rows) {
    for (let c = 0; c < GRID; c++) {
      const i = r * GRID + c;
      let v = h[i] ?? 0;
      for (const [dr, dc] of order) {
        const rr = r + dr; const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= GRID || cc >= GRID) continue;
        const cap = (h[rr * GRID + cc] ?? 0) + climbLimit(-dr, -dc, limit, backLimit);
        if (cap < v) v = cap;
      }
      if (v !== h[i]) { h[i] = v; changed = true; }
    }
  }
  return changed;
}

const range = (from: number, to: number): number[] =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, k) => (to >= from ? from + k : from - k));

/**
 * 傾斜の緩和。隣り合う格子の高さの差が上限を超えないように、高い側を下げる (登れる高さの上限を距離変換で配る)。
 * limit は隣接差の上限 (0〜1 の高さ)、backLimit は奥向き (−z へ下る) の斜面の上限。外周が 0 なので外周は 0 のまま。
 * 設計書は「最大8回の均し」だが、収束まで確実に届く2方向の走査 (最大 maxSweeps 周) に置き換えた。
 */
export function relaxSlopes(src: Float64Array, maxSweeps: number, limit: number, backLimit: number): Float64Array {
  const h = Float64Array.from(src);
  for (let k = 0; k < maxSweeps; k++) {
    const a = sweep(h, FORWARD, range(0, GRID - 1), limit, backLimit);
    const b = sweep(h, BACKWARD, range(GRID - 1, 0), limit, backLimit);
    if (!a && !b) break;
  }
  return h;
}

export interface LevelDisc { readonly x: number; readonly z: number; readonly r: number; readonly h: number }

export interface LevelOptions {
  readonly limit: number;
  readonly backLimit: number;
  readonly sweeps: number;
}

const CELL = ISLAND_SIZE / (GRID - 1);

function sweepRaise(
  f: Float64Array, order: readonly (readonly [number, number])[], rows: Iterable<number>, limit: number, backLimit: number,
): boolean {
  let changed = false;
  for (const r of rows) {
    for (let c = 0; c < GRID; c++) {
      const i = r * GRID + c;
      let v = f[i] ?? -Infinity;
      for (const [dr, dc] of order) {
        const rr = r + dr; const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= GRID || cc >= GRID) continue;
        // 自分から隣 (dr, dc) へ登れる高さを、隣の高さから引いた値が、自分の下限。
        const floor = (f[rr * GRID + cc] ?? -Infinity) - climbLimit(dr, dc, limit, backLimit);
        if (floor > v) v = floor;
      }
      if (v !== f[i]) { f[i] = v; changed = true; }
    }
  }
  return changed;
}

/**
 * 下限の面 (盛り土)。seeds の値を種に、向きごとの上限で登れる分だけ下がる面 (種の値 − 登りの上限) を配る。
 * relaxSlopes と同じ規則の裏返しなので、結果の面も向きごとの上限を守る。種のないセルは −Infinity。
 */
export function raiseSlopes(seeds: Float64Array, maxSweeps: number, limit: number, backLimit: number): Float64Array {
  const f = Float64Array.from(seeds);
  for (let k = 0; k < maxSweeps; k++) {
    const a = sweepRaise(f, [[1, 1], [1, 0], [1, -1], [0, 1]], range(GRID - 1, 0), limit, backLimit);
    const b = sweepRaise(f, [[-1, -1], [-1, 0], [-1, 1], [0, -1]], range(0, GRID - 1), limit, backLimit);
    if (!a && !b) break;
  }
  return f;
}

/**
 * 平らな円 (中心 x, z、半径 r、高さ h) を作る。
 * - 切り土: 円の内側を h 以下に削り (min)、削った分は傾斜の緩和で周りへ配る。
 * - 盛り土: 円の内側 h を種に、向きごとの上限で下がる面を下限にする (max)。周りの地形が下限より低い所だけ盛る。
 * どちらも向きごとの上限を守る面の min / max なので、結果も上限を守る。円の内側はちょうど h になる。
 * 円どうしが両立しないとき (高さの差が間隔に対して大きすぎるとき) は、円の内側が平らにならない (呼び出し側が検査する)。
 */
export function levelDiscs(src: Float64Array, discs: readonly LevelDisc[], opts: LevelOptions): Float64Array {
  const cap = Float64Array.from(src);
  const seeds = new Float64Array(src.length).fill(-Infinity);
  for (let i = 0; i < src.length; i++) {
    const x = ((i % GRID) - (GRID - 1) / 2) * CELL;
    const z = (Math.floor(i / GRID) - (GRID - 1) / 2) * CELL;
    for (const d of discs) {
      if (Math.hypot(x - d.x, z - d.z) > d.r) continue;
      cap[i] = Math.min(cap[i] ?? 0, d.h);
      seeds[i] = Math.max(seeds[i] ?? 0, d.h);
    }
  }
  const cut = relaxSlopes(cap, opts.sweeps, opts.limit, opts.backLimit);
  const fill = raiseSlopes(seeds, opts.sweeps, opts.limit, opts.backLimit);
  return cut.map((v, i) => Math.max(v, fill[i] ?? -Infinity));
}
