// ラウンドの初期状態 (F-4)。
import { EMBER, FLAME, ITEM, METEOR, TIDE } from '../../config/tuning';
import { facingFromDir } from '../../shared/math';
import { seedRng } from '../../shared/rng';
import { heightAt } from '../heightfield';
import { tideLevelAt } from '../tideMath';
import { emberSeed, initialEmbers } from './embers';
import type { IslandData, ParticipantSpec, PlayerState, RoundConfig, RoundState, TideState } from '../types';

const ZERO_STATS: PlayerState['stats'] = {
  kos: 0, assists: 0, hitsDealt: 0, clashes: 0, waterEntries: 0, waterRecoveries: 0, damageTaken: 0, surviveTime: 0, embers: 0, snuffs: 0, supers: 0,
};

function initialPlayer(spec: ParticipantSpec, island: IslandData): PlayerState {
  const spawn = island.spawns[spec.id] ?? island.center;
  const toCenter = facingFromDir(island.center.x - spawn.x, island.center.z - spawn.z);
  const y = heightAt(island, spawn.x, spawn.z);
  return {
    id: spec.id, team: spec.team, isBot: spec.isBot, mods: spec.mods, alive: true,
    x: spawn.x, z: spawn.z, y, lift: 0, vx: 0, vz: 0, vy: 0, grounded: true,
    facing: Number.isFinite(toCenter) ? toCenter : 0,
    flame: FLAME.initial, charge: 0, action: 'idle', actionT: 0, dashDirX: 0, dashDirZ: -1,
    dashCd: 0, burstCd: 0, hitstunT: 0, bufferedDash: 0, bufferedBurst: 0,
    prevDash: false, prevBurst: false, inWater: false, drown: 0, waterSkipReady: false, fireworkDash: false,
    lastLandX: spawn.x, lastLandZ: spawn.z, lastHitBy: null, lastHitAt: -Infinity, lastGustBy: null, lastGustAt: -Infinity,
    gustImmune: 0, sinceDamage: Infinity, eliminatedAt: null, ghost: null, stats: ZERO_STATS,
  };
}

function initialTide(): TideState {
  const level = tideLevelAt(0);
  return {
    stage: 0, level, fromLevel: level, toLevel: level, riseT: -1, nextRiseAt: TIDE.firstRise,
    warning: false, previewLevel: null, suddenDeath: false, suddenDeathAt: Infinity,
  };
}

/** 参加者を id の昇順に、spawns[id] へ置く (spawns の並びは任意なので、席ごとに固定)。 */
export function createRound(config: RoundConfig, island: IslandData): RoundState {
  const placed = initialEmbers(island, emberSeed(config.seed, config.roundIndex));
  const players = [...config.participants].sort((a, b) => a.id - b.id).map((spec) => initialPlayer(spec, island));
  return {
    config, island, tick: 0, time: 0, phase: 'fight', players, tide: initialTide(),
    bonfires: island.bonfires.map((b, id) => ({ id, x: b.x, z: b.z, groundY: heightAt(island, b.x, b.z), lit: true })),
    items: [], meteors: [],
    embers: placed.embers, emberWarns: [], emberRng: placed.rng,
    nextEmberAt: EMBER.refillInterval, nextBigWarnAt: EMBER.bigFirstWarnAt, bigCount: 0,
    nextItemAt: ITEM.firstAt,
    nextMeteorAt: config.whim === 'meteor' ? METEOR.firstAt : Infinity,
    nextEntityId: placed.nextId,
    rng: seedRng(Math.imul(config.seed | 0, 31) + config.roundIndex),
    endedAt: null, ranking: [],
  };
}
