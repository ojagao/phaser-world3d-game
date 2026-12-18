// 移動の積分 (step 5、B-1): 加速と減速、斜面、濡れ砂、水中、浮き (lift と vy)、ダッシュ中の等速移動。
import { BURST, DASH, MOVE } from '../../config/tuning';
import { clamp, clamp01, facingFromDir, turnToward } from '../../shared/math';
import { gradientAt, heightAt } from '../heightfield';
import type { IslandData, PlayerInput, PlayerState, RoundState } from '../types';
import { inputFor, moveVector } from './internal';
import type { Move2 } from './internal';

/** 入力があるとみなす長さ。 */
const INPUT_EPS = 0.05;
const MOVING_SPEED = 0.5;

interface Terrain {
  readonly island: IslandData;
  readonly level: number;
  readonly dt: number;
}

/** 速度 (vx, vz) を目標へ、1ステップあたり最大 step だけ近づける。 */
function approach(p: PlayerState, tx: number, tz: number, step: number): Pick<PlayerState, 'vx' | 'vz'> {
  const dx = tx - p.vx;
  const dz = tz - p.vz;
  const len = Math.hypot(dx, dz);
  if (len <= step) return { vx: tx, vz: tz };
  return { vx: p.vx + (dx / len) * step, vz: p.vz + (dz / len) * step };
}

function slowDown(p: PlayerState, decel: number, dt: number): Pick<PlayerState, 'vx' | 'vz'> {
  return approach(p, 0, 0, decel * dt);
}

function uphillFactor(t: Terrain, p: PlayerState, dir: Move2): number {
  const g = gradientAt(t.island, p.x, p.z);
  const slope = Math.hypot(g.x, g.z);
  if (slope < 1e-9) return 1;
  const angle = Math.atan(slope);
  const along = Math.max(0, (dir.x * g.x + dir.z * g.z) / slope);
  return 1 - MOVE.uphillSlow * clamp01((angle - MOVE.uphillStart) / MOVE.uphillRamp) * along;
}

/** 入力による加減速 (idle)。 */
function control(p: PlayerState, v: Move2, t: Terrain): Pick<PlayerState, 'vx' | 'vz'> {
  const mag = Math.hypot(v.x, v.z);
  const air = !p.grounded;
  const ground = heightAt(t.island, p.x, p.z);
  const wet = !p.inWater && ground >= t.level + MOVE.wetBandLow && ground <= t.level + MOVE.wetBandHigh;
  const accel = air ? MOVE.airAccel : p.inWater ? MOVE.waterAccel : wet ? MOVE.wetAccel : MOVE.accel;
  const decel = air ? MOVE.airAccel : wet ? MOVE.wetDecel : MOVE.decel;
  if (mag < INPUT_EPS) return slowDown(p, decel, t.dt);
  let max = MOVE.maxSpeed * p.mods.moveSpeedMul;
  if (p.inWater) max *= MOVE.waterSpeedMul;
  if (p.grounded) max *= uphillFactor(t, p, { x: v.x / mag, z: v.z / mag });
  const reversing = p.vx * v.x + p.vz * v.z < 0;
  return approach(p, v.x * max, v.z * max, accel * (reversing ? MOVE.reverseAccelMul : 1) * t.dt);
}

/** ダッシュと水切り: 向きは固定の等速。最後のステップは残り時間の分だけ進む。 */
function lunge(p: PlayerState, t: Terrain): { readonly vx: number; readonly vz: number; readonly moveDt: number } {
  const total = p.action === 'dash' ? DASH.duration : DASH.skipDuration;
  const speed = p.action === 'dash' ? DASH.speed : DASH.skipSpeed;
  return { vx: p.dashDirX * speed, vz: p.dashDirZ * speed, moveDt: clamp(total - p.actionT, 0, t.dt) };
}

function turn(p: PlayerState, v: Move2, dt: number): number {
  const mag = Math.hypot(v.x, v.z);
  if (mag >= INPUT_EPS) return turnToward(p.facing, facingFromDir(v.x, v.z), MOVE.turnRate * dt);
  if (Math.hypot(p.vx, p.vz) > MOVING_SPEED) return turnToward(p.facing, facingFromDir(p.vx, p.vz), MOVE.turnRate * dt);
  return p.facing;
}

const DRIFT_ACTIONS = new Set<PlayerState['action']>(['idle', 'burstStartup', 'recover']);

/** 入力がないときだけ、地面が急なら位置へ直接足す滑り (速度には入れない)。 */
function drift(p: PlayerState, v: Move2, t: Terrain): Move2 {
  if (!p.grounded || p.inWater || !DRIFT_ACTIONS.has(p.action) || Math.hypot(v.x, v.z) >= INPUT_EPS) return { x: 0, z: 0 };
  const g = gradientAt(t.island, p.x, p.z);
  const slope = Math.hypot(g.x, g.z);
  if (slope < 1e-9) return { x: 0, z: 0 };
  const speed = MOVE.driftSpeed * clamp01((Math.atan(slope) - MOVE.driftStart) / MOVE.driftRamp);
  return { x: (-g.x / slope) * speed * t.dt, z: (-g.z / slope) * speed * t.dt };
}

/** 浮き (足場に対する相対値)。lift ≤ 0 で着地。 */
function vertical(p: PlayerState, dt: number): Pick<PlayerState, 'lift' | 'vy' | 'grounded'> {
  if (p.grounded) return { lift: 0, vy: 0, grounded: true };
  const lift = p.lift + p.vy * dt;
  const vy = p.vy - MOVE.gravity * dt;
  return lift <= 0 ? { lift: 0, vy: 0, grounded: true } : { lift, vy, grounded: false };
}

function movePlayer(p: PlayerState, input: PlayerInput, t: Terrain): PlayerState {
  const v = moveVector(input);
  let vel: Pick<PlayerState, 'vx' | 'vz'>;
  let moveDt = t.dt;
  switch (p.action) {
    case 'dash':
    case 'waterSkip': {
      const l = lunge(p, t);
      vel = { vx: l.vx, vz: l.vz };
      moveDt = l.moveDt;
      break;
    }
    case 'hitstun': vel = slowDown(p, MOVE.hitstunDecel, t.dt); break;
    case 'recover':
    case 'superWindup':
    case 'superRelease':
    case 'burstStartup': vel = slowDown(p, MOVE.decel, t.dt); break;
    default: vel = control(p, v, t);
  }
  const d = drift(p, v, t);
  const free = p.action === 'idle';
  return {
    ...p,
    ...vel,
    x: p.x + vel.vx * moveDt + d.x,
    z: p.z + vel.vz * moveDt + d.z,
    facing: free ? turn(p, v, t.dt) : p.facing,
    ...vertical(p, t.dt),
  };
}

/** step 5。消灯済みの生存者以外は動かさない (ヒトダマは ghost.ts)。 */
export function stepMovement(state: RoundState, inputs: readonly PlayerInput[], dt: number): RoundState {
  const t: Terrain = { island: state.island, level: state.tide.level, dt };
  return { ...state, players: state.players.map((p) => (p.alive ? movePlayer(p, inputFor(inputs, p.id), t) : p)) };
}
