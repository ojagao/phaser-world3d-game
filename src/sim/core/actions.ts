// 行動の状態機械 (step 3〜4、A-5-4): タイマー、押下の検出、ダッシュ・水切り・爆ぜの開始と終了。
// hitstunT は 'hitstun' と 'recover' (後隙、着地硬直) の残り秒を兼ねる (PlayerState に後隙専用の欄がないため)。
import { BURST, DASH, INPUT, WATER } from '../../config/tuning';
import { dashDirection, finishLunge, fireworkAt, skipDirection, startDash, startSkip } from './dash';
import { EPS, inputFor } from './internal';
import { holdForPair, pairPressed, startWindup, stepRelease, stepWindup, superReady } from './super';
import type { Attack, Emit } from './internal';
import type { PlayerInput, PlayerState, RoundState } from '../types';

export interface ActionResult { readonly state: RoundState; readonly attacks: readonly Attack[] }

interface Frame {
  readonly state: RoundState;
  readonly dt: number;
  readonly emit: Emit;
  /** このステップで出した攻撃の出力先 (ステップ内だけの蓄積)。 */
  readonly attacks: Attack[];
}

const LOCKED = new Set<PlayerState['action']>(['hitstun', 'recover']);

function tickTimers(p: PlayerState, input: PlayerInput, dt: number): PlayerState {
  const dashPressed = input.dash && !p.prevDash;
  const burstPressed = input.burst && !p.prevBurst;
  const locked = LOCKED.has(p.action);
  const hitstunT = locked ? Math.max(0, p.hitstunT - dt) : p.hitstunT;
  const released = locked && hitstunT <= EPS;
  return {
    ...p,
    actionT: released ? 0 : p.actionT + dt,
    action: released ? 'idle' : p.action,
    hitstunT: released ? 0 : hitstunT,
    dashCd: Math.max(0, p.dashCd - dt),
    burstCd: Math.max(0, p.burstCd - dt),
    bufferedDash: dashPressed ? INPUT.bufferSec : Math.max(0, p.bufferedDash - dt),
    bufferedBurst: burstPressed ? INPUT.bufferSec : Math.max(0, p.bufferedBurst - dt),
    gustImmune: Math.max(0, p.gustImmune - dt),
    sinceDamage: p.sinceDamage + dt,
    prevDash: input.dash,
    prevBurst: input.burst,
  };
}

function wantsDash(p: PlayerState): boolean {
  return p.bufferedDash > EPS;
}

function canSkip(p: PlayerState): boolean {
  // 入水から DASH.skipDelay 秒後。入水からの経過を持つ欄がないため、消灯タイマー (水中で毎秒1) で代用する。
  return p.waterSkipReady && p.drown >= DASH.skipDelay * WATER.drownRate - 1e-6;
}

function startBurst(p: PlayerState): PlayerState {
  return { ...p, action: 'burstStartup', actionT: 0, bufferedBurst: 0 };
}

function fromIdle(p: PlayerState, input: PlayerInput, f: Frame): PlayerState {
  const { island, tide } = f.state;
  if (p.inWater) {
    return wantsDash(p) && canSkip(p) ? startSkip(p, skipDirection(p, input, island, tide.level), f.emit) : p;
  }
  if (!p.grounded) return p;
  if (superReady(p) && pairPressed(p)) return startWindup(p, f.emit);
  if (holdForPair(p)) return p;
  if (wantsDash(p) && p.dashCd <= EPS) return startDash(p, dashDirection(p, input), f.emit);
  if (p.burstCd <= EPS && p.bufferedBurst > EPS) return startBurst(p);
  return p;
}

function fireBurst(p: PlayerState, f: Frame): PlayerState {
  f.attacks.push({ kind: 'burst', attacker: p.id, x: p.x, y: p.y, z: p.z });
  f.emit({ type: 'burst', id: p.id, x: p.x, y: p.y, z: p.z, radius: BURST.radius });
  return { ...p, action: 'recover', actionT: 0, hitstunT: BURST.recovery, burstCd: BURST.cooldown };
}

function fromBurstStartup(p: PlayerState, f: Frame): PlayerState {
  return p.actionT >= BURST.startup - EPS ? fireBurst(p, f) : p;
}

function fromDash(p: PlayerState, f: Frame): PlayerState {
  if (p.actionT < DASH.duration - EPS) return p;
  if (p.fireworkDash) f.attacks.push(fireworkAt(p, p.x, p.y, p.z));
  return { ...finishLunge(p), fireworkDash: false };
}

function fromSkip(p: PlayerState): PlayerState {
  return p.actionT >= DASH.skipDuration - EPS ? finishLunge(p) : p;
}

function update(p: PlayerState, input: PlayerInput, f: Frame): PlayerState {
  const t = tickTimers(p, input, f.dt);
  switch (t.action) {
    case 'idle': return fromIdle(t, input, f);
    case 'burstStartup': return fromBurstStartup(t, f);
    case 'dash': return fromDash(t, f);
    case 'waterSkip': return fromSkip(t);
    case 'superWindup': return stepWindup(t, f.emit, f.attacks);
    case 'superRelease': return stepRelease(t);
    default: return t;
  }
}

/** step 3〜4。生存者のタイマーと行動を進める。 */
export function stepActions(state: RoundState, inputs: readonly PlayerInput[], dt: number, emit: Emit): ActionResult {
  const frame: Frame = { state, dt, emit, attacks: [] };
  const players = state.players.map((p) => (p.alive ? update(p, inputFor(inputs, p.id), frame) : p));
  return { state: { ...state, players }, attacks: frame.attacks };
}
