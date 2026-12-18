// 火種 (改訂9 1-3): 初期配置、補充、大火種の予告と出現、水没、取得。
import { CHARGE, EMBER, ITEM } from '../../config/tuning';
import { seedRng } from '../../shared/rng';
import { nextTideLevel, tideLevelAt } from '../tideMath';
import type { EmberState, EmberWarnState, IslandData, PlayerState, RoundState } from '../types';
import { findSpot, highestStandable, occupied } from './emberPlace';
import type { PlaceRules, Spot } from './emberPlace';
import { EPS, withPatches } from './internal';
import type { Emit } from './internal';

/** 火種専用の乱数の種。items と流星の乱数列とは独立。 */
export function emberSeed(seed: number, roundIndex: number): number {
  return seedRng(Math.imul(seed | 0, 17) + roundIndex * 7919 + 12345);
}

const smallOf = (id: number, s: Spot, value: number): EmberState =>
  ({ id, x: s.x, z: s.z, groundY: s.groundY, value, big: false, age: 0, ttl: null });

/** 開始時の火種 (潮 0 段の水位 + 0.6u 以上の陸地、全員の開始位置から 3u 以上、互いに 2.5u 以上)。 */
export function initialEmbers(island: IslandData, rng: number): { readonly embers: readonly EmberState[]; readonly rng: number; readonly nextId: number } {
  const rules: PlaceRules = { minY: tideLevelAt(0) + EMBER.minAboveWater, gap: EMBER.minGap, avoid: island.spawns, avoidDist: EMBER.minSpawnDist };
  const embers: EmberState[] = [];
  let r = rng;
  let misses = 0;
  while (embers.length < EMBER.initialCount && misses < EMBER.initialCount * 4) {
    const found = findSpot(island, embers, rules, r);
    r = found.rng;
    if (found.spot === null) { misses++; continue; }
    embers.push(smallOf(embers.length + 1, found.spot, EMBER.smallValue));
  }
  return { embers, rng: r, nextId: embers.length + 1 };
}

/** 予告水位: 現在の水位、上昇中・警告中の次の水位、出現までに上がる次の段の水位のうち最も高いもの。 */
function warnLevel(state: RoundState, appearAt: number): number {
  const t = state.tide;
  const next = nextTideLevel(t);
  const rising = next !== null && t.nextRiseAt <= appearAt ? next : 0;
  return Math.max(t.level, t.previewLevel ?? 0, rising);
}

function bigSpot(state: RoundState): { readonly spot: Spot; readonly rng: number } {
  if (state.bigCount === 0) return { spot: highestStandable(state.island), rng: state.emberRng };
  const appearAt = state.time + EMBER.bigWarn;
  const rules: PlaceRules = { minY: warnLevel(state, appearAt) + EMBER.bigAboveWater, gap: 0, avoid: [], avoidDist: 0 };
  const found = findSpot(state.island, occupied(state.embers, state.emberWarns), rules, state.emberRng);
  return { spot: found.spot ?? highestStandable(state.island), rng: found.rng };
}

function warnBig(state: RoundState, emit: Emit): RoundState {
  const { spot, rng } = bigSpot(state);
  const warn: EmberWarnState = { id: state.nextEntityId, x: spot.x, z: spot.z, groundY: spot.groundY, t: 0 };
  emit({ type: 'emberWarn', id: warn.id, x: warn.x, y: warn.groundY, z: warn.z });
  const bigCount = state.bigCount + 1;
  return {
    ...state, emberWarns: [...state.emberWarns, warn], emberRng: rng, nextEntityId: state.nextEntityId + 1, bigCount,
    nextBigWarnAt: EMBER.bigFirstWarnAt + EMBER.bigInterval * bigCount,
  };
}

/** 予告を進め、時間が来たものを大火種にする。サドンデスに入ったら予告は消える。 */
function stepWarns(state: RoundState, dt: number, emit: Emit): RoundState {
  if (state.emberWarns.length === 0) return state;
  if (state.tide.suddenDeath) return { ...state, emberWarns: [] };
  const warns: EmberWarnState[] = [];
  const born: EmberState[] = [];
  for (const w of state.emberWarns) {
    const t = w.t + dt;
    if (t < EMBER.bigWarn - EPS) { warns.push({ ...w, t }); continue; }
    born.push({ id: w.id, x: w.x, z: w.z, groundY: w.groundY, value: EMBER.bigValue, big: true, age: 0, ttl: null });
    emit({ type: 'emberSpawn', id: w.id, x: w.x, y: w.groundY, z: w.z, big: true });
  }
  return { ...state, emberWarns: warns, embers: [...state.embers, ...born] };
}

