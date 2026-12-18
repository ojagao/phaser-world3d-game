// 操舵: 目標への移動ベクトル、ダッシュと爆ぜの押下 (押下の瞬間だけ true を出す)、水への踏み込みの回避。
import { WATER_SINK } from '../config/world';
import type { PlayerInput, PlayerState, Vec2 } from '../sim/types';
import { isWet } from './perception';
import type { Sampler } from './perception';

export const NEUTRAL: PlayerInput = { moveX: 0, moveZ: 0, dash: false, burst: false };

export function unitOf(dx: number, dz: number): Vec2 {
  const len = Math.hypot(dx, dz);
  return len < 1e-9 ? { x: 0, z: 0 } : { x: dx / len, z: dz / len };
}

export function rotate(v: Vec2, angle: number): Vec2 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: v.x * c - v.z * s, z: v.x * s + v.z * c };
}

/** 目標へ向かう移動。arrive 以内に入ったら止まる (手前で徐々に弱める)。 */
export function moveToward(me: Vec2, goal: Vec2, arrive: number): Vec2 {
  const dx = goal.x - me.x;
  const dz = goal.z - me.z;
  const d = Math.hypot(dx, dz);
  if (d <= arrive) return { x: 0, z: 0 };
  const k = Math.min(1, (d - arrive) / 1.2 + 0.25);
  return { x: (dx / d) * k, z: (dz / d) * k };
}

/** dash / burst は押下の瞬間だけ true にしたい。前ステップに押していたら false (ボタンを離す)。 */
export function press(prevHeld: boolean, want: boolean): boolean {
  return want && !prevHeld;
}

export function inputOf(move: Vec2, dash: boolean, burst: boolean): PlayerInput {
  return { moveX: move.x, moveZ: move.z, dash, burst };
}

const GUARD_AHEAD = 1.1;
const GUARD_MARGIN = 0.35;
const GUARD_TURNS = [Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2] as const;

/** 1.1u 先が水中になるなら、斜め・横へ向きを変える。どこも水なら止まる。標本は最大5点。 */
export function guardMove(s: Sampler, me: PlayerState, move: Vec2, level: number): Vec2 {
  const mag = Math.hypot(move.x, move.z);
  if (mag < 0.05 || me.inWater || !me.grounded) return move;
  const safeAt = (v: Vec2): boolean => !isWet(s.height(me.x + (v.x / mag) * GUARD_AHEAD, me.z + (v.z / mag) * GUARD_AHEAD), level + GUARD_MARGIN + WATER_SINK);
  if (safeAt(move)) return move;
  for (const turn of GUARD_TURNS) {
    const v = rotate(move, turn);
    if (safeAt(v)) return v;
  }
  return { x: 0, z: 0 };
}
