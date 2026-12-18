// 統計テスト用の「人間の代役」。座席 0 を、150ms 遅れの情報で動かし、他の席は bot が動かす。
//  spam: 最寄りの敵へ歩き、3.3u 以内でダッシュするだけ (爆ぜも回避も使わない)。
//  dashBurst: spam に加えて、ダッシュが空いていないとき近くの敵へ短押しの爆ぜを出す。
//  flee: 最寄りの敵から離れる向きへ歩くだけ。崖と水は避け、ダッシュも爆ぜも押さない。
//  walk: ボタンを押さず、価値 ÷ (距離 + 2) が最大の火種へ歩くだけ。火種がなければ最寄りの敵へ歩く (改訂9: 序盤 16 秒の灯気を見る)。
//  typical: 平均的な人間。火種を拾い、近くの敵へダッシュし、灯気 100 で奥義 (ダッシュ + 爆ぜの同時押し)、ダッシュが空いていない近距離では爆ぜる (改訂10)。
//  idle: 何も押さない。
import { SIM_DT } from '../config/world';
import type { BotContext } from '../contracts/bots';
import { createRound, stepRound } from '../sim/core';
import { heightAt } from '../sim/heightfield';
import type { IslandData, PlayerId, PlayerInput, PlayerState, RoundConfig, RoundState } from '../sim/types';
import { DEFAULT_CONTEXT } from './autoplay';
import { decideBot } from './decide';
import { createBotMemory } from './memory';
import type { BotMemory } from './memory';
import { NEUTRAL } from './steering';

export type ProxyPolicy = 'spam' | 'dashBurst' | 'flee' | 'walk' | 'typical' | 'idle';

const DELAY_STEPS = 10;        // 約 167ms
const DASH_RANGE = 3.3;
const MAX_HEIGHT_DIFF = 0.8;
const SAFE_MARGIN = 0.9;
const SAFE_MARGIN_WARNING = 2.2;
const MAX_SECONDS = 130;
const BURST_RANGE = 2.4;
const FLEE_LOOK = 2.2;
const FLEE_STEP = 1.6;
const FLEE_DIRS = 16;
/** typical: 灯気 100 で奥義を撃つ距離、敵がこの距離より近ければ火種より敵を見る。 */
const SUPER_RANGE = 5;
const ENGAGE_RANGE = 4.5;

interface ProxyFlags { gust: boolean; wet: boolean }
export interface SeatResult {
  readonly final: RoundState;
  readonly duration: number;
  readonly outAt: number | null;
  readonly hitsTaken: number;
  /** 座席 0 が最初に被弾した時刻 (秒)。被弾なしなら null。 */
  readonly firstHitAt: number | null;
  readonly rank: number;
  /** 16 秒時点の座席 0 の灯気 (16 秒より前に決着したら最後の値)。 */
  readonly chargeAt16: number;
}

function toward(fromX: number, fromZ: number, x: number, z: number): { x: number; z: number; d: number } {
  const dx = x - fromX;
  const dz = z - fromZ;
  const d = Math.hypot(dx, dz) || 1;
  return { x: dx / d, z: dz / d, d };
}

function ghostInput(old: RoundState, me: RoundState['players'][number], flags: ProxyFlags): PlayerInput {
  const target = old.players.filter((p) => p.id !== 0 && p.alive).sort((a, b) => a.y - b.y)[0];
  if (target === undefined) return NEUTRAL;
  const v = toward(me.x, me.z, target.x, target.z);
  flags.gust = !flags.gust;
  return { moveX: v.d > 1.2 ? v.x : 0, moveZ: v.d > 1.2 ? v.z : 0, dash: false, burst: v.d < 2.4 && flags.gust };
}

type Enemy = PlayerState | undefined;

function nearestEnemy(old: RoundState, me: PlayerState): Enemy {
  return old.players.filter((p) => p.id !== me.id && p.alive)
    .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
}

function marginOf(state: RoundState): number {
  return state.tide.warning ? SAFE_MARGIN_WARNING : SAFE_MARGIN;
}

/** 足元が危ないとき: 先の地面がいちばん高い向きへ登る。 */
function climbInput(state: RoundState, me: PlayerState): PlayerInput {
  let best = { x: 0, z: 0, h: -Infinity };
  for (let k = 0; k < FLEE_DIRS; k++) {
    const a = (k / FLEE_DIRS) * Math.PI * 2;
    const x = Math.cos(a);
    const z = Math.sin(a);
    const h = heightAt(state.island, me.x + x * FLEE_LOOK, me.z + z * FLEE_LOOK);
    if (h > best.h) best = { x, z, h };
  }
  return { moveX: best.x, moveZ: best.z, dash: false, burst: false };
}

