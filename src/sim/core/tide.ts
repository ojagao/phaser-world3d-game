// 潮 (A-3-3、B-4): 警告 → 上昇 → 5段 → サドンデス。
import { TIDE } from '../../config/tuning';
import { TERRAIN_HEIGHT } from '../../config/world';
import { easeInOutSine, lerp } from '../../shared/math';
import { tideLevelAt } from '../tideMath';
import type { RoundState, TideState } from '../types';
import { EPS } from './internal';
import type { Emit } from './internal';

const LAST_STAGE = TIDE.levels.length - 1;

function advanceSuddenDeath(tide: TideState, dt: number): TideState {
  const cap = TIDE.suddenMaxFactor * TERRAIN_HEIGHT;
  return { ...tide, level: Math.min(tide.level + TIDE.suddenRate * TERRAIN_HEIGHT * dt, cap) };
}

function advanceRise(tide: TideState, dt: number): TideState {
  const riseT = tide.riseT + dt;
  if (riseT >= TIDE.riseDuration - EPS) {
    return { ...tide, stage: tide.stage + 1, level: tide.toLevel, riseT: -1, previewLevel: null };
  }
  const level = lerp(tide.fromLevel, tide.toLevel, easeInOutSine(riseT / TIDE.riseDuration));
  return { ...tide, riseT, level };
}

function startRise(tide: TideState, interval: number, emit: Emit): TideState {
  const toLevel = tideLevelAt(tide.stage + 1);
  emit({ type: 'tideRise', stage: tide.stage + 1, toLevel });
  const last = tide.stage + 1 >= LAST_STAGE;
  return {
    ...tide,
    warning: false,
    riseT: 0,
    fromLevel: tide.level,
    toLevel,
    previewLevel: toLevel,
    nextRiseAt: last ? Infinity : tide.nextRiseAt + interval,
    suddenDeathAt: last ? tide.nextRiseAt + TIDE.riseDuration + TIDE.suddenDelay : tide.suddenDeathAt,
  };
}

function startWarning(tide: TideState, emit: Emit): TideState {
  const toLevel = tideLevelAt(tide.stage + 1);
  emit({ type: 'tideWarning', stage: tide.stage + 1, toLevel });
  return { ...tide, warning: true, previewLevel: toLevel };
}

/** 1ステップ分の潮。time は state.time (このステップの終わりの時刻)。 */
export function stepTide(state: RoundState, dt: number, emit: Emit): TideState {
  const tide = state.tide;
  const time = state.time;
  if (tide.suddenDeath) return advanceSuddenDeath(tide, dt);
  if (tide.riseT >= 0) return advanceRise(tide, dt);
  if (time + EPS >= tide.suddenDeathAt) {
    emit({ type: 'suddenDeath' });
    return { ...tide, suddenDeath: true, warning: false, previewLevel: null };
  }
  if (tide.nextRiseAt === Infinity) return tide;
  let next = tide;
  if (!next.warning && time + EPS >= tide.nextRiseAt - TIDE.warning) next = startWarning(next, emit);
  if (time + EPS >= tide.nextRiseAt) next = startRise(next, state.config.tideInterval, emit);
  return next;
}

/** 水没したかがり火を消す。消えたものは戻らない。 */
export function submergeBonfires(state: RoundState, emit: Emit): RoundState {
  if (!state.bonfires.some((b) => b.lit && b.groundY < state.tide.level)) return state;
  const bonfires = state.bonfires.map((b) => {
    if (!b.lit || b.groundY >= state.tide.level) return b;
    emit({ type: 'bonfireOut', id: b.id, x: b.x, y: b.groundY, z: b.z });
    return { ...b, lit: false };
  });
  return { ...state, bonfires };
}
