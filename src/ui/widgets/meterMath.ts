// バーとスライダーの計算 (純粋)。灯気の段は REV9 1-3 と同じ (0〜33 / 34〜66 / 67〜99 / 100)。
export type ChargeLevel = 0 | 1 | 2 | 3;

export function chargeLevelOf(charge: number): ChargeLevel {
  if (charge >= 100) return 3;
  if (charge >= 67) return 2;
  if (charge >= 34) return 1;
  return 0;
}

export interface ChargeBarModel {
  /** 3 つの区切りの中の満ち具合 (0〜1)。 */
  readonly fills: readonly [number, number, number];
  readonly level: ChargeLevel;
  /** 区切りの光り (1/3 の線、2/3 の線、右端)。段 1 / 2 / 3 で順に光る。 */
  readonly lit: readonly [boolean, boolean, boolean];
  /** 満タン (奥義の印を出す)。 */
  readonly full: boolean;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export function chargeBarModel(charge: number): ChargeBarModel {
  const c = clamp(charge, 0, 100);
  const fill = (i: number): number => clamp((c * 3 - i * 100) / 100, 0, 1);
  const level = chargeLevelOf(c);
  return { fills: [fill(0), fill(1), fill(2)], level, lit: [level >= 1, level >= 2, level >= 3], full: level === 3 };
}

/** 火力バー。low = 風前の灯 (lowWarn 未満。赤く点滅)。flame は 0〜100。 */
export function flameBarModel(flame: number, lowWarn = 25): { readonly ratio: number; readonly low: boolean } {
  const f = clamp(flame, 0, 100);
  return { ratio: f / 100, low: f < lowWarn };
}

/** 値 → つまみの位置 (0〜1)。 */
export function sliderRatio(value: number, min: number, max: number): number {
  return max <= min ? 0 : clamp((value - min) / (max - min), 0, 1);
}

/** つまみの位置 (0〜1) → 値 (step の倍数に丸める)。 */
export function sliderValue(ratio: number, min: number, max: number, step = 0): number {
  const raw = min + clamp(ratio, 0, 1) * (max - min);
  if (step <= 0) return raw;
  return clamp(Math.round((raw - min) / step) * step + min, min, max);
}
