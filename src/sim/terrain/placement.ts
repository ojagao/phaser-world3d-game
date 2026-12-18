// 配置 (手順7)。かがり火、開始位置、岩を高さ配列から選び、葦と潮位杭は仕上がった島から選ぶ。
import { GRID, ISLAND_SIZE } from '../../config/world';
import { nextFloat, nextRange } from '../../shared/rng';
import { BACK_SLOPE_LIMIT, SLOPE_LIMIT } from './limits';
import type { Circle, Vec2 } from '../types';

const CELL = ISLAND_SIZE / (GRID - 1);
const BONFIRE_HEIGHTS = [0.22, 0.28, 0.36, 0.46, 0.56, 0.68] as const;
const DEG = 180 / Math.PI;
/** かがり火の段の高さ。最も置ける場所が少ない山頂近く (高い段) を先に置き、岸に近い段 (低い段) を次に置く。 */
const STAGES = [0.68, 0.56, 0.46, 0.36, 0.28, 0.22] as const;
/**
 * かがり火の中心の、原点からの距離の上限: 平地の縁から岸まで下りる分 (高さ ÷ 傾斜の上限) を足しても、
 * 陸地が 22u に収まる距離。高い段ほど内側にしか置けない。
 */
const LAND_REACH = 25;
/** 傾斜の上限で岸 (高さ 0.16) まで下りるのに要る、1u あたりの高さ (緩和の上限より少し小さい見積り)。 */
const DESCENT_PER_UNIT = 0.07;
const SHORE_HEIGHT = 0.16;
const RESTARTS = 2;
/** 平らに均す円。h は 0〜1 の高さ。 */
export interface Disc {
  readonly x: number; readonly z: number; readonly r: number; readonly h: number;
}

/** 盛り土の斜面の見積り用の傾き (1u あたりの高さ。向きごとの上限のうち厳しい方 0.0285 × 2 = 0.057 より少し小さい)。 */
const FILL_RATE = 0.057;
/** 切り土の斜面の1歩あたりの上限 (傾斜の緩和と同じ値)。 */
const CUT_STEP_FRONT = SLOPE_LIMIT;
const CUT_STEP_BACK = BACK_SLOPE_LIMIT;
const CUT_RATE_FRONT = CUT_STEP_FRONT / CELL;
export const DISC_RADIUS = { summit: 2.2, spawn: 2.5, bonfire: 3.0 } as const;
/** 平らな円の外 (縁から 1u) の間隔。 */
const DISC_GAP = 0.4;
/** 円の縁が格子に丸められる分 (両側で最大 1セル) だけ、2つの円の間を登れる距離を短く見積もる。 */
const GRID_ERROR = 0.25;
/** 円どうしの高さの差の許容 (この分だけ平地が傾いてよい。足元の平らさの基準 0.3u = 0.033 より十分小さい)。 */
const DISC_SLACK = 0.01;
/** 山頂を削らないために、円の高さを中心の高さより上げてよい幅 (これを超える候補は捨てる)。 */
const RAISE_MAX = 0.14;
/** 開始位置の選び方。傾斜の上限 (度) を順に広げる。設計書は 18° 未満。 */
const SPAWN_SLOPES = [14, 18, 24, 30] as const;
const SPAWN_REACH = 11.3;
const SPAWN_MIN_GAP = 6.1;
/** 開始位置と、かがり火・山頂の平地の縁との最小の間隔。 */
const SPAWN_CLEAR = 1.5;
/** 盛り土で海 (高さ 0.14 未満) が陸 (0.17 以上) になるセル数の許容。それを超える候補は捨てる (島を広げない)。 */
const SEA_FILL_MAX = 400;

export interface Placed {
  readonly bonfires: readonly Vec2[];
  /** 平らに均す円 (かがり火)。 */
  readonly discs: readonly Disc[]; readonly rng: number;
}

export const cellX = (c: number): number => (c - (GRID - 1) / 2) * CELL;
export const cellPos = (i: number): Vec2 => ({ x: cellX(i % GRID), z: cellX(Math.floor(i / GRID)) });
export const dist2 = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

export function nearestCell(p: Vec2): number {
  const c = Math.round((p.x / ISLAND_SIZE + 0.5) * (GRID - 1));
  const r = Math.round((p.z / ISLAND_SIZE + 0.5) * (GRID - 1));
  return Math.max(0, Math.min(GRID - 1, r)) * GRID + Math.max(0, Math.min(GRID - 1, c));
}