/** 逃げるだけ: 最寄りの敵から離れる向きのうち、先の地面が水位より十分高い向きへ歩く。敵が遠ければ山頂へ戻る。 */
function fleeInput(old: RoundState, state: RoundState, me: PlayerState): PlayerInput {
  const summit = state.island.summit;
  const enemy = nearestEnemy(old, me);
  const toSummit = toward(me.x, me.z, summit.x, summit.z);
  if (enemy === undefined) return NEUTRAL;
  const away = toward(enemy.x, enemy.z, me.x, me.z);
  if (me.inWater) return { moveX: toSummit.x, moveZ: toSummit.z, dash: false, burst: false };
  const need = Math.max(state.tide.level, state.tide.previewLevel ?? state.tide.level) + marginOf(state);
  const calm = away.d > 7;
  const foes = old.players.filter((p) => p.id !== me.id && p.alive);
  if (me.y < need) return climbInput(state, me);
  let best: { x: number; z: number; score: number } | null = null;
  for (let k = 0; k < FLEE_DIRS; k++) {
    const a = (k / FLEE_DIRS) * Math.PI * 2;
    const dir = { x: Math.cos(a), z: Math.sin(a) };
    const ahead = heightAt(state.island, me.x + dir.x * FLEE_LOOK, me.z + dir.z * FLEE_LOOK);
    if (ahead < need) continue;
    const px = me.x + dir.x * FLEE_STEP;
    const pz = me.z + dir.z * FLEE_STEP;
    const gap = foes.reduce((m, f) => Math.min(m, Math.hypot(f.x - px, f.z - pz)), Infinity);
    const score = Math.min(gap, 9) + (calm ? 1.5 : 0.4) * (dir.x * toSummit.x + dir.z * toSummit.z)
      + 0.15 * Math.max(-2, Math.min(2, ahead - me.y));
    if (best === null || score > best.score) best = { x: dir.x, z: dir.z, score };
  }
  if (calm && toSummit.d < 2) return NEUTRAL;
  const dir = best ?? toSummit;
  return { moveX: dir.x, moveZ: dir.z, dash: false, burst: false };
}

/** 歩くだけ: 価値 ÷ (距離 + 2) が最大の、水に沈まない火種へ歩く。 */
function walkInput(old: RoundState, state: RoundState, me: PlayerState): PlayerInput {
  const need = Math.max(state.tide.level, state.tide.previewLevel ?? state.tide.level) + SAFE_MARGIN;
  let best: { x: number; z: number; score: number } | null = null;
  for (const e of old.embers) {
    if (e.groundY < need) continue;
    const score = e.value / (Math.hypot(e.x - me.x, e.z - me.z) + 2);
    if (best === null || score > best.score) best = { x: e.x, z: e.z, score };
  }
  const goal = best ?? nearestEnemy(old, me);
  if (goal === undefined) return NEUTRAL;
  const v = toward(me.x, me.z, goal.x, goal.z);
  return { moveX: v.d > 0.3 ? v.x : 0, moveZ: v.d > 0.3 ? v.z : 0, dash: false, burst: false };
}

/** 平均的な人間: 近い敵にはダッシュ (近距離で空いていなければ爆ぜ)、灯気 100 なら奥義、遠ければ火種へ歩く。 */
function typicalInput(old: RoundState, state: RoundState, me: PlayerState): PlayerInput {
  const enemy = nearestEnemy(old, me);
  const dist = enemy === undefined ? 99 : Math.hypot(enemy.x - me.x, enemy.z - me.z);
  const summit = toward(me.x, me.z, state.island.summit.x, state.island.summit.z);
  if (enemy === undefined) return { moveX: summit.x, moveZ: summit.z, dash: false, burst: false };
  const idle = me.action === 'idle' && me.grounded && !me.prevDash && !me.prevBurst;
  if (me.charge >= 100 && dist <= SUPER_RANGE && idle) return { moveX: 0, moveZ: 0, dash: true, burst: true };
  const danger = me.y - state.tide.level < marginOf(state);
  if (danger && dist > 2.5) return { moveX: summit.x, moveZ: summit.z, dash: false, burst: false };
  if (dist > ENGAGE_RANGE && me.charge < 100) {
    const gather = walkInput(old, state, me);
    if (gather.moveX !== 0 || gather.moveZ !== 0) return gather;
  }
  const v = toward(me.x, me.z, enemy.x, enemy.z);
  const dash = dist < DASH_RANGE && me.dashCd <= 0 && Math.abs(enemy.y - me.y) < MAX_HEIGHT_DIFF && !me.prevDash;
  const burst = !dash && me.dashCd > 0 && dist < BURST_RANGE && me.burstCd <= 0 && !me.prevBurst;
  return { moveX: v.x, moveZ: v.z, dash, burst };
}

