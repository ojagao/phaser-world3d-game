// 島の生成用の値ノイズ。hash2 だけに頼る決定的な実装 (状態を持たない)。
import { smoothstep } from '../../shared/math';
import { hash2 } from '../../shared/rng';

/** 滑らかな値ノイズ。0 以上 1 未満。格子の間隔は 1。 */
export function valueNoise(seed: number, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smoothstep(0, 1, x - x0);
  const ty = smoothstep(0, 1, y - y0);
  const v00 = hash2(seed, x0, y0);
  const v10 = hash2(seed, x0 + 1, y0);
  const v01 = hash2(seed, x0, y0 + 1);
  const v11 = hash2(seed, x0 + 1, y0 + 1);
  const top = v00 + (v10 - v00) * tx;
  const bottom = v01 + (v11 - v01) * tx;
  return top + (bottom - top) * ty;
}

/**
 * fbm。-1〜1。最初のオクターブの格子間隔が spacing (u)、以降は倍々に細かくなり、振幅は半分ずつ。
 * 値は 0.5 を中心に振るので、平均は約 0。
 */
export function fbm(seed: number, x: number, z: number, spacing: number, octaves: number): number {
  let sum = 0;
  let amp = 1;
  let total = 0;
  let freq = 1 / spacing;
  for (let o = 0; o < octaves; o++) {
    sum += (valueNoise(seed + o * 101, x * freq, z * freq) * 2 - 1) * amp;
    total += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / total;
}
