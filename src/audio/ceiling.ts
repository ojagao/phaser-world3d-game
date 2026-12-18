// 最終段のソフトな天井 (純粋)。リミッターの立ち上がりを抜けた山を、1.0 を超えない値に丸める。

/** 素通しにする範囲の上限 (これを超えた分だけ丸める)。 */
const KNEE = 0.8;
const SPAN = 0.15;
/** どんな入力でも出力の絶対値がこれ未満。 */
export const CEILING = KNEE + SPAN;
/** 曲線が覆う入力の範囲 (±)。WaveShaper は入力 -1〜1 を配列全体に対応させ、範囲外は端の値で丸まる。 */
export const CURVE_RANGE = 1;

export function ceilingValue(x: number): number {
  const a = Math.abs(x);
  if (a <= KNEE) return x;
  return Math.sign(x) * (KNEE + SPAN * Math.tanh((a - KNEE) / SPAN));
}

export function ceilingCurve(points = 2049): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i++) curve[i] = ceilingValue(((i / (points - 1)) * 2 - 1) * CURVE_RANGE);
  return curve;
}