/**
 * 円 d の縁から山頂などの平地 (summit) の縁まで、傾斜の緩和の上限で登ったときの高さの増え。
 * 経路は緩和と同じ規則: 奥向き (+z へ登る) の1歩は 0.0285、それ以外は 0.0355 (1歩 0.5u、斜めは √2 倍)。
 */
function climbRise(dx: number, dz: number): number {
  const cx = Math.abs(dx) / CELL; const cz = Math.abs(dz) / CELL;
  const diag = Math.SQRT2;
  const [front, back] = [CUT_STEP_FRONT, CUT_STEP_BACK];
  if (dz <= 0) return (Math.min(cx, cz) * diag + Math.abs(cx - cz)) * front;
  return cx >= cz ? cz * diag * back + (cx - cz) * front : cx * diag * back + (cz - cx) * back;
}

/** a の縁から b の縁へ登る高さの増え。 */
function riseBetween(a: Disc, b: Disc): number {
  const dx = b.x - a.x; const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  const k = Math.max(0, dist - a.r - b.r - GRID_ERROR) / (dist || 1);
  return climbRise(dx * k, dz * k);
}

/**
 * 2つの円が重ならず、片方の平地 (の盛り土・切り土の面) がもう片方の平地を崩さない間隔か。
 * b の高さは「a の高さ + a から b へ登れる分」以下、a の高さは「b の高さ + b から a へ登れる分」以下。
 */
export function compatible(a: Disc, b: Disc): boolean {
  const gap = Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r;
  return gap >= DISC_GAP && b.h <= a.h + riseBetween(a, b) + DISC_SLACK && a.h <= b.h + riseBetween(b, a) + DISC_SLACK;
}

/** 円 d の平地が山頂などの平地 (summit) を削らない間隔か (summit を持ち上げる面はないので片側だけ)。 */
export function clearsSummit(d: Disc, summit: Disc): boolean {
  const gap = Math.hypot(d.x - summit.x, d.z - summit.z) - d.r - summit.r;
  return gap >= DISC_GAP && summit.h <= d.h + riseBetween(d, summit);
}

const okWith = (d: Disc, others: readonly Disc[]): boolean => others.every((o) => compatible(d, o));
const farFrom = (p: Vec2, others: readonly Vec2[], min: number): boolean => others.every((o) => dist2(p, o) >= min);

/** 格子の中心差分による傾斜 (度)。外周は 90 (置かない)。 */
export function slopeGrid(h: ArrayLike<number>, maxHeight: number): Float64Array {
  const out = new Float64Array(GRID * GRID).fill(90);
  for (let r = 1; r < GRID - 1; r++) {
    for (let c = 1; c < GRID - 1; c++) {
      const i = r * GRID + c;
      const gx = (((h[i + 1] ?? 0) - (h[i - 1] ?? 0)) * maxHeight) / (2 * CELL);
      const gz = (((h[i + GRID] ?? 0) - (h[i - GRID] ?? 0)) * maxHeight) / (2 * CELL);
      out[i] = Math.atan(Math.hypot(gx, gz)) * DEG;
    }
  }
  return out;
}

/** 高さ level 以上の陸地の重心 (なければ原点)。 */
export function landCentroid(h: ArrayLike<number>, level: number): Vec2 {
  let sx = 0; let sz = 0; let n = 0;
  for (let i = 0; i < h.length; i++) {
    if ((h[i] ?? 0) < level) continue;
    const p = cellPos(i);
    sx += p.x; sz += p.z; n++;
  }
  return n === 0 ? { x: 0, z: 0 } : { x: sx / n, z: sz / n };
}

/** 最高点の周りで、最高に近い (0.005 以内の) セルの重心。 */
export function summitOf(h: ArrayLike<number>): Vec2 {
  let best = 0;
  for (let i = 0; i < h.length; i++) if ((h[i] ?? 0) > (h[best] ?? 0)) best = i;
  const top = cellPos(best);
  const max = h[best] ?? 0;
  let sx = 0; let sz = 0; let n = 0;
  for (let i = 0; i < h.length; i++) {
    if ((h[i] ?? 0) < max - 0.005) continue;
    const p = cellPos(i);
    if (dist2(p, top) > 3) continue;
    sx += p.x; sz += p.z; n++;
  }
  return { x: sx / n, z: sz / n };
}

