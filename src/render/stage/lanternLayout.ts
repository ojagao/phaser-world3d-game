// 流し灯籠の配置 (C-7)。純粋で決定的: 半径・角度・速さは台帳の添字だけで決まる。
import { hash2 } from '../../shared/rng';
import { clamp01, lerp } from '../../shared/math';
import type { PlayerId } from '../../sim/types';

export interface LanternSlot {
  readonly ledgerIndex: number;
  readonly owner: PlayerId;
  readonly radius: number;
  readonly angle0: number;
  readonly speed: number;
  /** ライトを持つ (新しい maxLights 個)。 */
  readonly lit: boolean;
}

/** 輪の半径 (原点から 25〜31u) と回る速さ (毎秒 0.01〜0.03 rad)。 */
const RING_MIN = 25;
const RING_SPAN = 6;
const SPEED_MIN = 0.01;
const SPEED_SPAN = 0.02;
const GOLDEN_ANGLE = 2.399963229728653;
/** 流れ出しの始点 (岸) の半径と、岸から輪までの秒数。 */
export const LANTERN_SHORE_RADIUS = 20;
export const LANTERN_FLOW_SEC = 1.5;

/** 台帳の末尾 maxMeshes 個の配置。lit は新しい maxLights 個。 */
export function lanternSlots(ledger: readonly PlayerId[], maxMeshes: number, maxLights: number): readonly LanternSlot[] {
  const n = ledger.length;
  const start = Math.max(0, n - Math.max(0, maxMeshes));
  const out: LanternSlot[] = [];
  for (let i = start; i < n; i++) {
    out.push({
      ledgerIndex: i,
      owner: ledger[i] ?? 0,
      radius: RING_MIN + hash2(11, i, 1) * RING_SPAN,
      angle0: i * GOLDEN_ANGLE + hash2(12, i, 2) * 0.6,
      speed: SPEED_MIN + hash2(13, i, 3) * SPEED_SPAN,
      lit: i >= n - Math.max(0, maxLights),
    });
  }
  return out;
}

export interface LanternPlacement { readonly x: number; readonly z: number; readonly flow01: number }

/**
 * time 秒時点の位置。ageSec = 流れ出してからの秒 (流れ終わっていれば大きな値)。
 * 流れ出しは岸の半径から輪の半径へ easeOutCubic。角度は輪の上を回る角度のまま。
 */
export function lanternPlacement(slot: LanternSlot, time: number, ageSec: number): LanternPlacement {
  const flow01 = clamp01(ageSec / LANTERN_FLOW_SEC);
  const eased = 1 - (1 - flow01) ** 3;
  const radius = lerp(LANTERN_SHORE_RADIUS, slot.radius, eased);
  const angle = slot.angle0 + slot.speed * time;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, flow01 };
}

/** 上下の揺れ ±0.05u。 */
export function lanternBob(slot: LanternSlot, time: number): number {
  return Math.sin(time * 1.3 + slot.ledgerIndex * 1.7) * 0.05;
}
