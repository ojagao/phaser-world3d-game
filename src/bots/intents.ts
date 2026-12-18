// 意図の選択 (A-12 の優先順): 水から出る → 奥義の構えへの対応 → 退避 → 回避 (予測) → 回復 → 火種 → アイテム → 攻撃 → 位置取り。
// 回避 (反応) は evade.ts が毎ステップ判定する。
import { BOT_BURST, BOT_EMBER, BOT_INTENT, BOT_LOW_FLAME, BOT_PRESSURE, BOT_TARGETING } from '../config/bots';
import { clamp01 } from '../shared/math';
import { landAreaAbove } from '../sim/core';
import { drawFloat } from './memory';
import type { EdgeInfo } from './memory';
import {
  DIRS16, dangerLevel, distTo, edgeOf, enemiesOf, facingError, isWet, probe, retreatMargin, wetDistance,
} from './perception';
import type { Probe } from './perception';
import { rotate, unitOf } from './steering';
import { dodgeSuper, emberIntent, isGathering } from './embers';
import { isIdleTarget, pickTarget, scoreTargets } from './targeting';
import { choice } from './think';
import type { Choice, Think } from './think';
import type { PlayerState, Vec2 } from '../sim/types';

const SELF_RADII = [2, 4, 6] as const;
const ESCAPE_RADII = [1.5, 3, 5, 8] as const;
const WET_CAP = 8;
const PREEMPT_LOCK = 0.35;

/** もうすぐ (readySoonSec 以内に) ダッシュを撃てる相手。クールダウン明けの撃ち始めを先に見る。 */
function dashSoon(e: PlayerState): boolean {
  return e.alive && e.grounded && !e.inWater && e.action === 'idle' && e.dashCd <= BOT_INTENT.preempt.readySoonSec;
}

function selfProbe(t: Think): Probe {
  if (t.cache.selfProbe === null) t.cache.selfProbe = probe(t.sampler, t.me.x, t.me.z, SELF_RADII);
  return t.cache.selfProbe;
}

// ---- 水から出る ----

function escapeWater(t: Think): Choice {
  const { me } = t;
  const level = t.state.tide.level;
  const p = probe(t.sampler, me.x, me.z, ESCAPE_RADII, DIRS16, false);
  let best: { x: number; z: number; r: number; h: number } | null = null;
  for (const s of p.samples) {
    if (isWet(s.h, level)) continue;
    if (best === null || s.r < best.r - 1e-9 || (Math.abs(s.r - best.r) < 1e-9 && s.h > best.h)) best = { x: s.x, z: s.z, r: s.r, h: s.h };
  }
  const goal = best !== null ? { x: best.x, z: best.z } : { x: t.state.island.center.x, z: t.state.island.center.z };
  return choice('escapeWater', goal);
}

// ---- 退避 ----

function retreatCandidate(t: Think, p: Probe, level: number, condA: boolean): Vec2 | null {
  const cfg = BOT_INTENT.retreat;
  const eSelf = Math.min(wetDistance(p, t.me.x, t.me.z, level), WET_CAP);
  let best: { x: number; z: number; score: number } | null = null;
  for (const s of p.samples) {
    if (s.r > 4 || isWet(s.h, level + 0.15)) continue;
    const gain = Math.min(wetDistance(p, s.x, s.z, level), WET_CAP) - eSelf;
    const climb = s.h - p.h;
    const ok = gain >= cfg.minGain || (condA && climb >= 1.0);
    if (!ok) continue;
    const score = gain + 0.3 * climb;
    if (best === null || score > best.score) best = { x: s.x, z: s.z, score };
  }
  return best === null ? null : { x: best.x, z: best.z };
}

function retreat(t: Think, duel: boolean): Choice | null {
  if (t.state.tide.suddenDeath || duel) return null;
  const cfg = BOT_INTENT.retreat;
  const level = dangerLevel(t.state);
  const p = selfProbe(t);
  const condA = p.h < level + retreatMargin(t.state, level);
  const enemyNear = enemiesOf(t.state, t.me).some((e) => distTo(e, t.me) <= cfg.enemyDist);
  const condB = enemyNear && wetDistance(p, t.me.x, t.me.z, t.state.tide.level) <= cfg.edgeDist;
  if (!condA && !condB) return null;
  const goal = retreatCandidate(t, p, level, condA);
  return goal === null ? null : choice('retreat', goal);
}

