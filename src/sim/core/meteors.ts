// 流星 (A-3-7、B-4): 予告 → 着弾。流星の夜だけ。
import { METEOR } from '../../config/tuning';
import { WATER_SINK } from '../../config/world';
import { nextFloat } from '../../shared/rng';
import { heightAt } from '../heightfield';
import type { MeteorState, PlayerState, RoundState } from '../types';
import { landAreaAbove, landAreaOutside } from './ground';
import { EPS } from './internal';
import type { Attack, Emit, ExplosionAttack } from './internal';

export interface MeteorStepResult { readonly state: RoundState; readonly attacks: readonly Attack[] }

/** 標的になる生存者。首位が生きていればその中から、いなければ生存者全員から。 */
function pickTarget(state: RoundState, rng: number): { readonly target: PlayerState; readonly rng: number } | null {
  const alive = state.players.filter((p) => p.alive);
  if (alive.length === 0) return null;
  const leaders = alive.filter((p) => state.config.leaderIds.includes(p.id));
  const pool = leaders.length > 0 ? leaders : alive;
  const [v, next] = nextFloat(rng);
  return { target: pool[Math.min(pool.length - 1, Math.floor(v * pool.length))] ?? alive[0]!, rng: next };
}

interface Landing { readonly x: number; readonly z: number; readonly rng: number }

/** 標的の周り (半径3u 以内) から、逃げ場が残る落下点を最大 retries 回試す。 */
function findLanding(state: RoundState, target: PlayerState, radius: number, rng: number): Landing | null {
  let r = rng;
  for (let i = 0; i < METEOR.retries; i++) {
    const [u, r1] = nextFloat(r);
    const [a, r2] = nextFloat(r1);
    r = r2;
    const rad = Math.sqrt(u) * METEOR.targetJitter;
    const x = target.x + Math.cos(a * Math.PI * 2) * rad;
    const z = target.z + Math.sin(a * Math.PI * 2) * rad;
    const left = landAreaOutside(state.island, state.tide.level + METEOR.escapeAboveWater, { x, z, r: radius });
    if (left >= METEOR.escapeArea) return { x, z, rng: r };
  }
  return null;
}

function spawnMeteor(state: RoundState, emit: Emit): RoundState {
  const next = state.time + METEOR.interval;
  const radius = landAreaAbove(state.island, state.tide.level) < METEOR.narrowArea ? METEOR.narrow.radius : METEOR.normal.radius;
  const picked = pickTarget(state, state.rng);
  if (picked === null) return { ...state, nextMeteorAt: next };
  const landing = findLanding(state, picked.target, radius, picked.rng);
  if (landing === null) return { ...state, nextMeteorAt: next, rng: picked.rng };
  const groundY = heightAt(state.island, landing.x, landing.z);
  const meteor: MeteorState = { id: state.nextEntityId, x: landing.x, z: landing.z, groundY, t: 0, radius };
  emit({ type: 'meteorWarn', id: meteor.id, x: meteor.x, y: groundY, z: meteor.z, radius });
  return {
    ...state, meteors: [...state.meteors, meteor], nextEntityId: state.nextEntityId + 1, nextMeteorAt: next, rng: landing.rng,
  };
}

function explosionOf(m: MeteorState, level: number): ExplosionAttack {
  const spec = m.radius < METEOR.normal.radius ? METEOR.narrow : METEOR.normal;
  const y = Math.max(m.groundY, level);
  return {
    kind: 'explosion', source: 'meteor', by: null, x: m.x, y, z: m.z, dirX: 0, dirZ: -1, radius: m.radius,
    inWater: m.groundY < level - WATER_SINK,
    knockback: spec.knockback, lift: spec.lift, flameDamage: spec.flameDamage, hitstun: spec.hitstun,
  };
}

/** 予告の進行と着弾 (爆発は「このステップの攻撃」として返す)、新しい流星の出現。 */
export function stepMeteors(state: RoundState, dt: number, emit: Emit): MeteorStepResult {
  const attacks: Attack[] = [];
  const flying: MeteorState[] = [];
  for (const m of state.meteors) {
    const t = m.t + dt;
    if (t + EPS >= METEOR.warn) attacks.push(explosionOf(m, state.tide.level));
    else flying.push({ ...m, t });
  }
  let next: RoundState = { ...state, meteors: flying };
  if (next.nextMeteorAt !== Infinity && state.time + EPS >= next.nextMeteorAt) {
    next = state.tide.suddenDeath ? { ...next, nextMeteorAt: Infinity } : spawnMeteor(next, emit);
  }
  return { state: next, attacks };
}
