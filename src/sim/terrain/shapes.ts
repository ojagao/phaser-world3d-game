// 3種類の島の基本の形 (手順1)。値は 0〜1 の高さ。
//
// 設計書の数値 (山頂 9u、傾斜 35° 以下、緩い場所 40% 以上、陸地は原点から 20u 以内) を同時に満たすため、
// 島は「頂上・尾根・輪までの距離」に沿った斜面で作る。斜面の平均の傾きは、岸までの距離から逆算する。
// 斜面は「緩い帯 (約 17°) と急な帯の繰り返し」にして段丘に見せる。頂上の近くは緩い帯を長くとり、
// 頂上まわり (0.84 より上) の面積と緩い場所の割合を両立させる。
import { GRID, ISLAND_SIZE, TERRAIN_HEIGHT } from '../../config/world';
import { clamp, clamp01 } from '../../shared/math';
import { nextRange, seedRng } from '../../shared/rng';
import { BACK_SLOPE_LIMIT, SLOPE_LIMIT } from './limits';
import type { IslandKind, Vec2 } from '../types';

/** 陸地の外縁 (原点からの距離)。22u の枠に収めるための余裕を引いてある (ノイズと岸の丸めで 1u ほど動く)。 */
export const LAND_RADIUS = 18.5;
/** 山頂の平地の半径 (u)。設計書は 2.2u 以上。緩和で縁が削れても 2.2u が残るように少し広くとる。 */
export const PLATEAU_RADIUS = 2.35;
/** 岸の高さ (0〜1)。 */
const SHORE = 0.16;

/** ふたご山の低い方の頂上の高さ (0.84 より下に置き、潮位0.84より上の面積に数えない。検証は 0.80 以上)。 */
const TWIN_SECOND = 0.82;

/**
 * みかづきの弧の半径。最高の峰 (高さ1.0) は弧の上にあり、弧の中心 (湾) から半径だけ離れる。傾斜の上限の下では、
 * 平地の縁から 0.70 下る (湾が高さ0.30未満になる) のに 12.2u 要るので、11u では湾が 0.37 までしか下がらない。
 */
const CRESCENT_RADIUS = 12.6;

export interface TwinParams { readonly a: Vec2; readonly b: Vec2; readonly hA: number; readonly hB: number }
export interface CrescentParams {
  readonly center: Vec2; readonly radius: number; readonly halfSpan: number; readonly peakT: number;
}
export interface AtollParams { readonly ringRadius: number; readonly ringHeight: number; readonly peakAngle: number; readonly islet: Vec2 }
export type ShapeParams =
  | { readonly kind: 'twin'; readonly p: TwinParams }
  | { readonly kind: 'crescent'; readonly p: CrescentParams }
  | { readonly kind: 'atoll'; readonly p: AtollParams };

/** 種からの形の媒介変数 (決定的)。inspectIsland も同じ関数で検査の基準を取る。 */
export function shapeParams(kind: IslandKind, seed: number): ShapeParams {
  let s = seedRng(seed ^ 0x51ed270b);
  const take = (min: number, max: number): number => {
    const [v, next] = nextRange(s, min, max);
    s = next;
    return v;
  };
  if (kind === 'twin') {
    const a = { x: -6.5 + take(-0.25, 0.25), z: 1 + take(-1, 1) };
    const b = { x: 6.5 + take(-0.25, 0.25), z: -1 + take(-1, 1) };
    const aHigher = take(0, 1) < 0.5;
    return { kind, p: { a, b, hA: aHigher ? 1.0 : TWIN_SECOND, hB: aHigher ? TWIN_SECOND : 1.0 } };
  }
  if (kind === 'crescent') {
    const center = { x: take(-1, 1), z: 9.5 + take(-0.5, 0.5) };
    return { kind, p: { center, radius: CRESCENT_RADIUS + take(-0.3, 0.3), halfSpan: (100 * Math.PI) / 180, peakT: take(-0.3, 0.3) } };
  }
  // 峰は輪の内側の左右どちらかの側 (x 軸から ±50° 以内)。奥や手前に置くと、岸までの距離が足りず傾斜の上限を超える。
  const side = take(0, 1) < 0.5 ? 0 : Math.PI;
  const raw = side + take(-50, 50) * (Math.PI / 180);
  // 奥側 (−z) に 38° より振った峰は、奥向きの斜面の上限 (BACK_SLOPE_LIMIT) で頂上の平地が削れるので、手前側 (+z) に折り返す。
  const peakAngle = Math.sin(raw) < -0.62 ? -raw : raw;
  const islet = { x: -Math.cos(peakAngle) * 3.8, z: -Math.sin(peakAngle) * 3.8 };
  return { kind, p: { ringRadius: 10.5, ringHeight: take(0.46, 0.54), peakAngle, islet } };
}

