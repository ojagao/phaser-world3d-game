// 画質の自動調整 (C-2)。純粋関数。
import type { QualityTier } from '../contracts/render';

export interface QualityState { readonly tier: QualityTier; readonly windowMs: number; readonly windowFrames: number; readonly slowWindows: number; readonly locked: boolean;
  /** 段を下げる直前の窓の平均フレーム時間。下げて効いたかの比較の基準。probing でないとき null。 */
  readonly baselineMs: number | null;
  /** 下げ始める前の段。効かなければここへ戻して固定する。 */
  readonly baselineTier: QualityTier | null;
  /** 下げた効果を確かめている最中か。 */
  readonly probing: boolean }

/** 平均フレーム時間を測る窓の長さ (ms)。 */
export const QUALITY_WINDOW_MS = 2000;
/** この値 (ms) を超えた窓は「遅い窓」。 */
export const SLOW_FRAME_MS = 19;
/** 遅い窓がこの回数続いたら1段下げる。 */
export const SLOW_WINDOWS_TO_DROP = 3;

/** 下げた後の窓の平均が baselineMs のこの割合以下なら「効いた」。 */
export const PROBE_IMPROVE_RATIO = 0.9;

const LOWER: Readonly<Record<QualityTier, QualityTier>> = { high: 'mid', mid: 'low', low: 'low' };

/** 「自動」は 'high' から始める。locked = 手動の画質、または ?e2e=1 (自動調整しない)。 */
export function createQuality(tier: QualityTier = 'high', locked = false): QualityState {
  return { tier, windowMs: 0, windowFrames: 0, slowWindows: 0, locked, baselineMs: null, baselineTier: null, probing: false };
}

export function sampleQuality(s: QualityState, frameMs: number): { readonly state: QualityState; readonly changeTo: QualityTier | null } {
  if (s.locked || !(frameMs >= 0)) return { state: s, changeTo: null };
  const windowMs = s.windowMs + frameMs;
  const windowFrames = s.windowFrames + 1;
  if (windowMs < QUALITY_WINDOW_MS) return { state: { ...s, windowMs, windowFrames }, changeTo: null };
  const avg = windowMs / windowFrames;
  const reset = { windowMs: 0, windowFrames: 0 };
  if (s.probing && s.baselineMs !== null) return probeWindow(s, avg, reset);
  const slowWindows = avg > SLOW_FRAME_MS ? s.slowWindows + 1 : 0;
  if (slowWindows < SLOW_WINDOWS_TO_DROP) return { state: { ...s, ...reset, slowWindows }, changeTo: null };
  const tier = LOWER[s.tier];
  if (tier === s.tier) return { state: { ...s, ...reset, slowWindows: 0 }, changeTo: null };
  return { state: { ...s, ...reset, tier, slowWindows: 0, baselineMs: avg, baselineTier: s.tier, probing: true }, changeTo: tier };
}

/** 段を下げた直後の1窓を評価する。効いていれば終わり。効かなければさらに下げ、下が無ければ元の段へ戻して固定する。 */
function probeWindow(s: QualityState, avg: number, reset: { windowMs: number; windowFrames: number }): { readonly state: QualityState; readonly changeTo: QualityTier | null } {
  if (s.baselineMs !== null && avg <= s.baselineMs * PROBE_IMPROVE_RATIO) {
    return { state: { ...s, ...reset, slowWindows: 0, baselineMs: null, baselineTier: null, probing: false }, changeTo: null };
  }
  const lower = LOWER[s.tier];
  if (lower !== s.tier) return { state: { ...s, ...reset, tier: lower, slowWindows: 0 }, changeTo: lower };
  const back = s.baselineTier ?? s.tier;
  return { state: { ...s, ...reset, tier: back, slowWindows: 0, baselineMs: null, baselineTier: null, probing: false, locked: true }, changeTo: back === s.tier ? null : back };
}
