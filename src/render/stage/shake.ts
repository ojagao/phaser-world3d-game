// 画面揺れと fov キック (B-6)。純粋 (イミュータブルな状態遷移)。
import { FOV_KICK, SHAKE } from '../../config/feel/camera';
import { clamp01, lerp } from '../../shared/math';
import { hash2 } from '../../shared/rng';

export interface ShakeState {
  readonly trauma: number;
  /** 潮の上昇中などの下限。floorT の間だけ効く。 */
  readonly floor: number;
  readonly floorT: number;
}

export function addTrauma(s: ShakeState, amount: number): ShakeState {
  return { ...s, trauma: clamp01(s.trauma + Math.max(0, amount)) };
}

/** 下限を floor に、sec 秒のあいだ保つ (すでに高い下限や長い保持を縮めない)。 */
export function holdFloor(s: ShakeState, floor: number, sec: number): ShakeState {
  return { ...s, floor: Math.max(s.floorT > 0 ? s.floor : 0, floor), floorT: Math.max(s.floorT, sec) };
}

/** 毎秒 decayPerSec ずつ減衰。保持中の下限は下回らない。 */
export function stepShake(s: ShakeState, dt: number): ShakeState {
  const held = s.floorT > 0 ? s.floor : 0;
  const trauma = Math.max(held, s.trauma - SHAKE.decayPerSec * dt);
  const floorT = Math.max(0, s.floorT - dt);
  return { trauma: clamp01(trauma), floor: floorT > 0 ? s.floor : 0, floorT };
}

/** [-1, 1] のなめらかな値ノイズ。 */
function noise(t: number, seed: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash2(seed, i, 0), hash2(seed, i + 1, 0), u) * 2 - 1;
}

/** 画面のずれ (px) とカメラのロール (rad)。ずれ = trauma² × (14, 10) × ノイズ × scale。 */
export function shakeOffset(s: ShakeState, time: number, scale: number): { readonly x: number; readonly y: number; readonly roll: number } {
  if (!(scale > 0) || s.trauma <= 0) return { x: 0, y: 0, roll: 0 };
  const power = s.trauma * s.trauma * scale;
  const t = time * SHAKE.noiseHz;
  return {
    x: power * SHAKE.offsetX * noise(t, 21),
    y: power * SHAKE.offsetY * noise(t, 22),
    roll: power * SHAKE.maxRoll * noise(t, 23),
  };
}

export interface FovKickState {
  /** 度。 */
  readonly kick: number;
  /** 保持の残り秒 (この間は戻らない)。 */
  readonly holdT: number;
}

export function kickFovState(s: FovKickState, degrees: number, holdSec: number): FovKickState {
  return { kick: Math.min(FOV_KICK.maxKickDeg, s.kick + Math.max(0, degrees)), holdT: Math.max(s.holdT, holdSec) };
}

/** 保持が終わったら毎秒 10 度で 0 へ戻る。 */
export function stepFovKick(s: FovKickState, dt: number): FovKickState {
  if (s.holdT > 0) return { kick: s.kick, holdT: Math.max(0, s.holdT - dt) };
  return { kick: Math.max(0, s.kick - FOV_KICK.returnDegPerSec * dt), holdT: 0 };
}
