// 筆の横罫と朱の落款の 1 画素を決める純粋関数 (Phaser も DOM も使わない)。
import { hash2 } from '../shared/rng';
import { valueNoise2D } from './noise2d';

export type Rgba = readonly [number, number, number, number];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** 角丸の矩形の内側の距離 (内側が正、縁が 0)。 */
export function insideDistance(x: number, y: number, l: number, t: number, r: number, b: number, radius: number): number {
  const hx = (r - l) / 2;
  const hy = (b - t) / 2;
  const qx = Math.abs(x - (l + r) / 2) - (hx - radius);
  const qy = Math.abs(y - (t + b) / 2) - (hy - radius);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
  return -outside;
}

/** 筆の線の画素 (白、alpha だけ)。w × h。両端がかすれて細くなり、中ほどに乾いた筋が入る。 */
export function brushAlpha(seed: number, x: number, y: number, w: number, h: number): number {
  const u = (x + 0.5) / w;
  const taper = smooth(0, 0.14, u) * (1 - 0.65 * smooth(0.7, 1, u)) * (1 - smooth(0.96, 1, u));
  const mid = h / 2 + (valueNoise2D(seed, u * 6, 0) - 0.5) * 2;
  const half = (h / 2 - 1) * (0.35 + 0.65 * taper);
  const edge = clamp01(half - Math.abs(y + 0.5 - mid) + 0.5);
  const dry = smooth(0.55, 1, u) * smooth(0.45, 0.8, valueNoise2D(seed + 5, u * 10, y * 0.9));
  const bristle = 1 - 0.55 * dry * (hash2(seed + 7, Math.floor(y), Math.floor(u * 40)) > 0.45 ? 1 : 0);
  return clamp01(edge * bristle);
}

/** 朱の落款の画素 (白、alpha だけ)。縁が欠け、中に小さな欠けが散る。内側の細い抜きの線あり。 */
export function sealAlpha(seed: number, x: number, y: number, size: number): number {
  const sd = insideDistance(x + 0.5, y + 0.5, 2, 2, size - 2, size - 2, 4);
  const erode = (valueNoise2D(seed, (x / size) * 9, (y / size) * 9) - 0.5) * 2.2;
  let a = clamp01(sd + erode * clamp01(1 - sd / 4) + 0.5);
  const ring = 1 - clamp01(Math.abs(sd - 6) / 1.1);
  a *= 1 - 0.85 * ring;
  const pit = hash2(seed + 9, x, y) > 0.985 ? 0.5 : 1;
  return clamp01(a * pit);
}
