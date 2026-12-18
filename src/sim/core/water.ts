// 足場と水 (step 8、A-3-4): y、着地、入水と復帰、消灯タイマー、消灯 (KO と道連れの認定、ヒトダマ化)。
import { FLAME, GHOST, WATER } from '../../config/tuning';
import { WATER_SINK } from '../../config/world';
import { heightAt } from '../heightfield';
import type { PlayerId, PlayerState, RoundState } from '../types';
import { dropAllOnDeath } from './emberDrops';
import { footingY } from './ground';
import { EPS } from './internal';
import type { Emit } from './internal';
import { aliveTeamsOf } from './teams';

interface Ctx {
  readonly state: RoundState;
  readonly prev: readonly PlayerState[];
  readonly dt: number;
  readonly emit: Emit;
  /** 決着後は消灯タイマーを止める。 */
  readonly frozen: boolean;
}

function wasAirborne(ctx: Ctx, id: PlayerId): PlayerState | null {
  const before = ctx.prev.find((p) => p.id === id);
  return before !== undefined && !before.grounded ? before : null;
}

/** 入水 / 復帰 / 着地の判定とイベント。 */
function transition(p: PlayerState, ctx: Ctx): PlayerState {
  const level = ctx.state.tide.level;
  const inPos = heightAt(ctx.state.island, p.x, p.z) < level - WATER_SINK;
  if (inPos && !p.inWater && p.grounded) {
    ctx.emit({ type: 'splash', id: p.id, x: p.x, z: p.z, waterY: level });
    return { ...p, inWater: true, waterSkipReady: true, stats: { ...p.stats, waterEntries: p.stats.waterEntries + 1 } };
  }
  if (!inPos && p.inWater) {
    ctx.emit({ type: 'recover', id: p.id, x: p.x, z: p.z });
    return { ...p, inWater: false, stats: { ...p.stats, waterRecoveries: p.stats.waterRecoveries + 1 } };
  }
  const before = wasAirborne(ctx, p.id);
  if (before !== null && p.grounded && !p.inWater) {
    ctx.emit({ type: 'land', id: p.id, x: p.x, y: p.y, z: p.z, speed: Math.abs(before.vy) });
  }
  return p;
}

function settle(p: PlayerState, ctx: Ctx): PlayerState {
  const level = ctx.state.tide.level;
  const moved = transition(p, ctx);
  const y = footingY(ctx.state.island, moved.x, moved.z, level) + moved.lift;
  const onLand = !moved.inWater && moved.grounded;
  const drown = ctx.frozen
    ? moved.drown
    : moved.inWater ? moved.drown + WATER.drownRate * ctx.dt : Math.max(0, moved.drown - WATER.recoverRate * ctx.dt);
  return {
    ...moved,
    y,
    drown,
    ...(onLand ? { lastLandX: moved.x, lastLandZ: moved.z } : {}),
  };
}

/** KO の認定: 消灯の5秒以内に最後に当てた相手。 */
function koOf(p: PlayerState, time: number): PlayerId | null {
  return p.lastHitBy !== null && time - p.lastHitAt <= WATER.koWindow ? p.lastHitBy : null;
}

/** 道連れの認定: 突風の3秒以内に消灯、1ラウンド1回まで。 */
function assistOf(p: PlayerState, by: PlayerId | null, players: readonly PlayerState[], time: number): PlayerId | null {
  if (p.lastGustBy === null || time - p.lastGustAt > GHOST.assistWindow || p.lastGustBy === by) return null;
  const owner = players.find((q) => q.id === p.lastGustBy);
  return owner !== undefined && owner.ghost !== null && !owner.ghost.assisted ? owner.id : null;
}

function ghostOf(p: PlayerState, time: number): PlayerState {
  return {
    ...p, alive: false, vx: 0, vz: 0, vy: 0, lift: 0, grounded: true, action: 'idle', actionT: 0, hitstunT: 0,
    charge: 0, eliminatedAt: time, ghost: { x: p.x, z: p.z, vx: 0, vz: 0, gustCd: 0, assisted: false },
    stats: { ...p.stats, surviveTime: time },
  };
}

interface Death { readonly cause: 'water' | 'snuffed'; readonly id: PlayerId; readonly by: PlayerId | null; readonly assistBy: PlayerId | null; readonly landX: number; readonly landZ: number }

function credit(players: readonly PlayerState[], deaths: readonly Death[]): readonly PlayerState[] {
  return players.map((p) => {
    const kos = deaths.filter((d) => d.by === p.id).length;
    const snuffs = deaths.filter((d) => d.by === p.id && d.cause === 'snuffed').length;
    const assisted = deaths.some((d) => d.assistBy === p.id);
    if (kos === 0 && !assisted) return p;
    return {
      ...p,
      dashCd: kos > 0 ? 0 : p.dashCd,
      stats: { ...p.stats, kos: p.stats.kos + kos, snuffs: p.stats.snuffs + snuffs, assists: p.stats.assists + (assisted ? 1 : 0) },
      ghost: assisted && p.ghost !== null ? { ...p.ghost, assisted: true } : p.ghost,
    };
  });
}

/** 消灯する者: 消灯タイマーが切れた (押し出し) か、火力が 0 以下になった (吹き消し)。 */
function causeOf(p: PlayerState): 'water' | 'snuffed' | null {
  if (p.flame <= FLAME.min + EPS) return 'snuffed';
  return p.drown >= WATER.drownMax - EPS ? 'water' : null;
}

function extinguish(state: RoundState, emit: Emit): RoundState {
  const causes = state.players.map((p) => (p.alive ? causeOf(p) : null));
  const dying = state.players.filter((p, i) => causes[i] !== null);
  if (dying.length === 0) return state;
  const causeById = new Map(state.players.map((p, i) => [p.id, causes[i]] as const));
  const deaths: Death[] = dying.map((p) => {
    const by = koOf(p, state.time);
    return { id: p.id, by, assistBy: assistOf(p, by, state.players, state.time), landX: p.lastLandX, landZ: p.lastLandZ, cause: causeById.get(p.id) ?? 'water' };
  });
  const ids = new Set(dying.map((p) => p.id));
  const turned = state.players.map((p) => (ids.has(p.id) ? ghostOf(p, state.time) : p));
  const players = credit(turned, deaths);
  const dropped = dying.reduce((s, p) => dropAllOnDeath(s, p, emit), { ...state, players });
  const last = aliveTeamsOf(players).length <= 1;
  for (const p of dying) {
    const d = deaths.find((x) => x.id === p.id)!;
    emit({ type: 'extinguish', id: p.id, x: p.x, z: p.z, waterY: state.tide.level, by: d.by, assistBy: d.assistBy, landX: d.landX, landZ: d.landZ, last, cause: d.cause });
  }
  return dropped;
}

/** step 8。frozen = 決着後 (消灯タイマーを止める)。 */
export function stepWater(state: RoundState, prev: readonly PlayerState[], dt: number, emit: Emit, frozen: boolean): RoundState {
  const ctx: Ctx = { state, prev, dt, emit, frozen };
  const settled: RoundState = { ...state, players: state.players.map((p) => (p.alive ? settle(p, ctx) : p)) };
  return frozen ? settled : extinguish(settled, emit);
}
