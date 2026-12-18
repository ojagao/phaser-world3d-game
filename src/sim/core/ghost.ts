// ヒトダマ (step 10、A-3-8): 移動と突風。
import { GHOST } from '../../config/tuning';
import { ARENA_LIMIT } from '../../config/world';
import { applyRecords } from './hits';
import { inputFor, moveVector, unit } from './internal';
import type { Emit, HitRecord } from './internal';
import { isInvulnerable, isTeammate } from './knock';
import type { GhostState, PlayerInput, PlayerState, RoundState } from '../types';

function glide(g: GhostState, input: PlayerInput, dt: number): GhostState {
  const v = moveVector(input);
  const tx = v.x * GHOST.speed;
  const tz = v.z * GHOST.speed;
  const dx = tx - g.vx;
  const dz = tz - g.vz;
  const len = Math.hypot(dx, dz);
  const step = GHOST.accel * dt;
  const vx = len <= step ? tx : g.vx + (dx / len) * step;
  const vz = len <= step ? tz : g.vz + (dz / len) * step;
  let x = g.x + vx * dt;
  let z = g.z + vz * dt;
  const r = Math.hypot(x, z);
  if (r > ARENA_LIMIT) { x = (x / r) * ARENA_LIMIT; z = (z / r) * ARENA_LIMIT; }
  return { ...g, x, z, vx, vz, gustCd: Math.max(0, g.gustCd - dt) };
}

function gustInterval(p: PlayerState, botInterval: number): number {
  return p.isBot ? botInterval : GHOST.gustInterval;
}

interface Gust { readonly record: readonly HitRecord[]; readonly pushed: readonly PlayerState['id'][] }

/** ghost の突風が効く相手 (チームメイト、突風無効中、すでに今回押された者を除く)。 */
function gustAt(ghost: PlayerState, g: GhostState, state: RoundState, already: ReadonlySet<PlayerState['id']>, emit: Emit): Gust {
  const victims = state.players.filter((v) => v.alive && !isInvulnerable(v) && !isTeammate(ghost, v) && v.gustImmune <= 0 && !already.has(v.id)
    && Math.hypot(v.x - g.x, v.z - g.z) <= GHOST.gustRadius);
  emit({ type: 'gust', id: ghost.id, x: g.x, z: g.z, radius: GHOST.gustRadius, hits: victims.length });
  const record = victims.map((v): HitRecord => {
    const dir = unit(v.x - g.x, v.z - g.z, { x: 0, z: -1 });
    return {
      victim: v.id, credit: null, vx: dir.x * GHOST.gustPush, vz: dir.z * GHOST.gustPush, up: 0,
      damage: 0, stun: GHOST.GUST_STUN, fixed: true, gustBy: ghost.id,
    };
  });
  return { record, pushed: victims.map((v) => v.id) };
}

/** step 10。gusts = false なら移動だけ (決着後)。 */
export function stepGhosts(state: RoundState, inputs: readonly PlayerInput[], dt: number, emit: Emit, gusts: boolean): RoundState {
  if (!state.players.some((p) => !p.alive && p.ghost !== null)) return state;
  const records: HitRecord[] = [];
  const pushed = new Set<PlayerState['id']>();
  const moved = state.players.map((p) => {
    if (p.alive || p.ghost === null) return p;
    const input = inputFor(inputs, p.id);
    const g = glide(p.ghost, input, dt);
    const pressed = (input.dash && !p.prevDash) || (input.burst && !p.prevBurst);
    const base: PlayerState = { ...p, x: g.x, z: g.z, prevDash: input.dash, prevBurst: input.burst };
    if (!gusts || !pressed || g.gustCd > 0) return { ...base, ghost: g };
    const gust = gustAt(p, g, state, pushed, emit);
    records.push(...gust.record);
    gust.pushed.forEach((id) => pushed.add(id));
    return { ...base, ghost: { ...g, gustCd: gustInterval(p, state.config.botGustInterval) } };
  });
  return applyRecords({ ...state, players: moved }, records, emit);
}
