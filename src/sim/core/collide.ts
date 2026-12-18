// 体の衝突 (step 7、B-1): プレイヤー同士、岩、外周。
import { DASH, MOVE } from '../../config/tuning';
import { ARENA_LIMIT, PLAYER_RADIUS } from '../../config/world';
import type { Circle, PlayerState, RoundState } from '../types';

/** 衝突の作業用の下書き (関数の中だけで書き換え、結果を新しい PlayerState にして返す。E-4 の例外 4)。 */
interface Draft { x: number; z: number; vx: number; vz: number }

const BODY = PLAYER_RADIUS * 2;

/** 近づく向きの速度成分を、反発係数 e で交換する (等質量)。 */
function separate(a: Draft, b: Draft): void {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const dist = Math.hypot(dx, dz);
  if (dist >= BODY) return;
  const nx = dist < 1e-9 ? 1 : dx / dist;
  const nz = dist < 1e-9 ? 0 : dz / dist;
  const push = (BODY - dist) / 2;
  a.x += nx * push; a.z += nz * push;
  b.x -= nx * push; b.z -= nz * push;
  const approach = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (approach >= 0) return;
  const j = ((1 + MOVE.contactRestitution) * approach) / 2;
  a.vx -= j * nx; a.vz -= j * nz;
  b.vx += j * nx; b.vz += j * nz;
}

function pushOutOfRock(d: Draft, rock: Circle): void {
  const dx = d.x - rock.x;
  const dz = d.z - rock.z;
  const dist = Math.hypot(dx, dz);
  const min = rock.r + PLAYER_RADIUS;
  if (dist >= min) return;
  const nx = dist < 1e-9 ? 1 : dx / dist;
  const nz = dist < 1e-9 ? 0 : dz / dist;
  d.x = rock.x + nx * min;
  d.z = rock.z + nz * min;
  const vn = d.vx * nx + d.vz * nz;
  if (vn >= 0) return;
  d.vx += (MOVE.rockBounce - 1) * vn * nx;
  d.vz += (MOVE.rockBounce - 1) * vn * nz;
}

function clampToArena(d: Draft): void {
  const r = Math.hypot(d.x, d.z);
  if (r <= ARENA_LIMIT) return;
  const nx = d.x / r;
  const nz = d.z / r;
  d.x = nx * ARENA_LIMIT;
  d.z = nz * ARENA_LIMIT;
  const vn = d.vx * nx + d.vz * nz;
  if (vn > 0) { d.vx -= vn * nx; d.vz -= vn * nz; }
}

/** 空中と地上 (高さの差が大きい) の組は重ならない。 */
function sameLevel(a: PlayerState, b: PlayerState): boolean {
  return Math.abs(a.lift - b.lift) < DASH.heightTolerance;
}

export function stepCollide(state: RoundState): RoundState {
  const living = state.players.filter((p) => p.alive);
  if (living.length === 0) return state;
  const drafts = new Map(living.map((p) => [p.id, { x: p.x, z: p.z, vx: p.vx, vz: p.vz }] as const));
  for (let i = 0; i < living.length; i++) {
    for (let j = i + 1; j < living.length; j++) {
      const a = living[i]!;
      const b = living[j]!;
      if (sameLevel(a, b)) separate(drafts.get(a.id)!, drafts.get(b.id)!);
    }
  }
  for (const d of drafts.values()) {
    for (const rock of state.island.rocks) pushOutOfRock(d, rock);
    clampToArena(d);
  }
  return { ...state, players: state.players.map((p) => ({ ...p, ...(drafts.get(p.id) ?? {}) })) };
}