interface Ctx {
  readonly h: ArrayLike<number>; readonly slope: Float64Array; readonly center: Vec2; readonly caps: readonly Disc[];
  /** 原点の近く (LOW_RADIUS 以内) の低いセル (高さ 0.30 未満)。環礁の礁湖。かがり火の平地で埋めきらない。 */
  readonly low: readonly Vec2[];
}

/** 低いセルの範囲 (検証の礁湖の定義 validate.ts と同じ)、その高さ、かがり火の平地 (高さ 0.30 以上) で埋めずに残す最小のセル数。 */
const LOW_RADIUS = 9;
const LOW_HEIGHT = 0.3;
const LOW_KEEP = 16;
/** 平地の縁の外で、斜面が 0.30 を超えて立ち上がる幅 (u)。 */
const LOW_MARGIN = 1.5;

function lowCells(h: ArrayLike<number>): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < h.length; i++) {
    const p = cellPos(i);
    if ((h[i] ?? 1) < LOW_HEIGHT && Math.hypot(p.x, p.z) <= LOW_RADIUS) out.push(p);
  }
  return out;
}

/** 平地 discs (高さ 0.30 以上のもの) に覆われずに残る低いセルの数。 */
function lowLeft(low: readonly Vec2[], discs: readonly Disc[]): number {
  const raised = discs.filter((d) => d.h >= LOW_HEIGHT);
  return low.filter((p) => raised.every((d) => Math.hypot(p.x - d.x, p.z - d.z) > d.r + LOW_MARGIN)).length;
}

/** 円の内側の最大の高さ (セルの走査)。 */
function maxInside(h: ArrayLike<number>, p: Vec2, r: number): number {
  const c0 = Math.round((p.x / ISLAND_SIZE + 0.5) * (GRID - 1));
  const r0 = Math.round((p.z / ISLAND_SIZE + 0.5) * (GRID - 1));
  const span = Math.ceil(r / CELL);
  let m = 0;
  for (let rr = Math.max(0, r0 - span); rr <= Math.min(GRID - 1, r0 + span); rr++) {
    for (let cc = Math.max(0, c0 - span); cc <= Math.min(GRID - 1, c0 + span); cc++) {
      if (Math.hypot(cellX(cc) - p.x, cellX(rr) - p.z) <= r) m = Math.max(m, h[rr * GRID + cc] ?? 0);
    }
  }
  return m;
}

/**
 * 円 d を平らにしたときに、高さが 0.004 以上変わるセルの数 (周り 8u まで)。小さいほど地形を壊さない。
 */
export function levelingCost(h: ArrayLike<number>, d: Disc): number {
  const reach = d.r + 8;
  const lo = (v: number): number => Math.max(1, Math.floor((v - reach) / CELL + (GRID - 1) / 2));
  const hi = (v: number): number => Math.min(GRID - 2, Math.ceil((v + reach) / CELL + (GRID - 1) / 2));
  let n = 0;
  let sea = 0;
  for (let r = lo(d.z); r <= hi(d.z); r++) {
    for (let c = lo(d.x); c <= hi(d.x); c++) {
      const edge = Math.max(0, Math.hypot(cellX(c) - d.x, cellX(r) - d.z) - d.r);
      const v = h[r * GRID + c] ?? 0;
      const floor = d.h - FILL_RATE * edge;
      const f = Math.min(Math.max(v, floor), d.h + CUT_RATE_FRONT * edge);
      if (Math.abs(f - v) > 0.004) n++;
      if (v < 0.14 && f > 0.17) sea++;
    }
  }
  return sea > SEA_FILL_MAX ? Infinity : n;
}

/** 次の段へ進む枝の最大数 (バックトラックで試す候補の数)。 */
const BRANCH = 6;
/** 枝どうしが離れているべき距離 (u)。似た場所ばかり試さない。 */
const BRANCH_SPREAD = 1.5;
/** 1回の探索で降りる節の数の上限。 */
const NODE_BUDGET = 300;
const SAMPLE_LIMIT = 40;

/**
 * 候補を (最大 limit 個に間引いて) 評価し、均したときの変化が小さい順に、互いに BRANCH_SPREAD 以上離れた枝を、試す順に返す。
 * 先頭は上位3つから乱数 v で選ぶ (種ごとに島が変わるように)。
 */
