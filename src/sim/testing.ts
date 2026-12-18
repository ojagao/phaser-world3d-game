// テスト、sandbox、プローブ用の固定データ。本番コードからは import しない (E-2)。
import { DEFAULT_MODS, FLAME, GHOST, ITEM, TIDE } from '../config/tuning';
import { GRID, ISLAND_SIZE, TERRAIN_HEIGHT } from '../config/world';
import { clamp01 } from '../shared/math';
import { hash2 } from '../shared/rng';
import { heightAt } from './heightfield';
import { tideLevelAt } from './tideMath';
import type {
  BonfireState, Circle, IslandData, ParticipantSpec, PlayerId, PlayerRoundStats, PlayerState, RoundConfig, RoundState, Vec2,
} from './types';

export type TestIslandKind = 'cone' | 'flat' | 'ramp';

/** 円錐の裾の半径 (u)。 */
const CONE_RADIUS = 18;

function heightFn(kind: TestIslandKind, peak01: number, slopeDeg: number): (x: number, z: number) => number {
  if (kind === 'cone') return (x, z) => peak01 * clamp01(1 - Math.hypot(x, z) / CONE_RADIUS);
  if (kind === 'flat') return () => peak01;
  const slope = Math.tan((slopeDeg * Math.PI) / 180);
  return (x) => clamp01(0.5 + (x * slope) / TERRAIN_HEIGHT);   // x = 0 で 0.5、傾き slope
}

function ring(count: number, radius: number, phase = 0): Vec2[] {
  return Array.from({ length: count }, (_, i) => {
    const a = phase + (i / count) * Math.PI * 2;
    return { x: Math.cos(a) * radius, z: Math.sin(a) * radius };
  });
}

function buildHeights(fn: (x: number, z: number) => number): Float32Array {
  const heights = new Float32Array(GRID * GRID);
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const x = (c / (GRID - 1) - 0.5) * ISLAND_SIZE;
      const z = (r / (GRID - 1) - 0.5) * ISLAND_SIZE;
      heights[r * GRID + c] = fn(x, z);
    }
  }
  return heights;
}

/**
 * kind 'cone' (既定。peak01 = 山頂の高さ 0〜1、既定 0.9)、'flat' (全面 peak01、既定 0.5)、
 * 'ramp' (x = 0 で高さ 0.5、+x へ slopeDeg (既定 30°) で上る。範囲を超えた分は 0 / 1 で頭打ち)。
 */
export function makeTestIsland(opts: { readonly kind?: TestIslandKind; readonly peak01?: number; readonly slopeDeg?: number } = {}): IslandData {
  const kind = opts.kind ?? 'cone';
  const peak01 = opts.peak01 ?? (kind === 'flat' ? 0.5 : 0.9);
  const fn = heightFn(kind, peak01, opts.slopeDeg ?? 30);
  const rocks: Circle[] = ring(6, 14, 0.3).map((p) => ({ ...p, r: 0.8 }));
  const reeds: Vec2[] = Array.from({ length: 90 }, (_, i) => {
    const a = (i / 90) * Math.PI * 2;
    const rad = 17 + hash2(3, i, 1) * 2;
    return { x: Math.cos(a) * rad, z: Math.sin(a) * rad };
  });
  return {
    kind: 'twin',
    seed: 1,
    size: ISLAND_SIZE,
    maxHeight: TERRAIN_HEIGHT,
    cols: GRID,
    rows: GRID,
    heights: buildHeights(fn),
    center: { x: 0, z: 0 },
    summit: { x: 0, z: 0 },
    spawns: [{ x: -6, z: -6 }, { x: 6, z: -6 }, { x: -6, z: 6 }, { x: 6, z: 6 }],
    bonfires: ring(6, 11),
    rocks,
    reeds,
    poles: ring(4, 16, Math.PI / 4),
  };
}

const ZERO_STATS: PlayerRoundStats = {
  kos: 0, assists: 0, hitsDealt: 0, clashes: 0, waterEntries: 0, waterRecoveries: 0, damageTaken: 0, surviveTime: 0, embers: 0, snuffs: 0, supers: 0,
};

export function makeTestPlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  const base: PlayerState = {
    id: 0, team: 0, isBot: false, mods: DEFAULT_MODS, alive: true,
    x: 0, z: 0, y: 0, lift: 0, vx: 0, vz: 0, vy: 0, grounded: true, facing: 0,
    flame: FLAME.initial, charge: 0, action: 'idle', actionT: 0, dashDirX: 0, dashDirZ: -1,
    dashCd: 0, burstCd: 0, hitstunT: 0, bufferedDash: 0, bufferedBurst: 0,
    prevDash: false, prevBurst: false, inWater: false, drown: 0, waterSkipReady: false, fireworkDash: false,
    lastLandX: 0, lastLandZ: 0, lastHitBy: null, lastHitAt: -Infinity, lastGustBy: null, lastGustAt: -Infinity,
    gustImmune: 0, sinceDamage: Infinity, eliminatedAt: null, ghost: null, stats: ZERO_STATS,
  };
  return { ...base, ...overrides };
}

function makeParticipant(id: PlayerId): ParticipantSpec {
  return { id, team: id, isBot: id !== 0, botLevel: 'normal', botStyle: 'rusher', mods: DEFAULT_MODS };
}

/**
 * 既定は4人が円錐の島に立っている静的な状態。ids: [0, 2] で「1P と 3P だけ」の2人版
 * (players の添字と PlayerId の取り違えを見つけるため)。
 */
export function makeTestRound(
  overrides: Partial<RoundState> = {},
  opts: { readonly ids?: readonly PlayerId[] } = {},
): RoundState {
  const island = makeTestIsland();
  const ids = [...(opts.ids ?? [0, 1, 2, 3])].sort((a, b) => a - b) as PlayerId[];
  const participants = ids.map(makeParticipant);
  const config: RoundConfig = {
    seed: 1, roundIndex: 0, islandKind: island.kind, whim: 'none', tideInterval: TIDE.interval,
    participants, leaderIds: [], botGustInterval: GHOST.gustInterval,
  };
  const players = participants.map((spec) => {
    const spawn = island.spawns[spec.id] ?? island.center;
    const y = heightAt(island, spawn.x, spawn.z);
    return makeTestPlayer({
      id: spec.id, team: spec.team, isBot: spec.isBot, mods: spec.mods,
      x: spawn.x, z: spawn.z, y, lastLandX: spawn.x, lastLandZ: spawn.z,
    });
  });
  const level = tideLevelAt(0);
  const bonfires: BonfireState[] = island.bonfires.map((p, id) => ({ id, x: p.x, z: p.z, groundY: heightAt(island, p.x, p.z), lit: true }));
  const base: RoundState = {
    config, island, tick: 0, time: 0, phase: 'fight', players,
    tide: {
      stage: 0, level, fromLevel: level, toLevel: level, riseT: -1, nextRiseAt: TIDE.firstRise,
      warning: false, previewLevel: null, suddenDeath: false, suddenDeathAt: Infinity,
    },
    bonfires, items: [], meteors: [],
    // 火種は既定では出さない (既存の検証を乱さないため)。必要なテストが overrides で与える。
    embers: [], emberWarns: [], emberRng: 1, nextEmberAt: Infinity, nextBigWarnAt: Infinity, bigCount: 0,
    nextItemAt: ITEM.firstAt, nextMeteorAt: Infinity, nextEntityId: 1, rng: 1, endedAt: null, ranking: [],
  };
  return { ...base, ...overrides };
}