// ---- 斜面 ----

/** 緩い帯の傾き (ワールドの tan。約 17.7°)。20° 未満 (= 0.364) に余裕を持たせる。 */
const GENTLE_SLOPE = 0.3;
/** 急な帯の傾き (約 32.8°。緩和の上限 0.0358 × 18 = 0.644 より少し小さい)。奥向き (−z へ下る) の面では 0.515 (約 27.2°) に下げる。 */
/** 緩和が許す勾配に対する、急な帯の傾きの余裕 (格子の丸めで削られないように)。 */
const STEEP_MARGIN = 0.97;
/** 平均の傾きの上限 (斜面の向きによらない、頂上から岸までの目安。急な帯の傾きは向きごとに steepSlopeFor)。 */
const SLOPE_CAP = 0.64;

/**
 * 外向きの単位ベクトル (ux, uz) の斜面の、急な帯の傾き (tan)。傾斜の緩和 (relax.ts) が許す最大の勾配に合わせる。
 * 緩和は +z へ登る1歩 (奥向き) に厳しい上限 BACK_SLOPE_LIMIT を使うので、外向きが −z 成分を持つ面は、
 * 斜めの歩みと横の歩みを混ぜた最安の経路の上限になる。これを超える面は緩和で削られ、山頂の平地の縁まで崩れる。
 */
function steepSlopeFor(ux: number, uz: number): number {
  const cx = (2 * Math.abs(ux)) / 1;
  const cz = (2 * Math.abs(uz)) / 1;
  const diag = Math.SQRT2;
  const perUnit = uz >= 0
    ? (Math.min(cx, cz) * diag + Math.abs(cx - cz)) * SLOPE_LIMIT
    : cx >= cz
      ? cz * diag * BACK_SLOPE_LIMIT + (cx - cz) * SLOPE_LIMIT
      : cx * diag * BACK_SLOPE_LIMIT + (cz - cx) * BACK_SLOPE_LIMIT;
  return perUnit * TERRAIN_HEIGHT * STEEP_MARGIN;
}

/** 帯の数 (急な帯と緩い帯を交互に並べる。急な帯が先)。 */
const STEEP_WEIGHTS = [0.4, 0.3, 0.3] as const;
/** 緩い帯の長さの配分。山頂の近くは短く、岸の近くの帯を最も長くとる (外側ほど面積が大きいので、緩い場所の割合が増える)。 */
const GENTLE_WEIGHTS = [0.25, 0.25, 0.5] as const;

/**
 * 頂上 (高さ top) から距離 dist の高さ。平均の傾き s で岸 (SHORE) まで降りるが、
 * 途中を「急な帯 → 緩い帯」の繰り返しにする (どの帯も勾配は一定で、岸に着く距離は s のときと同じ)。
 */