function spamInput(hist: readonly RoundState[], state: RoundState, flags: ProxyFlags, policy: ProxyPolicy): PlayerInput {
  const me = state.players[0];
  const old = hist[Math.max(0, hist.length - DELAY_STEPS)];
  if (me === undefined || old === undefined) return NEUTRAL;
  if (policy === 'idle') return NEUTRAL;
  if (!me.alive) return policy === 'flee' ? NEUTRAL : ghostInput(old, me, flags);
  if (policy === 'flee') return fleeInput(old, state, me);
  if (policy === 'walk') {
    const home = toward(me.x, me.z, state.island.summit.x, state.island.summit.z);
    return me.inWater ? { moveX: home.x, moveZ: home.z, dash: false, burst: false } : walkInput(old, state, me);
  }
  const summit = state.island.summit;
  if (me.inWater) {
    const v = toward(me.x, me.z, summit.x, summit.z);
    flags.wet = !flags.wet;
    return { moveX: v.x, moveZ: v.z, dash: flags.wet, burst: false };
  }
  if (policy === 'typical') return typicalInput(old, state, me);
  const enemy = nearestEnemy(old, me);
  const dist = enemy === undefined ? 99 : Math.hypot(enemy.x - me.x, enemy.z - me.z);
  const danger = me.y - state.tide.level < marginOf(state);
  if (enemy === undefined || (danger && dist > 2.5)) {
    const v = toward(me.x, me.z, summit.x, summit.z);
    return { moveX: v.x, moveZ: v.z, dash: false, burst: false };
  }
  const v = toward(me.x, me.z, enemy.x, enemy.z);
  const dash = dist < DASH_RANGE && me.dashCd <= 0 && Math.abs(enemy.y - me.y) < MAX_HEIGHT_DIFF && !me.prevDash;
  const burst = policy === 'dashBurst' && !dash && me.dashCd > 0 && dist < BURST_RANGE && me.burstCd <= 0 && !me.prevBurst;
  return { moveX: v.x, moveZ: v.z, dash, burst };
}

/** 座席 0 を代役 (policy) にして 1 ラウンド回す。 */
export function runProxySeat(config: RoundConfig, island: IslandData, policy: ProxyPolicy, ctx: BotContext = DEFAULT_CONTEXT): SeatResult {
  let state = createRound(config, island);
  let memories = new Map<PlayerId, BotMemory>(
    config.participants.filter((p) => p.id !== 0).map((p) => [p.id, createBotMemory(p.id, p.botLevel, p.botStyle, config.seed + config.roundIndex * 977)]),
  );
  const hist: RoundState[] = [];
  const flags: ProxyFlags = { gust: false, wet: false };
  let outAt: number | null = null;
  let hitsTaken = 0;
  let chargeAt16 = 0;
  let firstHitAt: number | null = null;
  while (state.phase === 'fight' && state.time < MAX_SECONDS) {
    const inputs: PlayerInput[] = [NEUTRAL, NEUTRAL, NEUTRAL, NEUTRAL];
    const next = new Map<PlayerId, BotMemory>();
    for (const [id, mem] of memories) {
      const r = decideBot(mem, state, SIM_DT, ctx);
      inputs[id] = r.input;
      next.set(id, r.memory);
    }
    memories = next;
    hist.push(state);
    if (hist.length > DELAY_STEPS + 2) hist.shift();
    inputs[0] = spamInput(hist, state, flags, policy);
    const step = stepRound(state, inputs, SIM_DT);
    for (const e of step.events) {
      if ((e.type === 'dashHit' || e.type === 'burstHit' || e.type === 'superHit') && e.victim === 0) {
        hitsTaken += 1;
        firstHitAt ??= step.state.time;
      }
      if (e.type === 'extinguish' && e.id === 0) outAt = step.state.time;
    }
    state = step.state;
    if (state.time <= 16 + SIM_DT / 2) chargeAt16 = state.players[0]?.charge ?? 0;
  }
  return { final: state, chargeAt16, duration: state.endedAt ?? state.time, outAt, hitsTaken, firstHitAt, rank: state.ranking.findIndex((g) => g.includes(0)) + 1 };
}

/** 座席 0 を連打の代役にして 1 ラウンド回す。 */
export function runSpamSeat(config: RoundConfig, island: IslandData, ctx: BotContext = DEFAULT_CONTEXT): SeatResult {
  return runProxySeat(config, island, 'spam', ctx);
}

/** 座席 0 を平均的な人間 (火種を拾い、ダッシュで攻め、灯気 100 で奥義) にして 1 ラウンド回す。 */
export function runTypicalSeat(config: RoundConfig, island: IslandData, ctx: BotContext = DEFAULT_CONTEXT): SeatResult {
  return runProxySeat(config, island, 'typical', ctx);
}
