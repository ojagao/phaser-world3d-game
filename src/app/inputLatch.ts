// 押下のラッチ (E-3)。ヒットストップ中やステップ0回のフレームに押して離したタップを、次のステップへ届ける。純粋関数。
import type { DeviceId, DevicePress } from './flowTypes';
import type { PlayerInput } from '../sim/types';

export interface PressLatch { readonly dash: boolean; readonly burst: boolean }
export type LatchMap = Readonly<Partial<Record<DeviceId, PressLatch>>>;
export const EMPTY_LATCHES: LatchMap = {};

const NO_LATCH: PressLatch = { dash: false, burst: false };

/** button が 'dash' / 'burst' のものだけ立てる。何も変わらなければ同じ参照を返す。 */
export function latchPresses(latches: LatchMap, presses: readonly DevicePress[]): LatchMap {
  let next = latches;
  for (const press of presses) {
    if (press.button !== 'dash' && press.button !== 'burst') continue;
    const cur = next[press.device] ?? NO_LATCH;
    if (cur[press.button]) continue;
    next = { ...next, [press.device]: { ...cur, [press.button]: true } };
  }
  return next;
}

/** 保持状態にラッチを OR する (dash と burst)。 */
export function applyLatch(held: PlayerInput, latch: PressLatch | undefined): PlayerInput {
  if (latch === undefined || (!latch.dash && !latch.burst)) return held;
  return { ...held, dash: held.dash || latch.dash, burst: held.burst || latch.burst };
}

/** そのデバイスのラッチだけを消す。 */
export function clearLatch(latches: LatchMap, device: DeviceId): LatchMap {
  if (latches[device] === undefined) return latches;
  const { [device]: _removed, ...rest } = latches;
  return rest;
}

/** 「ポーズを閉じた押下」の印 (E-3)。キーを離すまで、そのボタンは試合の入力にしない。 */
export type HoldMask = Readonly<Partial<Record<DeviceId, PressLatch>>>;
export const EMPTY_HOLD_MASK: HoldMask = {};

/** いま dash か burst を押しているデバイスだけに印を付ける。 */
export function holdMaskOf(devices: readonly DeviceId[], read: (device: DeviceId) => PlayerInput): HoldMask {
  const out: Partial<Record<DeviceId, PressLatch>> = {};
  for (const device of devices) {
    const held = read(device);
    if (held.dash || held.burst) out[device] = { dash: held.dash, burst: held.burst };
  }
  return out;
}

/** 印の付いたボタンが押されている間は false にする。離したら印を外す (押し直せば true)。引数は書き換えない。 */
export function applyHoldMask(held: PlayerInput, mask: PressLatch | undefined): { readonly input: PlayerInput; readonly mask: PressLatch | undefined } {
  if (mask === undefined) return { input: held, mask: undefined };
  const dash = mask.dash && held.dash;
  const burst = mask.burst && held.burst;
  const next = dash || burst ? { dash, burst } : undefined;
  return { input: { ...held, dash: held.dash && !dash, burst: held.burst && !burst }, mask: next };
}
