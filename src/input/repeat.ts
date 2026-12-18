import { MENU_REPEAT } from '../config/controls';

/** メニューの方向の連続送り (最初 0.25 秒、以降 0.12 秒)。状態は不変で、毎回新しい値を返す。 */
export interface RepeatState {
  readonly held: boolean;
  readonly nextAtMs: number;
}

export const IDLE_REPEAT: RepeatState = { held: false, nextAtMs: 0 };

export interface RepeatStep {
  readonly state: RepeatState;
  readonly fire: boolean;
}

/**
 * @param held 今そのキー/方向が押されているか
 * @param alreadyFired 押した瞬間の押下をすでに外で出している (キーボードの keydown)。最初の fire を抑える
 */
export function stepRepeat(state: RepeatState, held: boolean, nowMs: number, alreadyFired: boolean): RepeatStep {
  if (!held) return { state: IDLE_REPEAT, fire: false };
  if (!state.held) {
    return { state: { held: true, nextAtMs: nowMs + MENU_REPEAT.firstSec * 1000 }, fire: !alreadyFired };
  }
  if (nowMs < state.nextAtMs) return { state, fire: false };
  const stepMs = MENU_REPEAT.nextSec * 1000;
  const next = state.nextAtMs + stepMs;
  return { state: { held: true, nextAtMs: next <= nowMs ? nowMs + stepMs : next }, fire: true };
}