// ---- 回避 (予測) ----

function preempt(t: Think): Choice | null {
  const duel = t.level.preemptRate > 0 && t.state.players.filter((p) => p.alive).length <= 2 ? BOT_PRESSURE.duelPreemptAdd : 0;   // よわいは予測回避をしない
  const rate = (t.level.preemptRate + duel) * t.style.evadeMul;
  if (rate <= 0) return null;
  const cfg = BOT_INTENT.preempt;
  const threat = enemiesOf(t.state, t.me).find((e) => dashSoon(e) && distTo(e, t.me) <= cfg.range && facingError(e, t.me) <= (cfg.facingDeg * Math.PI) / 180);
  if (threat === undefined) return null;
  if (drawFloat(t.box) >= rate) return null;
  const side: 1 | -1 = drawFloat(t.box) < 0.5 ? 1 : -1;
  const away = unitOf(t.me.x - threat.x, t.me.z - threat.z);
  const lateral = rotate(away, (side * Math.PI) / 2);
  const goal = { x: t.me.x + lateral.x * 3, z: t.me.z + lateral.z * 3 };
  const burstRate = threat.isBot ? BOT_BURST.preemptRate[t.memory.level] : BOT_BURST.humanThreatRate[t.memory.level];
  const evadeKind = drawFloat(t.box) < burstRate ? 'burst' : 'step';
  return choice('preempt', goal, { immediate: true, lockFor: PREEMPT_LOCK, evadeSide: side, evadeKind, targetId: threat.id });
}

// ---- 回復、アイテム ----

function heal(t: Think): Choice | null {
  const cfg = BOT_INTENT.heal;
  const stay = t.memory.intent === 'heal' ? cfg.healTo : cfg.flameBelow;   // 回復し始めたら healTo まで居座る
  if (t.me.flame >= stay) return null;
  if (enemiesOf(t.state, t.me).some((e) => distTo(e, t.me) < cfg.enemyClear)) return null;
  const level = dangerLevel(t.state);
  let best: Vec2 | null = null;
  let bestD: number = cfg.bonfireRange;
  for (const b of t.state.bonfires) {
    if (!b.lit || b.groundY < level + 0.3) continue;
    const d = distTo(b, t.me);
    if (d <= bestD) { bestD = d; best = { x: b.x, z: b.z }; }
  }
  return best === null ? null : choice('heal', best);
}

/** 火力が低いとき: 近くの かがり火 へ、なければ敵から遠く高い所へ退く。 */
function lowFlameRetreat(t: Think): Choice | null {
  const cfg = BOT_LOW_FLAME;
  if (t.me.flame >= cfg.flameBelow[t.memory.level]) return null;
  const foes = enemiesOf(t.state, t.me);
  const nearest = foes.reduce((m, e) => Math.min(m, distTo(e, t.me)), Infinity);
  if (nearest > cfg.enemyWatch) return null;
  const level = dangerLevel(t.state);
  let bonfire: Vec2 | null = null;
  let bestD: number = cfg.bonfireRange;
  for (const b of t.state.bonfires) {
    if (!b.lit || b.groundY < level + 0.3) continue;
    const d = distTo(b, t.me);
    if (d <= bestD && !foes.some((e) => distTo(e, b) < d)) { bestD = d; bonfire = { x: b.x, z: b.z }; }
  }
  if (bonfire !== null) return choice('heal', bonfire, { immediate: true });
  const p = selfProbe(t);
  let best: { x: number; z: number; score: number } | null = null;
  for (const s of p.samples) {
    if (s.r > cfg.retreatRadius || isWet(s.h, level + 0.5)) continue;
    const gap = foes.reduce((m, e) => Math.min(m, Math.hypot(e.x - s.x, e.z - s.z)), Infinity);
    const score = Math.min(gap, 12) + 0.2 * (s.h - p.h);
    if (best === null || score > best.score) best = { x: s.x, z: s.z, score };
  }
  return best === null ? null : choice('heal', { x: best.x, z: best.z }, { immediate: true });
}

function item(t: Think): Choice | null {
  const level = dangerLevel(t.state);
  let best: Vec2 | null = null;
  let bestD: number = BOT_INTENT.item.range;
  for (const it of t.state.items) {
    if (it.groundY < level + 0.5) continue;
    const d = distTo(it, t.me);
    if (d <= bestD) { bestD = d; best = { x: it.x, z: it.z }; }
  }
  return best === null ? null : choice('item', best);
}