function branches(h: ArrayLike<number>, cands: readonly Disc[], v: number): Disc[] {
  const stride = Math.max(1, Math.floor(cands.length / SAMPLE_LIMIT));
  const offset = Math.floor(v * stride);
  const scored: { d: Disc; cost: number }[] = [];
  for (let i = offset; i < cands.length; i += stride) {
    const d = cands[i] as Disc;
    scored.push({ d, cost: levelingCost(h, d) });   // 海を陸にしてしまう候補 (Infinity) は最後。ほかが行き止まりのときだけ試す
  }
  scored.sort((a, b) => (a.cost < b.cost ? -1 : a.cost > b.cost ? 1 : 0));
  const top = Math.min(3, scored.length);
  const first = Math.floor(((v * 7919) % 1) * top);
  const order = scored.length === 0 ? [] : [scored[first] as { d: Disc }, ...scored.filter((_, i) => i !== first)];
  const out: Disc[] = [];
  for (const { d } of order) {
    if (out.every((o) => Math.hypot(o.x - d.x, o.z - d.z) >= BRANCH_SPREAD)) out.push(d);
  }
  return out;
}

/**
 * 外周 (高さ 0) へ傾斜の上限で下りきれる余裕があるか。足りないと、平地の盛り土が外周に届いて、外周を 0 に戻す緩和が平地を削る。
 * 向きごとの上限が違う: 奥の外周 (−z) から登る斜面は BACK_SLOPE_LIMIT、ほかの3辺は SLOPE_LIMIT。円の縁が格子に丸められる分 (GRID_ERROR) は引く。
 */
function hasBorderRoom(p: Vec2, height: number): boolean {
  const half = ISLAND_SIZE / 2;
  const room = (dist: number, step: number): number => Math.max(0, dist - DISC_RADIUS.bonfire - GRID_ERROR) * (step / CELL);
  return Math.min(
    room(half - p.x, SLOPE_LIMIT), room(half + p.x, SLOPE_LIMIT), room(half - p.z, SLOPE_LIMIT), room(half + p.z, BACK_SLOPE_LIMIT),
  ) >= height;
}

function bonfireReach(height: number): number {
  return LAND_REACH - DISC_RADIUS.bonfire - Math.max(0, height + 0.04 - SHORE_HEIGHT) / DESCENT_PER_UNIT;
}

/**
 * 段 target の平らな円の候補 (他のかがり火との両立は含まない。それは探索の中で調べる)。
 * 中心の高さの円 (山頂の平地を削らないもの) と、円の内側の最大の高さの円 (盛り土だけ。山頂を削るときの代わり) の両方を入れる。
 */
function staticCandidates(ctx: Ctx, target: number, maxSlope: number, tolerance: number): Disc[] {
  const out: Disc[] = [];
  for (let i = 0; i < ctx.h.length; i++) {
    const hc = ctx.h[i] ?? 0;
    if (hc > target + tolerance || hc < target - 0.2 || (ctx.slope[i] ?? 90) >= maxSlope) continue;
    const p = cellPos(i);
    if (Math.hypot(p.x, p.z) >= bonfireReach(target)) continue;
    const center: Disc = { x: p.x, z: p.z, r: DISC_RADIUS.bonfire, h: hc };
    if (Math.abs(hc - target) <= tolerance && ctx.caps.every((c) => clearsSummit(center, c))) {
      if (hasBorderRoom(p, hc)) out.push(center);
      continue;
    }
    const raised: Disc = { ...center, h: maxInside(ctx.h, p, DISC_RADIUS.bonfire) };
    if (raised.h - hc <= RAISE_MAX && Math.abs(raised.h - target) <= tolerance && hasBorderRoom(p, raised.h)) out.push(raised);
  }
  return out;
}

/**
 * かがり火を、段ごとの平らな円 (staticCandidates) から深さ優先で探して置く。
 * 互いに 7u 以上離れ、平らな円どうしが両立するものだけを選ぶ。次に置く段は「置ける候補が最も少ない段」(行き止まりを早く見つける) で、
 * 残りの段それぞれに置ける候補が残る枝だけ進む (先読み)。行き止まりなら戻って別の候補を試す (節の数に上限)。
 * 戻りは置いた円 (stages の順。置けなければ null) と、進めた乱数。
 */
