// 動きの定数と計算 (純粋)。REV9 2-2: 画面の出入り 180ms、項目は 30ms ずつずらす、選択の移動 120ms、札の持ち上げ 4px。
export const MOTION = { enterMs: 180, exitMs: 180, staggerMs: 30, cursorMs: 120, slidePx: 28, liftPx: 4, maxStaggerMs: 300 } as const;

/** 項目 count 個の出現の遅れ (ms)。step ずつ増え、最大 maxMs で頭打ち。 */
export function staggerDelays(count: number, stepMs: number = MOTION.staggerMs, maxMs: number = MOTION.maxStaggerMs): readonly number[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => Math.min(maxMs, i * stepMs));
}

const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);

/** 出現の進み具合。elapsed = 画面が出てからの ms。alpha は 0→1、offset は slidePx→0。 */
export function enterState(elapsedMs: number, delayMs: number, durationMs: number = MOTION.enterMs, slide: number = MOTION.slidePx): { readonly alpha: number; readonly offset: number } {
  const t = Math.min(1, Math.max(0, (elapsedMs - delayMs) / durationMs));
  const e = easeOut(t);
  return { alpha: e, offset: slide * (1 - e) };
}