// ---- 攻撃、位置取り ----

function attackGoal(target: PlayerState, edge: EdgeInfo): Vec2 {
  if (edge.proximity < 0.3) return { x: target.x, z: target.z };
  return { x: target.x - edge.dirX * 3, z: target.z - edge.dirZ * 3 };
}

/** 陸地が狭いほど 1 に近づく圧力 (0〜1)。 */
function pressureOf(t: Think): number {
  const area = landAreaAbove(t.state.island, t.state.tide.level);
  return clamp01((BOT_PRESSURE.zeroArea - area) / (BOT_PRESSURE.zeroArea - BOT_PRESSURE.fullArea));
}

function attack(t: Think, selfEdge: EdgeInfo): Choice | null {
  const scores = scoreTargets(t, selfEdge);
  const pick = pickTarget(scores, t.memory.targetId);
  if (pick === null) return null;
  const press = pressureOf(t);
  const inRange = t.style.attackRange === null || pick.dist <= t.style.attackRange || press >= BOT_PRESSURE.duelAt || isIdleTarget(pick.enemy, t.state.time);
  const wait = t.state.tide.stage === BOT_PRESSURE.waitStage && !t.state.tide.suddenDeath ? BOT_PRESSURE.waitMul : 1;
  const alive = t.state.players.filter((p) => p.alive).length;
  const duelMul = alive <= 2 ? BOT_PRESSURE.duelThresholdMul : 1;
  const gather = isGathering(t) && !isIdleTarget(pick.enemy, t.state.time) ? BOT_EMBER.gatherAttackMul : 1;
  const threshold = BOT_TARGETING.attackThreshold[t.memory.level] * wait * gather * (1 - BOT_PRESSURE.thresholdCut * press) * duelMul;
  if (pick.value + BOT_PRESSURE.valueBonus * press < threshold || !inRange) {
    return choice('position', null, { targetId: pick.enemy.id, targetEdge: { dirX: pick.edge.dirX, dirZ: pick.edge.dirZ, proximity: pick.edge.proximity } });
  }
  return choice('attack', attackGoal(pick.enemy, pick.edge), { targetId: pick.enemy.id, targetEdge: pick.edge });
}

function positionGoal(t: Think, targetId: PlayerState['id'] | null): Vec2 {
  const state = t.state;
  if (state.tide.suddenDeath) return { x: state.island.summit.x, z: state.island.summit.z };
  const level = dangerLevel(state);
  const p = selfProbe(t);
  const target = targetId === null ? null : state.players.find((q) => q.id === targetId) ?? null;
  const mid = (BOT_TARGETING.spacingMin + BOT_TARGETING.spacingMax) / 2;
  const scoreOf = (x: number, z: number, h: number, stay: number): number => {
    const wet = Math.min(wetDistance(p, x, z, level), WET_CAP);
    const spacing = target === null ? 0 : Math.abs(Math.hypot(x - target.x, z - target.z) - mid) * 0.25;
    return (h - level) * 0.4 * t.style.highGroundMul + wet * 0.5 - spacing + stay;
  };
  let best = { x: t.me.x, z: t.me.z, score: scoreOf(t.me.x, t.me.z, p.h, 0.4) };
  for (const s of p.samples) {
    if (s.r > 4) continue;
    const score = scoreOf(s.x, s.z, s.h, 0);
    if (score > best.score) best = { x: s.x, z: s.z, score };
  }
  return { x: best.x, z: best.z };
}

/** 優先順に最初に成立した意図を返す。 */
export function chooseIntent(t: Think): Choice {
  if (t.me.inWater) return escapeWater(t);
  const duel = pressureOf(t) >= BOT_PRESSURE.duelAt;   // 終盤の狭い陸地では、退避、回復、アイテムより取り合いを優先する
  const early = dodgeSuper(t) ?? retreat(t, duel) ?? preempt(t) ?? lowFlameRetreat(t) ?? (duel ? null : heal(t) ?? emberIntent(t) ?? item(t));
  if (early !== null) return early;
  const selfEdge = edgeOf(selfProbe(t), t.state.tide.level);
  const fight = attack(t, selfEdge);
  if (fight === null) return choice('position', positionGoal(t, null));
  if (fight.intent === 'attack') return fight;
  return { ...fight, goal: positionGoal(t, fight.targetId) };
}
