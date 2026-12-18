// bot の判断 (純関数)。0.1秒ごとに意図を決め、反応遅延の後に実行する。
import { BOT_FOG, BOT_LEVELS, BOT_STYLES, BOT_THINK_INTERVAL } from '../config/bots';
import type { BotContext } from '../contracts/bots';
import { getPlayer } from '../sim/players';
import type { PlayerInput, PlayerState, RoundState } from '../sim/types';
import { act } from './act';
import { observeDashes, startEvade } from './evade';
import { chooseIntent } from './intents';
import { decideGhost } from './ghostBot';
import { drawFloat, drawGauss } from './memory';
import type { BotIntent, BotMemory, RngBox } from './memory';
import { createSampler } from './perception';
import type { Sampler } from './perception';
import { NEUTRAL } from './steering';
import type { Choice, Think } from './think';

/** 判断ミスの強さ: 思考ごとの確率 = mistakeRate × この値。ミス中はうろうろする。 */
const MISTAKE_SCALE = 0.3;
const MISTAKE_SEC = 0.3;
const MISTAKE_RADIUS = 3;
const AIM_SIGMA_LIMIT = 3;
const URGENT: ReadonlySet<BotIntent> = new Set(['escapeWater', 'dodgeSuper', 'retreat', 'preempt', 'evade']);
const SELF_RELEASING: ReadonlySet<BotIntent> = new Set(['evade', 'preempt']);

function tickTimers(m: BotMemory, dt: number): BotMemory {
  return {
    ...m,
    thinkIn: m.thinkIn - dt,
    pendingIn: m.pendingIn - dt,
    mistakeFor: Math.max(0, m.mistakeFor - dt),
    lockFor: Math.max(0, m.lockFor - dt),
    evadeIn: m.evadeIn === null ? null : m.evadeIn - dt,
  };
}

function reactionSec(m: BotMemory, fog: boolean): number {
  return (BOT_LEVELS[m.level].reactionMs + (fog ? BOT_FOG.reactionExtraMs : 0)) / 1000;
}

function newAimError(m: BotMemory, box: RngBox, fog: boolean): number {
  const sigma = (BOT_LEVELS[m.level].aimSigmaDeg * (fog ? BOT_FOG.aimSigmaMul : 1) * Math.PI) / 180;
  const g = Math.max(-AIM_SIGMA_LIMIT, Math.min(AIM_SIGMA_LIMIT, drawGauss(box)));
  return g * sigma;
}

function adopt(m: BotMemory, c: Choice): BotMemory {
  return {
    ...m,
    intent: c.intent, goal: c.goal, pendingIntent: null, pendingGoal: null, pendingIn: 0,
    targetId: c.targetId, targetEdge: c.targetEdge,
    lockFor: c.lockFor > 0 ? c.lockFor : m.lockFor,
    evadeSide: c.intent === 'preempt' ? c.evadeSide : m.evadeSide,
    evadeKind: c.intent === 'preempt' ? c.evadeKind : m.evadeKind,
  };
}

function schedule(m: BotMemory, c: Choice, fog: boolean): BotMemory {
  const immediate = c.immediate || c.lockFor > 0 || SELF_RELEASING.has(m.intent);
  if (immediate || m.intent === c.intent) return adopt(m, c);
  const keep = m.pendingIntent === c.intent;
  return {
    ...m, targetId: c.targetId, targetEdge: c.targetEdge,
    pendingIntent: c.intent, pendingGoal: c.goal, pendingIn: keep ? m.pendingIn : reactionSec(m, fog),
  };
}

function startMistake(m: BotMemory, me: PlayerState, box: RngBox): BotMemory {
  const a = drawFloat(box) * Math.PI * 2;
  const goal = { x: me.x + Math.cos(a) * MISTAKE_RADIUS, z: me.z + Math.sin(a) * MISTAKE_RADIUS };
  return { ...m, intent: 'position', goal, pendingIntent: null, pendingGoal: null, pendingIn: 0, mistakeFor: MISTAKE_SEC, thinkIn: m.thinkIn + MISTAKE_SEC };
}

function think(m: BotMemory, state: RoundState, me: PlayerState, ctx: BotContext, sampler: Sampler, box: RngBox, fog: boolean): BotMemory {
  const base: BotMemory = { ...m, thinkIn: m.thinkIn + BOT_THINK_INTERVAL, aimError: newAimError(m, box, fog) };
  if (base.lockFor > 0 && !me.inWater) return base;
  const t: Think = {
    memory: base, state, me, ctx, sampler, box, fog,
    level: BOT_LEVELS[m.level], style: BOT_STYLES[m.style], cache: { selfProbe: null },
  };
  const picked = chooseIntent(t);
  if (!URGENT.has(picked.intent) && drawFloat(box) < BOT_LEVELS[m.level].mistakeRate * MISTAKE_SCALE) return startMistake(base, me, box);
  return schedule(base, picked, fog);
}

function promote(m: BotMemory): BotMemory {
  if (m.pendingIntent === null || m.pendingIn > 0) return m;
  return { ...m, intent: m.pendingIntent, goal: m.pendingGoal, pendingIntent: null, pendingGoal: null, pendingIn: 0 };
}

type Decision = { readonly input: PlayerInput; readonly memory: BotMemory };

function living(m: BotMemory, state: RoundState, me: PlayerState, dt: number, ctx: BotContext, box: RngBox, sampler: Sampler): Decision {
  const fog = state.config.whim === 'fog';
  let next = observeDashes(tickTimers(m, dt), state, me, box);
  if (next.evadeIn !== null && next.evadeIn <= 0) next = startEvade(next, state, me);
  if (next.thinkIn <= 0 && next.mistakeFor <= 0) next = think(next, state, me, ctx, sampler, box, fog);
  else if (next.thinkIn <= 0) next = { ...next, thinkIn: next.thinkIn + BOT_THINK_INTERVAL };
  next = promote(next);
  const input = act({ m: next, state, me, sampler, ctx });
  return { input, memory: { ...next, rng: box.state } };
}

/** 1ステップの判断。sim の状態は書き換えない。 */
export function decideBot(memory: BotMemory, state: RoundState, dt: number, ctx: BotContext): Decision {
  const me = getPlayer(state, memory.id);
  if (me === null) return { input: NEUTRAL, memory };
  const box: RngBox = { state: memory.rng };
  const sampler = createSampler(state.island);
  if (!me.alive) return decideGhost(memory, state, me, dt, ctx, box, sampler);
  if (state.phase === 'ended') return { input: NEUTRAL, memory: { ...tickTimers(memory, dt), rng: box.state } };
  return living(memory, state, me, dt, ctx, box, sampler);
}
