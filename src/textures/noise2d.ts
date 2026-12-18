// 手続きテクスチャ用のバリューノイズ。純粋 (Phaser も DOM も使わない)。
import { hash2 } from '../shared/rng';

const fade = (t: number): number => t * t * (3 - 2 * t);

const wrap = (i: number, period: number): number => (period > 0 ? ((i % period) + period) % period : i);

function lattice(seed: number, ix: number, iy: number, period: number, periodY: number): number {
  return hash2(seed, wrap(ix, period), wrap(iy, periodY));
}

function sample(seed: number, x: number, y: number, period: number, periodY: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  const top = lattice(seed, x0, y0, period, periodY) * (1 - fx) + lattice(seed, x0 + 1, y0, period, periodY) * fx;
  const bottom = lattice(seed, x0, y0 + 1, period, periodY) * (1 - fx) + lattice(seed, x0 + 1, y0 + 1, period, periodY) * fx;
  return top * (1 - fy) + bottom * fy;
}

/** 0〜1。格子点は整数座標。 */
export function valueNoise2D(seed: number, x: number, y: number): number {
  return sample(seed, x, y, 0, 0);
}

/**
 * 0〜1。x 方向に period (格子の数。整数) の周期を持つ: f(x) = f(x + period)。
 * periodY を渡すと y 方向も周期 periodY でつながる (省略時は y に周期なし)。
 */
export function tileableNoise2D(seed: number, x: number, y: number, period: number, periodY = 0): number {
  return sample(seed, x, y, Math.max(1, Math.round(period)), Math.round(periodY));
}