/** 年齢を進め、期限切れを消し、水没したものを消す (emberLost)。 */
function ageEmbers(state: RoundState, dt: number, emit: Emit): RoundState {
  const kept: EmberState[] = [];
  for (const e of state.embers) {
    if (e.groundY < state.tide.level) {
      emit({ type: 'emberLost', id: e.id, x: e.x, y: e.groundY, z: e.z });
      continue;
    }
    const age = e.age + dt;
    if (e.ttl !== null && age >= e.ttl - EPS) continue;
    kept.push({ ...e, age });
  }
  return { ...state, embers: kept };
}

function refill(state: RoundState, emit: Emit): RoundState {
  if (state.time + EPS < state.nextEmberAt) return state;
  const small = state.embers.filter((e) => !e.big && e.ttl === null).length;
  if (small >= EMBER.maxSmall) return { ...state, nextEmberAt: state.time + EMBER.refillInterval };
  const level = Math.max(state.tide.level, state.tide.previewLevel ?? 0);
  const rules: PlaceRules = { minY: level + EMBER.minAboveWater, gap: EMBER.minGap, avoid: [], avoidDist: 0 };
  const found = findSpot(state.island, occupied(state.embers, state.emberWarns), rules, state.emberRng);
  if (found.spot === null) return { ...state, emberRng: found.rng, nextEmberAt: state.time + EMBER.retryDelay };
  const ember = smallOf(state.nextEntityId, found.spot, EMBER.smallValue);
  emit({ type: 'emberSpawn', id: ember.id, x: ember.x, y: ember.groundY, z: ember.z, big: false });
  return {
    ...state, embers: [...state.embers, ember], emberRng: found.rng, nextEntityId: state.nextEntityId + 1,
    nextEmberAt: state.time + EMBER.refillInterval,
  };
}

/** 環境のステップ: 予告 → 年齢と水没 → 大火種の予告 → 小火種の補充。 */
export function stepEmbers(state: RoundState, dt: number, emit: Emit): RoundState {
  const aged = ageEmbers(stepWarns(state, dt, emit), dt, emit);
  if (aged.tide.suddenDeath) return { ...aged, nextBigWarnAt: Infinity };
  const warned = aged.time + EPS >= aged.nextBigWarnAt ? warnBig(aged, emit) : aged;
  return refill(warned, emit);
}

// ---- 取得 ----

function wantsEmber(p: PlayerState, e: EmberState): boolean {
  if (!p.alive || p.charge >= CHARGE.max) return false;
  if (e.ttl !== null && e.age < EMBER.dropGrace) return false;
  return Math.hypot(p.x - e.x, p.z - e.z) <= ITEM.pickupRadius;
}

function nearestTaker(players: readonly PlayerState[], e: EmberState): PlayerState | null {
  let best: PlayerState | null = null;
  let bestD = Infinity;
  for (const p of players) {
    if (!wantsEmber(p, e)) continue;
    const d = Math.hypot(p.x - e.x, p.z - e.z);
    if (d < bestD - 1e-12) { best = p; bestD = d; }
  }
  return best;
}

/** 取得 (step 9)。近い人が優先、同距離なら id の小さい方。 */
export function stepEmberPickups(state: RoundState, emit: Emit): RoundState {
  if (state.embers.length === 0) return state;
  const patches: [PlayerState['id'], Partial<PlayerState>][] = [];
  const remaining: EmberState[] = [];
  let players = state.players;
  for (const e of state.embers) {
    const taker = nearestTaker(players, e);
    if (taker === null) { remaining.push(e); continue; }
    const charge = Math.min(CHARGE.max, taker.charge + e.value);
    emit({ type: 'emberPickup', id: e.id, by: taker.id, value: e.value, big: e.big, x: e.x, y: e.groundY, z: e.z, charge });
    const patch: Partial<PlayerState> = { charge, stats: { ...taker.stats, embers: taker.stats.embers + 1 } };
    patches.push([taker.id, patch]);
    players = players.map((p) => (p.id === taker.id ? { ...p, ...patch } : p));
  }
  return { ...withPatches(state, patches), embers: remaining };
}

