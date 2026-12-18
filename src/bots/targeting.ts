// 標的の価値 (A-12): 火力の低さ・水際への近さ・近さ − 自分の危険度。ひとり旅の補正と性格の重み。
import { BOT_JOURNEY, BOT_SNUFF, BOT_TARGETING } from '../config/bots';
import { clamp01 } from '../shared/math';
import type { PlayerState } from '../sim/types';
import type { EdgeInfo } from './memory';
import { dashReady, edgeOf, enemiesOf, probe } from './perception';
import type { Think } from './think';

export interface TargetScore {
  readonly enemy: PlayerState;
  readonly value: number;
  readonly dist: number;
  readonly edge: EdgeInfo;
}

const ENEMY_PROBE_RADIUS = [3] as const;
/** 現在の標的の価値がこの差以内なら乗り換えない。 */
const STICKY = 0.15;

function selfDanger(t: Think, selfEdge: EdgeInfo, enemies: readonly PlayerState[]): number {
  const threat = enemies.some((e) => dashReady(e) && Math.hypot(e.x - t.me.x, e.z - t.me.z) < 4) ? 0.2 : 0;
  return Math.max(selfEdge.proximity, 0.6 * (1 - t.me.flame / 100)) + threat;
}

/** 人間の標的を減らす補正 (ひとり旅の humanTargetMul / singleHunter / ラバーバンド)。 */
function humanAdjust(t: Think, e: PlayerState, value: number, dist: number, all: readonly PlayerState[]): number {
  if (e.isBot) return value;
  let v = value * t.ctx.humanTargetMul;
  if (t.ctx.singleHunter) {
    v *= BOT_JOURNEY.singleHunterMul;
    const closerCpu = all.some((p) => p.isBot && p.alive && p.id !== t.me.id && Math.hypot(p.x - e.x, p.z - e.z) < dist);
    if (closerCpu) v -= BOT_JOURNEY.singleHunterPenalty;
  }
  if (t.ctx.rubberBand) {
    const scores = t.ctx.matchScores;
    const top = Math.max(...scores);
    if (top - (scores[e.id] ?? 0) >= BOT_JOURNEY.rubberBandGap) v *= BOT_JOURNEY.rubberBandMul;
  }
  return v;
}

/** 吹き消し狙い: 火力の低い相手ほど加点 (強さで大きさが違う)。 */
function snuffBonus(t: Think, e: PlayerState): number {
  if (e.flame >= BOT_SNUFF.lowBelow) return 0;
  return BOT_SNUFF.bonus[t.memory.level] * (1 - e.flame / BOT_SNUFF.lowBelow);
}

function valueOf(t: Think, e: PlayerState, edge: EdgeInfo, dist: number, danger: number): number {
  const w = BOT_TARGETING;
  const dx = (e.x - t.me.x) / Math.max(dist, 1e-6);
  const dz = (e.z - t.me.z) / Math.max(dist, 1e-6);
  const dot = dx * edge.dirX + dz * edge.dirZ;
  const lowFlame = (1 - e.flame / 100) * t.style.weakPreferMul;
  const edgeTerm = (0.5 + 0.5 * dot) * edge.proximity;
  let v = lowFlame * w.wLowFlame + edgeTerm * w.wEdge + clamp01(1 - dist / 12) * w.wNear - danger * w.wDanger * t.style.safetyMul;
  if (t.style.avoidHealthy && e.flame >= 70) v -= 0.4;
  v += snuffBonus(t, e);
  if (e.inWater) v *= 0.5;
  return v * t.style.attackMul;
}

/** 長く被弾していない人間の標的 (動かない人、逃げ続ける人) への加点。 */
function idleSecOf(e: PlayerState, time: number): number {
  if (e.isBot) return 0;
  return Math.max(0, Math.min(e.sinceDamage, time) - BOT_TARGETING.idleSec);   // 未被弾 (Infinity) はラウンド開始からの秒で数える
}

function idleBonus(e: PlayerState, time: number): number {
  return Math.min(BOT_TARGETING.idleBonusMax, idleSecOf(e, time) * BOT_TARGETING.idleBonusPerSec);
}

/** 人間の標的が idleSec を超えて被弾していない (攻撃範囲の制限を外して仕掛ける)。 */
export function isIdleTarget(e: PlayerState, time: number): boolean {
  return idleSecOf(e, time) > 0;
}

/** 生きている敵すべての価値 (高い順)。標本は敵1体あたり8点。 */
export function scoreTargets(t: Think, selfEdge: EdgeInfo): readonly TargetScore[] {
  const enemies = enemiesOf(t.state, t.me);
  const danger = selfDanger(t, selfEdge, enemies);
  const level = t.state.tide.level;
  const all = t.state.players;
  const scored = enemies.map((e) => {
    const dist = Math.hypot(e.x - t.me.x, e.z - t.me.z);
    const edge = edgeOf(probe(t.sampler, e.x, e.z, ENEMY_PROBE_RADIUS, undefined, false), level);
    const reach = dist <= BOT_TARGETING.reachDist ? BOT_TARGETING.reachBonus : 0;
    const retaliate = t.me.lastHitBy === e.id && t.state.time - t.me.lastHitAt <= BOT_TARGETING.retaliateSec ? BOT_TARGETING.retaliateBonus : 0;
    const value = humanAdjust(t, e, valueOf(t, e, edge, dist, danger) + reach, dist, all) + retaliate + idleBonus(e, t.state.time);
    return { enemy: e, value, dist, edge };
  });
  return [...scored].sort((a, b) => b.value - a.value || a.enemy.id - b.enemy.id);
}

/** 現在の標的がほぼ最良なら乗り換えない。 */
export function pickTarget(scores: readonly TargetScore[], currentId: PlayerState['id'] | null): TargetScore | null {
  const best = scores[0];
  if (best === undefined) return null;
  const cur = scores.find((s) => s.enemy.id === currentId);
  return cur !== undefined && cur.value >= best.value - STICKY ? cur : best;
}