function placeStages(
  ctx: Ctx, stages: readonly number[], maxSlope: number, tolerance: number, rng: number,
): readonly [Disc[] | null, number] {
  let s = rng;
  let nodes = 0;
  const lists = stages.map((t) => staticCandidates(ctx, t, maxSlope, tolerance));
  const usable = (d: Disc, placed: readonly Disc[]): boolean => farFrom(d, placed, 7.2) && okWith(d, placed);
  /** 残りの段のそれぞれに置ける候補があり、どの2段の組にも、互いに両立する候補の組がある (先読み)。 */
  const feasible = (rest: readonly number[], placed: readonly Disc[]): boolean => {
    const avail = rest.map((k) => (lists[k] as Disc[]).filter((d) => usable(d, placed)));
    if (avail.some((l) => l.length === 0)) return false;
    return avail.every((l, i) => avail.slice(i + 1).every((m) => l.some((a) => m.some((b) => usable(b, [a])))));
  };
  const search = (rest: readonly number[], placed: readonly (readonly [number, Disc])[]): readonly (readonly [number, Disc])[] | null => {
    if (rest.length === 0) return placed;
    if (nodes++ >= NODE_BUDGET) return null;
    const discs = placed.map(([, d]) => d);
    const counts = rest.map((k) => (lists[k] as Disc[]).filter((d) => usable(d, discs)).length);
    if (counts.includes(0)) return null;
    const k = rest[counts.indexOf(Math.min(...counts))] as number;
    const others = rest.filter((q) => q !== k);
    const [v, next] = nextFloat(s);
    s = next;
    const open = (lists[k] as Disc[]).filter((c) => usable(c, discs) && lowLeft(ctx.low, [...discs, c]) >= Math.min(LOW_KEEP, ctx.low.length));
    let tried = 0;
    for (const d of branches(ctx.h, open, v)) {
      if (tried >= BRANCH) break;
      if (!feasible(others, [...discs, d])) continue;
      tried++;
      const found = search(others, [...placed, [k, d]]);
      if (found !== null) return found;
    }
    return null;
  };
  const found = search(stages.map((_, i) => i), []);
  return [found === null ? null : [...found].sort((a, b) => a[0] - b[0]).map(([, d]) => d), s];
}

function minPair(pts: readonly Vec2[]): number {
  let m = Infinity;
  pts.forEach((p, i) => pts.slice(i + 1).forEach((q) => { m = Math.min(m, dist2(p, q)); }));
  return m;
}

/** 開始位置の候補から、互いに SPAWN_MIN_GAP 以上離れ、最小距離 (上限10) が最大の4点を貪欲に選ぶ。 */
function pickSpawns(cands: readonly Vec2[]): Vec2[] {
  let best: Vec2[] = [];
  let bestScore = -1;
  for (let start = 0; start < cands.length; start += 3) {
    const picked = [cands[start] as Vec2];
    while (picked.length < 4) {
      let far: Vec2 | null = null;
      let farD = -1;
      for (const c of cands) {
        const d = Math.min(...picked.map((p) => dist2(p, c)));
        if (d >= SPAWN_MIN_GAP && d > farD) { farD = d; far = c; }
      }
      if (!far) break;
      picked.push(far);
    }
    if (picked.length < 4) continue;
    const score = Math.min(minPair(picked), 10);
    if (score > bestScore) { bestScore = score; best = picked; }
  }
  const ref = best[0];
  if (!ref) return [];
  const angle = (p: Vec2): number => Math.atan2(p.z - ref.z, p.x - ref.x);
  return [...best].sort((a, b) => angle(a) - angle(b));
}

/**
 * 開始位置 (手順5)。仕上がった地形から、傾斜が緩く (SPAWN_SLOPES の順に広げる)、高さ 0.38〜0.75、center から 11.3u 以内で、
 * かがり火と山頂の平地から離れた場所の4点を選ぶ。
 */
function pickSpawnSet(h: ArrayLike<number>, maxHeight: number, avoid: readonly Disc[]): Vec2[] {
  const slope = slopeGrid(h, maxHeight);
  const center = landCentroid(h, 0.44);
  for (const maxSlope of SPAWN_SLOPES) {
    const cands: Vec2[] = [];
    for (let r = 1; r < GRID - 1; r++) {
      for (let c = 1; c < GRID - 1; c++) {
        const i = r * GRID + c;
        const v = h[i] ?? 0;
        if (v < 0.38 || v > 0.75 || (slope[i] ?? 90) >= maxSlope) continue;
        const p = cellPos(i);
        if (dist2(p, center) > SPAWN_REACH || avoid.some((d) => dist2(p, d) < d.r + SPAWN_CLEAR)) continue;
        cands.push(p);
      }
    }
    if (cands.length >= 4) {
      const set = pickSpawns(cands);
      if (set.length === 4) return set;
    }
  }
  return [];
}

