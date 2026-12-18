// 音階の計算 (純粋)。

/** 陽音階 (半音の並び)。 */
export const YO_SCALE: readonly number[] = [0, 2, 5, 7, 9];
/** 陰音階。サドンデスで使う。 */
export const IN_SCALE: readonly number[] = [0, 1, 5, 7, 8];

/**
 * 音階上の度数から周波数を求める。degree は負や音階の長さ以上でもよく、オクターブをまたぐ。
 * 度数 0 = root、度数 scale.length = 1 オクターブ上。
 */
export function scaleFreq(root: number, scale: readonly number[], degree: number): number {
  const len = scale.length;
  const octave = Math.floor(degree / len);
  const index = degree - octave * len;
  const semitones = scale[index]! + 12 * octave;
  return root * 2 ** (semitones / 12);
}