function slopeHeight(top: number, dist: number, s: number, ux: number, uz: number): number {
  const d = Math.max(0, dist);
  const steep = steepSlopeFor(ux, uz);
  if (s >= steep) return top - (d * steep) / TERRAIN_HEIGHT;      // 急な帯の上限より急にはしない (岸が少し遠くなる)
  const gentle = Math.min(GENTLE_SLOPE, s);
  if (steep <= gentle) return top - (d * s) / TERRAIN_HEIGHT;
  const run = ((top - SHORE) * TERRAIN_HEIGHT) / s;
  const gentleShare = clamp01((steep - s) / (steep - gentle));
  let left = d;
  let drop = 0;
  for (let k = 0; k < STEEP_WEIGHTS.length; k++) {
    const st = Math.min(left, run * (1 - gentleShare) * (STEEP_WEIGHTS[k] ?? 0));
    drop += st * steep;
    left -= st;
    const g = Math.min(left, run * gentleShare * (GENTLE_WEIGHTS[k] ?? 0));
    drop += g * gentle;
    left -= g;
  }
  return top - (drop + left * steep) / TERRAIN_HEIGHT;
}

/** 岸までの run (u) から、頂上の高さ top を降りるのに要る傾き。 */
function slopeFor(top: number, run: number): number {
  return clamp(((top - SHORE) * TERRAIN_HEIGHT) / Math.max(run, 1), 0.2, SLOPE_CAP);
}

/** 点 (px, pz) から単位方向 (ux, uz) に進んで、原点中心の半径 LAND_RADIUS の円に出るまでの距離。 */
function distToCoast(px: number, pz: number, ux: number, uz: number): number {
  const b = px * ux + pz * uz;
  const c = px * px + pz * pz - LAND_RADIUS * LAND_RADIUS;
  return Math.max(2, -b + Math.sqrt(Math.max(0, b * b - c)));
}

/** 丘 (頂上 from、高さ top)。toward があれば、その方向の斜面は急にする (低い方の丘との間に鞍部を作る)。 */
function hillHeight(top: number, from: Vec2, x: number, z: number, toward: Vec2 | null): number {
  const dx = x - from.x;
  const dz = z - from.z;
  const d = Math.hypot(dx, dz);
  if (d <= PLATEAU_RADIUS) return top;
  let s = slopeFor(top, distToCoast(from.x, from.z, dx / d, dz / d) - PLATEAU_RADIUS);
  if (toward) {
    const tx = toward.x - from.x;
    const tz = toward.z - from.z;
    const cosA = (dx * tx + dz * tz) / (d * Math.hypot(tx, tz));
    const w = cosA > 0 ? cosA * cosA : 0;
    s += (SLOPE_CAP - s) * w;
  }
  return slopeHeight(top, d - PLATEAU_RADIUS, s, dx / d, dz / d);
}

// ---- 種類ごと ----

function twinHeight(p: TwinParams, x: number, z: number): number {
  return Math.max(hillHeight(p.hA, p.a, x, z, p.b), hillHeight(p.hB, p.b, x, z, p.a));
}

/** みかづきの峰 (最高点) の位置: 弧の上で peakT の角度。 */
export function crescentPeak(p: CrescentParams): Vec2 {
  const ang = p.peakT * p.halfSpan;
  return { x: p.center.x + Math.sin(ang) * p.radius, z: p.center.z - Math.cos(ang) * p.radius };
}

/** みかづきの低い尾根の高さ (弧の真ん中で 0.55、両端で 0.35)。最高点の丘は別に重ねる。 */
function crestAt(t: number): number {
  return 0.35 + 0.2 * (1 - t * t);
}

function crescentRidge(p: CrescentParams, x: number, z: number): number {
  const dx = x - p.center.x;
  const dz = z - p.center.z;
  const ang = Math.atan2(dx, -dz);                     // −z 向きが 0
  const inArc = Math.abs(ang) <= p.halfSpan;
  const crest = crestAt(clamp(ang / p.halfSpan, -1, 1));
  const a = clamp(ang, -p.halfSpan, p.halfSpan);
  const cx = p.center.x + Math.sin(a) * p.radius;
  const cz = p.center.z - Math.cos(a) * p.radius;
  const r = Math.hypot(dx, dz);
  if (!inArc) {
    const dist = Math.hypot(x - cx, z - cz);
    return slopeHeight(crest, dist, 0.3, dist > 1e-6 ? (x - cx) / dist : 0, dist > 1e-6 ? (z - cz) / dist : 0);
  }
  if (r > p.radius) {
    const outwardSlope = slopeFor(crest, distToCoast(cx, cz, Math.sin(a), -Math.cos(a)));
    return slopeHeight(crest, r - p.radius, outwardSlope, Math.sin(a), -Math.cos(a));
  }
  return slopeHeight(crest, p.radius - r, 0.28, -Math.sin(a), Math.cos(a));
}

