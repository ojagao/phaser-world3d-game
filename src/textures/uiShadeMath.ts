// 背景のグラデーションの濃さ (純粋)。メニューの横グラデーションと HUD の四隅 (REV9 2-1)。
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** メニューの横グラデーションの左端の濃さ。 */
export const MENU_FADE_LEFT = 0.88;
/** HUD の四隅の濃さ (隅の点)。 */
export const CORNER_PEAK = 0.62;

/** t = 左 0 → 右 1。左 25% までは濃いまま、そこから右端へ向けて 0 に消える。 */
export function menuFadeAlpha(t: number): number {
  return MENU_FADE_LEFT * (1 - smooth(0.25, 1, t));
}

/** d = 隅からの距離 (0 = 隅、1 = 半径の端)。 */
export function cornerAlpha(d: number): number {
  const k = 1 - clamp01(d / 0.96);
  return CORNER_PEAK * k * k;
}
