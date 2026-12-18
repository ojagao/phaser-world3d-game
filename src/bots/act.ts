// 実行: 記憶の意図と目標から、1ステップ分の PlayerInput を作る。dash と burst は押下の瞬間だけ true を出す。
import { BOT_BURST, BOT_CHASE, BOT_DODGE_SUPER, BOT_TARGETING } from '../config/bots';
import { CHARGE } from '../config/tuning';
import { WATER_SINK } from '../config/world';
import type { BotContext } from '../contracts/bots';
import type { PlayerInput, PlayerState, RoundState, Vec2 } from '../sim/types';
import { lateralOf } from './evade';
import { shouldSuper } from './embers';
import type { BotMemory } from './memory';
import { dashReady, dangerLevel, enemiesOf, facingError, isWet } from './perception';
import type { Sampler } from './perception';
import { guardMove, inputOf, moveToward, NEUTRAL, press, rotate, unitOf } from './steering';

export interface ActEnv {
  readonly m: BotMemory;
  readonly state: RoundState;
  readonly me: PlayerState;
  readonly sampler: Sampler;
  readonly ctx: BotContext;
}

const DASH_ANGLE = (BOT_TARGETING.dashAngleDeg * Math.PI) / 180;
/** 水際の敵へ水の方向に撃つ条件: ダッシュ方向と「敵 → 水際」の内積がこれ以上。 */
const EDGE_DOT_MIN = 0.15;
const LEAD_SEC = 0.1;
const LAND_AHEAD = 3.0;
const LAND_MARGIN = 0.25;
const SKIP_MIN_DISTANCE = 1.2;
const SKIP_MIN_DROWN = 0.12;

function guarded(env: ActEnv, move: Vec2): Vec2 {
  return guardMove(env.sampler, env.me, move, env.state.tide.level);
}

function walkTo(env: ActEnv, goal: Vec2 | null, arrive: number): PlayerInput {
  if (goal === null) return NEUTRAL;
  return inputOf(guarded(env, moveToward(env.me, goal, arrive)), false, false);
}

function escapeWater(env: ActEnv): PlayerInput {
  const { me, m, state } = env;
  const goal = m.goal ?? state.island.center;
  const move = moveToward(me, goal, 0.2);
  const far = Math.hypot(goal.x - me.x, goal.z - me.z) > SKIP_MIN_DISTANCE;
  const skip = me.waterSkipReady && me.drown >= SKIP_MIN_DROWN && far;
  return inputOf(move, press(me.prevDash, skip), false);
}

/** 先の着地点が水中になるなら撃たない (すぐ近くの敵に当てる場合を除く)。 */
function landingSafe(env: ActEnv, dir: Vec2, dist: number, ahead: number = LAND_AHEAD): boolean {
  if (dist < 1.8) return true;
  const { me, sampler } = env;
  const h = sampler.height(me.x + dir.x * ahead, me.z + dir.z * ahead);
  return !isWet(h, dangerLevel(env.state) + LAND_MARGIN + WATER_SINK);
}

interface Aim { readonly dir: Vec2; readonly dist: number }

function aimAt(env: ActEnv, target: PlayerState): Aim {
  const { me, m } = env;
  const px = target.x + target.vx * LEAD_SEC;
  const pz = target.z + target.vz * LEAD_SEC;
  const base = unitOf(px - me.x, pz - me.z);
  return { dir: rotate(base, m.aimError), dist: Math.hypot(target.x - me.x, target.z - me.z) };
}

function edgeAllows(env: ActEnv, aim: Aim): boolean {
  const e = env.m.targetEdge;
  if (e.proximity < 0.3) return true;
  return aim.dir.x * e.dirX + aim.dir.z * e.dirZ >= EDGE_DOT_MIN;
}

function canStrike(env: ActEnv, target: PlayerState, aim: Aim): boolean {
  if (!dashReady(env.me) || aim.dist > BOT_TARGETING.dashRange) return false;
  if (facingError(env.me, target) > DASH_ANGLE) return false;
  return edgeAllows(env, aim) && landingSafe(env, aim.dir, aim.dist);
}

function attack(env: ActEnv): PlayerInput {
  const { me, m, state } = env;
  const target = m.targetId === null ? null : state.players.find((p) => p.id === m.targetId) ?? null;
  if (target === null || !target.alive) return walkTo(env, m.goal, 0.5);
  const aim = aimAt(env, target);
  const close = aim.dist <= BOT_TARGETING.dashRange + 0.6;
  if (close && edgeAllows(env, aim)) {
    return inputOf(guarded(env, aim.dir), press(me.prevDash, canStrike(env, target, aim)), false);
  }
  return walkTo(env, m.goal, 0.4);
}

/**
 * 詰めるダッシュ (normal / hard): 逃げる標的へ、歩いて届かない間合い (BOT_CHASE.min〜max) からダッシュする。
 * 標的が自分から離れる速さが awaySpeed 以上で、先の着地点が水位 (予告中を含む) より上のときだけ。
 */