function crescentHeight(p: CrescentParams, x: number, z: number): number {
  return Math.max(crescentRidge(p, x, z), hillHeight(1.0, crescentPeak(p), x, z, p.center));
}

/** 峰は輪の内側の斜面 (中心から 6.5u) に置く。外側の岸まで 12u 近くあり、高さ 7.5u を降りられる。 */
const ATOLL_PEAK_RADIUS = 7.5;
/** 環礁の輪の内側の斜面の平均の傾き (急なほど礁湖が広い)。 */
const ATOLL_INNER_SLOPE = 0.55;

export function atollPeak(p: AtollParams): Vec2 {
  return { x: Math.cos(p.peakAngle) * ATOLL_PEAK_RADIUS, z: Math.sin(p.peakAngle) * ATOLL_PEAK_RADIUS };
}

function atollHeight(p: AtollParams, x: number, z: number): number {
  const r = Math.hypot(x, z);
  const outward = r > p.ringRadius;
  const sOut = slopeFor(p.ringHeight, LAND_RADIUS - p.ringRadius);
  const rx = r > 1e-6 ? x / r : 0;
  const rz = r > 1e-6 ? z / r : 0;
  const ring = slopeHeight(p.ringHeight, Math.abs(r - p.ringRadius), outward ? sOut : ATOLL_INNER_SLOPE, outward ? rx : -rx, outward ? rz : -rz);
  const inside = r < p.ringRadius ? Math.max(0.2, ring) : ring;
  const peak = hillHeight(1.0, atollPeak(p), x, z, { x: 0, z: 0 });
  const islet = Math.max(0, 0.34 - Math.hypot(x - p.islet.x, z - p.islet.z) * 0.07);
  return Math.max(inside, peak, islet);
}

/** 最高の頂上の位置 (島の最高点)。 */
export function summitOfShape(shape: ShapeParams): Vec2 {
  if (shape.kind === 'twin') return shape.p.hA >= shape.p.hB ? shape.p.a : shape.p.b;
  return shape.kind === 'crescent' ? crescentPeak(shape.p) : atollPeak(shape.p);
}

/** 形の高さ。 */
export function shapeHeightAt(shape: ShapeParams, x: number, z: number): number {
  if (shape.kind === 'twin') return twinHeight(shape.p, x, z);
  if (shape.kind === 'crescent') return crescentHeight(shape.p, x, z);
  return atollHeight(shape.p, x, z);
}

/** 97×97 の基本の高さ (row = z、col = x)。 */
export function buildBaseHeights(shape: ShapeParams): Float64Array {
  const out = new Float64Array(GRID * GRID);
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const x = (c / (GRID - 1) - 0.5) * ISLAND_SIZE;
      const z = (r / (GRID - 1) - 0.5) * ISLAND_SIZE;
      out[r * GRID + c] = Math.max(0, shapeHeightAt(shape, x, z));
    }
  }
  return out;
}

/** 平らな頂上 (高さ top、半径 PLATEAU_RADIUS)。最高の頂上が先頭。ふたご山は第二の頂上も含む。 */
export function summitsOfShape(shape: ShapeParams): readonly { readonly x: number; readonly z: number; readonly h: number }[] {
  if (shape.kind === 'twin') {
    const { a, b, hA, hB } = shape.p;
    const list = [{ ...a, h: hA }, { ...b, h: hB }];
    return hA >= hB ? list : [list[1] as (typeof list)[number], list[0] as (typeof list)[number]];
  }
  const p = summitOfShape(shape);
  return [{ x: p.x, z: p.z, h: 1 }];
}
