// 状態を外に持つ純粋な乱数 (mulberry32)。状態は uint32 の number。

export function seedRng(seed: number): number {
  return seed >>> 0;
}

/** 0 以上 1 未満の値と、次の状態。 */
export function nextFloat(state: number): readonly [value: number, next: number] {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

export function nextRange(state: number, min: number, max: number): readonly [number, number] {
  const [v, next] = nextFloat(state);
  return [min + v * (max - min), next];
}

/** minIncl 以上 maxExcl 未満の整数。 */
export function nextInt(state: number, minIncl: number, maxExcl: number): readonly [number, number] {
  const [v, next] = nextFloat(state);
  return [minIncl + Math.floor(v * (maxExcl - minIncl)), next];
}

/** 整数格子のハッシュ。0 以上 1 未満。ノイズ用の決定的な値。 */
export function hash2(seed: number, x: number, y: number): number {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(x | 0, 0x85ebca6b) ^ Math.imul(y | 0, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
