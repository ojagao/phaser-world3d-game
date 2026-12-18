// アイテム (A-3-6、B-4): 出現、水没、取得。
import { FLAME, ITEM } from '../../config/tuning';
import { nextFloat } from '../../shared/rng';
import { heightAt } from '../heightfield';
import type { IslandData, ItemKind, ItemState, PlayerState, RoundState } from '../types';
import { EPS, withPatches } from './internal';
import type { Emit } from './internal';

/** 島の中心からこの半径の円の中から出現位置を引く。 */
const SPAWN_RADIUS = 20;
const SPAWN_TRIES = 24;
const MIN_ITEM_GAP = 3;
const ROCK_MARGIN = 0.8;
const RETRY_DELAY = 1;

function livingFlames(state: RoundState): readonly number[] {
  return state.players.filter((p) => p.alive).map((p) => p.flame);
}

/** 2個目以降の抽選。全員の火力が高いときは花火玉が増える (A-3-6)。 */
function rollKind(state: RoundState, value: number): ItemKind {
  const flames = livingFlames(state);
  const healthy = flames.length > 0 && flames.every((f) => f >= ITEM.allHealthyFlame);
  const oilRate = healthy ? ITEM.oilRateHealthy : ITEM.oilRate;
  return value < oilRate ? 'oil' : 'firework';
}

function isFree(island: IslandData, items: readonly ItemState[], x: number, z: number, level: number): boolean {
  if (heightAt(island, x, z) < level + ITEM.minAboveWater) return false;
  if (island.rocks.some((r) => Math.hypot(x - r.x, z - r.z) < r.r + ROCK_MARGIN)) return false;
  return items.every((i) => Math.hypot(x - i.x, z - i.z) >= MIN_ITEM_GAP);
}

interface Found { readonly x: number; readonly z: number; readonly rng: number }

function randomSpot(state: RoundState, rng: number): Found | null {
  const { island, items, tide } = state;
  let r = rng;
  for (let i = 0; i < SPAWN_TRIES; i++) {
    const [u, r1] = nextFloat(r);
    const [a, r2] = nextFloat(r1);
    r = r2;
    const rad = Math.sqrt(u) * SPAWN_RADIUS;
    const x = island.center.x + Math.cos(a * Math.PI * 2) * rad;
    const z = island.center.z + Math.sin(a * Math.PI * 2) * rad;
    if (isFree(island, items, x, z, tide.level)) return { x, z, rng: r };
  }
  return null;
}

function spawnSpot(state: RoundState, first: boolean): Found | null {
  const c = state.island.center;
  if (first && isFree(state.island, state.items, c.x, c.z, state.tide.level)) return { x: c.x, z: c.z, rng: state.rng };
  return randomSpot(state, state.rng);
}

function spawnItem(state: RoundState, emit: Emit): RoundState {
  const first = state.nextItemAt === ITEM.firstAt;
  const spot = spawnSpot(state, first);
  if (spot === null) return { ...state, nextItemAt: state.time + RETRY_DELAY };
  const [roll, rng] = nextFloat(spot.rng);
  const kind: ItemKind = first ? 'firework' : rollKind(state, roll);
  const groundY = heightAt(state.island, spot.x, spot.z);
  const item: ItemState = { id: state.nextEntityId, kind, x: spot.x, z: spot.z, groundY, age: 0 };
  emit({ type: 'itemSpawn', id: item.id, kind, x: item.x, y: groundY, z: item.z });
  return {
    ...state, items: [...state.items, item], nextEntityId: state.nextEntityId + 1, nextItemAt: state.time + ITEM.interval, rng,
  };
}

/** 年齢を進め、水没したものを消し、時刻が来たら出す。 */
export function stepItems(state: RoundState, dt: number, emit: Emit): RoundState {
  const kept: ItemState[] = [];
  for (const item of state.items) {
    if (item.groundY < state.tide.level) {
      emit({ type: 'itemLost', id: item.id, x: item.x, y: item.groundY, z: item.z });
    } else {
      kept.push({ ...item, age: item.age + dt });
    }
  }
  const aged: RoundState = { ...state, items: kept };
  if (state.time + EPS < state.nextItemAt) return aged;
  if (kept.length >= ITEM.maxActive) return { ...aged, nextItemAt: state.time + ITEM.interval };
  return spawnItem(aged, emit);
}

function wantsItem(p: PlayerState, item: ItemState): boolean {
  if (!p.alive) return false;
  if (item.kind === 'firework' && p.fireworkDash) return false;
  return Math.hypot(p.x - item.x, p.z - item.z) <= ITEM.pickupRadius;
}

function nearestTaker(players: readonly PlayerState[], item: ItemState): PlayerState | null {
  let best: PlayerState | null = null;
  let bestD = Infinity;
  for (const p of players) {
    if (!wantsItem(p, item)) continue;
    const d = Math.hypot(p.x - item.x, p.z - item.z);
    if (d < bestD - 1e-12) { best = p; bestD = d; }
  }
  return best;
}

/** 取得 (step 9)。拾った瞬間に効く。近い人が優先、同距離なら id の小さい方。 */
export function stepPickups(state: RoundState, emit: Emit): RoundState {
  if (state.items.length === 0) return state;
  const patches: [PlayerState['id'], Partial<PlayerState>][] = [];
  const remaining: ItemState[] = [];
  let players = state.players;
  for (const item of state.items) {
    const taker = nearestTaker(players, item);
    if (taker === null) { remaining.push(item); continue; }
    emit({ type: 'itemPickup', id: item.id, kind: item.kind, by: taker.id, x: item.x, y: item.groundY, z: item.z });
    const patch: Partial<PlayerState> = item.kind === 'oil'
      ? { flame: Math.min(FLAME.max, taker.flame + FLAME.oilGain) }
      : { fireworkDash: true };
    patches.push([taker.id, patch]);
    players = players.map((p) => (p.id === taker.id ? { ...p, ...patch } : p));
  }
  return { ...withPatches(state, patches), items: remaining };
}