function pickRocks(h: ArrayLike<number>, avoid: readonly Disc[], rng: number): readonly [Circle[], number] {
  let s = rng;
  const cands: Vec2[] = [];
  for (let i = 0; i < h.length; i++) {
    const v = h[i] ?? 0;
    if (v < 0.32 || v > 0.78) continue;
    const p = cellPos(i);
    if (avoid.every((d) => dist2(p, d) >= d.r + 1.6)) cands.push(p);
  }
  const rocks: Circle[] = [];
  for (let tries = 0; tries < 400 && rocks.length < 6 && cands.length > 0; tries++) {
    const [v, n1] = nextFloat(s);
    const [rad, n2] = nextRange(n1, 0.8, 1.4);
    s = n2;
    const p = cands[Math.floor(v * cands.length)] as Vec2;
    if (farFrom(p, rocks, 3.2)) rocks.push({ ...p, r: rad });
  }
  return [rocks, s];
}

/** 探索の設定: 傾斜の上限 (度) と高さの許容 (設計書 F-3 手順5: 置けなければ ±0.07 まで広げてよい)。 */
const PLACE_CONFIGS: readonly (readonly [number, number])[] = [[30, 0.06], [40, 0.06], [50, 0.06], [50, 0.07]];

/** かがり火6基の平地 (discs)。置けなければ空を返す (呼び出し側が試行をやり直す)。 */
function placeFlats(ctx: Ctx, rng: number): { readonly bonfires: Disc[]; readonly rng: number } {
  let s = rng;
  for (const [maxSlope, tolerance] of PLACE_CONFIGS) {
    for (let k = 0; k < RESTARTS; k++) {
      const [bonfires, next] = placeStages(ctx, STAGES, maxSlope, tolerance, s);
      s = next;
      if (bonfires !== null) return { bonfires, rng: s };
    }
  }
  return { bonfires: [], rng: s };
}

/** かがり火 (手順5)。caps は山頂の平地 (削らない円)。 */
export function placeBonfires(h: ArrayLike<number>, maxHeight: number, rng: number, caps: readonly Disc[]): Placed {
  const ctx: Ctx = { h, slope: slopeGrid(h, maxHeight), center: landCentroid(h, 0.44), caps, low: lowCells(h) };
  const { bonfires, rng: next } = placeFlats(ctx, rng);
  return { bonfires: bonfires.map(({ x, z }) => ({ x, z })), discs: bonfires, rng: next };
}

/** 開始位置と岩 (手順5)。仕上がった地形から選ぶ。avoid はかがり火と山頂の平地。 */
export function placeSpawnsAndRocks(
  h: ArrayLike<number>, maxHeight: number, rng: number, avoid: readonly Disc[],
): { readonly spawns: readonly Vec2[]; readonly rocks: readonly Circle[]; readonly rng: number } {
  const spawns = pickSpawnSet(h, maxHeight, avoid);
  const [rocks, next] = pickRocks(h, [...avoid, ...spawns.map((p) => ({ ...p, r: DISC_RADIUS.spawn, h: 0 }))], rng);
  return { spawns, rocks, rng: next };
}

/** 帯の中にある点を、(x, z) を連続値で n 個。heightOf は 0〜1 の高さ。 */
export function scatterInBand(
  heightOf: (x: number, z: number) => number, lo: number, hi: number, n: number, rng: number,
): readonly [Vec2[], number] {
  let s = rng;
  const out: Vec2[] = [];
  for (let tries = 0; tries < 40000 && out.length < n; tries++) {
    const [x, n1] = nextRange(s, -21, 21);
    const [z, n2] = nextRange(n1, -21, 21);
    s = n2;
    const v = heightOf(x, z);
    if (v >= lo && v <= hi) out.push({ x, z });
  }
  return [out, s];
}

/** 岸 (高さ lo〜hi) の候補から、互いに離れた n 点 (貪欲な最遠点)。 */
export function spreadOnShore(cands: readonly Vec2[], n: number, rng: number): readonly [Vec2[], number] {
  if (cands.length === 0) return [[], rng];
  const [v, s] = nextFloat(rng);
  const picked = [cands[Math.floor(v * cands.length)] as Vec2];
  while (picked.length < n) {
    let far = cands[0] as Vec2;
    let farD = -1;
    for (const c of cands) {
      const d = Math.min(...picked.map((p) => dist2(p, c)));
      if (d > farD) { farD = d; far = c; }
    }
    picked.push(far);
  }
  return [picked, s];
}
