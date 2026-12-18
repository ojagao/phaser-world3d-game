// 火種と奥義 (改訂9 1-7): 火種の取り方、相手の奥義の構えへの対応、自分の奥義を出すかの判断。
import { BOT_DODGE_SUPER, BOT_EMBER, BOT_SUPER } from '../config/bots';
import { CHARGE, SUPER, TIDE } from '../config/tuning';
import type { PlayerState, Vec2 } from '../sim/types';
import { DIRS8, dangerLevel, distTo, enemiesOf, isWet, probe, wetDistance } from './perception';
import type { Sampler } from './perception';
import { unitOf } from './steering';
import { choice } from './think';
import type { Choice, Think } from './think';

/** 最初の潮が上がる前 (火種あつめ)。 */
export function isGathering(t: Think): boolean {
  return t.state.time < TIDE.firstRise;
}

interface Goal { readonly pos: Vec2; readonly score: number; readonly big: boolean; readonly warn: boolean }

function bestEmber(t: Think): Goal | null {
  const level = dangerLevel(t.state);
  const maxDist = BOT_EMBER.maxDist[t.memory.level];
  const wantWarn = (BOT_EMBER.warnLevels as readonly string[]).includes(t.memory.level);
  let best: Goal | null = null;
  const consider = (pos: Vec2, value: number, big: boolean, warn: boolean): void => {
    const d = distTo(pos, t.me);
    if (d > maxDist) return;
    const score = value / (d + BOT_EMBER.distBias);
    if (best === null || score > best.score) best = { pos, score, big, warn };
  };
  for (const e of t.state.embers) {
    if (e.groundY < level + 0.5) continue;
    if (e.ttl !== null && e.ttl - e.age < distTo(e, t.me) / 7) continue;   // 着く前に消える落とし火種
    consider({ x: e.x, z: e.z }, e.value, e.big, false);
  }
  if (wantWarn) {
    for (const w of t.state.emberWarns) {
      if (w.groundY < level + 0.5) continue;
      consider({ x: w.x, z: w.z }, 50, true, true);
    }
  }
  return best;
}

/** 動かずに被弾もしていない人間 (放っておくと最初の被弾が遅れる)。 */
function isStandingHuman(e: PlayerState): boolean {
  return !e.isBot && Math.hypot(e.vx, e.vz) < BOT_EMBER.standingSpeed && e.sinceDamage > BOT_EMBER.standingSec;
}

/** 火種を拾いに行く。敵が enemyNear 以内にいるとき (攻撃を優先)、灯気が満ちているときは null。 */
export function emberIntent(t: Think): Choice | null {
  if (t.me.charge >= BOT_EMBER.stopAtCharge) return null;
  const foeNear = enemiesOf(t.state, t.me).some((e) => distTo(e, t.me) <= BOT_EMBER.enemyNear);
  if (foeNear || enemiesOf(t.state, t.me).some(isStandingHuman)) return null;   // 立ち止まった人間 (無操作) は集めるより先に狙う
  const goal = bestEmber(t);
  if (goal === null) return null;
  if (!isGathering(t) && goal.score < BOT_EMBER.minScore[t.memory.level]) return null;
  if (goal.warn && t.memory.style === 'camper') {
    const d = distTo(goal.pos, t.me);
    if (d <= BOT_EMBER.camperWait) return choice('position', null);
  }
  return choice('ember', goal.pos);
}

// ---- 相手の奥義の構え ----

function winderOf(t: Think): PlayerState | undefined {
  const r = SUPER.radius + BOT_DODGE_SUPER.margin + 2;
  return enemiesOf(t.state, t.me)
    .filter((e) => e.action === 'superWindup' && distTo(e, t.me) <= r)
    .sort((a, b) => distTo(a, t.me) - distTo(b, t.me))[0];
}

/** 相手が奥義を構えているとき: easy は何もしない。normal は半径の外へ逃げる。hard は近ければ割り込み、遠ければ逃げる。 */
export function dodgeSuper(t: Think): Choice | null {
  if (t.memory.level === 'easy') return null;
  const w = winderOf(t);
  if (w === undefined) return null;
  const d = distTo(w, t.me);
  const interrupt = t.memory.level === 'hard' && d <= BOT_DODGE_SUPER.interruptWithin;
  if (d >= SUPER.radius + BOT_DODGE_SUPER.margin && !interrupt) return null;
  const away = unitOf(t.me.x - w.x, t.me.z - w.z);
  const flee = { x: w.x + away.x * (SUPER.radius + BOT_DODGE_SUPER.margin + 1.5), z: w.z + away.z * (SUPER.radius + BOT_DODGE_SUPER.margin + 1.5) };
  return choice('dodgeSuper', interrupt ? { x: w.x, z: w.z } : flee, { immediate: true, lockFor: BOT_DODGE_SUPER.lock, targetId: w.id });
}

// ---- 自分の奥義 ----

function nearEdge(sampler: Sampler, e: PlayerState, level: number, within: number): boolean {
  const p = probe(sampler, e.x, e.z, BOT_SUPER.edgeProbeRadii, DIRS8, false);
  return p.samples.some((s) => isWet(s.h, level)) && wetDistance(p, e.x, e.z, level) <= within;
}

/** 灯気 100 で、強さごとの条件を満たすとき true。dash と burst を同時に押す。 */
export function shouldSuper(me: PlayerState, foes: readonly PlayerState[], sampler: Sampler, level: number, botLevel: 'easy' | 'normal' | 'hard'): boolean {
  if (me.charge < CHARGE.max || !me.grounded || me.inWater || me.action !== 'idle') return false;
  const spec = BOT_SUPER[botLevel];
  const inRange = foes.filter((e) => distTo(e, me) <= spec.range);
  if (inRange.length >= spec.minFoes) return true;
  if (spec.edgeWithin <= 0) return false;
  return foes.some((e) => distTo(e, me) <= spec.range && nearEdge(sampler, e, level, spec.edgeWithin));
}