function chaseDash(env: ActEnv, base: PlayerInput): PlayerInput {
  const { me, m, state } = env;
  if (base.dash || m.level === 'easy' || !dashReady(me)) return base;
  const target = m.targetId === null ? null : state.players.find((p) => p.id === m.targetId) ?? null;
  if (target === null || !target.alive || target.inWater) return base;
  if (BOT_CHASE.humansOnly && target.isBot) return base;
  const aim = aimAt(env, target);
  if (aim.dist < BOT_CHASE.min || aim.dist > BOT_CHASE.max) return base;
  const away = (target.vx * (target.x - me.x) + target.vz * (target.z - me.z)) / Math.max(aim.dist, 1e-6);
  if (away < BOT_CHASE.awaySpeed || !landingSafe(env, aim.dir, aim.dist, BOT_CHASE.landAhead)) return base;
  return inputOf(guarded(env, aim.dir), press(me.prevDash, true), false);
}

/** サドンデスの山頂での取り合い: 3.2u 以内の敵にはダッシュする。 */
function suddenStrike(env: ActEnv, base: PlayerInput): PlayerInput {
  const { me, state } = env;
  if (!state.tide.suddenDeath || !dashReady(me)) return base;
  const foe = enemiesOf(state, me).filter((e) => Math.hypot(e.x - me.x, e.z - me.z) <= BOT_TARGETING.dashRange)
    .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
  if (foe === undefined) return base;
  const aim = aimAt(env, foe);
  if (!landingSafe(env, aim.dir, aim.dist)) return base;
  return inputOf(aim.dir, press(me.prevDash, true), false);
}

function preempt(env: ActEnv): PlayerInput {
  const { me, m, state } = env;
  const threat = m.targetId === null ? null : state.players.find((p) => p.id === m.targetId) ?? null;
  const reach = threat !== null && !threat.isBot ? BOT_BURST.humanThreatRange : BOT_BURST.preemptRange;
  const near = threat !== null && Math.hypot(threat.x - me.x, threat.z - me.z) <= reach;
  const burstOk = me.burstCd <= 0.05 && me.grounded && !me.inWater && me.action === 'idle';
  return inputOf(guarded(env, moveToward(me, m.goal ?? me, 0.3)), false, m.evadeKind === 'burst' && near && burstOk && !me.prevBurst);
}

function evade(env: ActEnv): PlayerInput {
  const { me, m } = env;
  const side = lateralOf(m);
  if (m.evadeKind === 'burst') {
    return inputOf({ x: 0, z: 0 }, false, me.action === 'idle' && me.burstCd <= 0.05 && !me.prevBurst);
  }
  if (m.evadeKind === 'dash') {
    const turned = rotate(side, m.aimError * 0.5);
    const dir = landingSafe(env, turned, Infinity) ? turned : { x: -turned.x, z: -turned.z };
    return inputOf(dir, press(me.prevDash, dashReady(me)), false);
  }
  return inputOf(guarded(env, side), false, false);
}

/** 相手の奥義の構えへの対応: hard は近ければダッシュで割り込む。それ以外は半径の外へ歩く。 */
function dodgeSuper(env: ActEnv): PlayerInput {
  const { me, m, state } = env;
  const winder = m.targetId === null ? null : state.players.find((p) => p.id === m.targetId) ?? null;
  if (winder === null || !winder.alive || winder.action !== 'superWindup') return walkTo(env, m.goal, 0.3);
  const d = Math.hypot(winder.x - me.x, winder.z - me.z);
  if (m.level === 'hard' && d <= BOT_DODGE_SUPER.interruptWithin) {
    const dir = unitOf(winder.x - me.x, winder.z - me.z);
    if (landingSafe(env, dir, d)) return inputOf(dir, press(me.prevDash, dashReady(me)), false);
  }
  return walkTo(env, m.goal, 0.3);
}

/** 奥義: 条件が満たされたら、ダッシュと爆ぜを同じステップで押す。 */
function superPress(env: ActEnv, base: PlayerInput): PlayerInput {
  const { me, m, state } = env;
  if (me.charge < CHARGE.max || me.prevDash || me.prevBurst) return base;
  if (!shouldSuper(me, enemiesOf(state, me), env.sampler, state.tide.level, m.level)) return base;
  return { moveX: 0, moveZ: 0, dash: true, burst: true };
}

/** 意図ごとの入力。 */
export function act(env: ActEnv): PlayerInput {
  const { m } = env;
  if (m.intent === 'escapeWater' || m.intent === 'evade') return actBase(env);
  return superPress(env, actBase(env));
}

function actBase(env: ActEnv): PlayerInput {
  const { m } = env;
  switch (m.intent) {
    case 'ember': return walkTo(env, m.goal, 0.2);
    case 'dodgeSuper': return dodgeSuper(env);
    case 'escapeWater': return escapeWater(env);
    case 'attack': return chaseDash(env, attack(env));
    case 'preempt': return preempt(env);
    case 'evade': return evade(env);
    case 'item': return walkTo(env, m.goal, 0.2);
    case 'position': return chaseDash(env, suddenStrike(env, walkTo(env, m.goal, 0.5)));
    default: return walkTo(env, m.goal, 0.5);
  }
}
