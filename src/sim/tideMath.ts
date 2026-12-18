// 潮位の純関数。sim-core、bots、render、textures、hudModel が使う。
import { TIDE } from '../config/tuning';
import { TERRAIN_HEIGHT } from '../config/world';
import { clamp, clamp01, lerp, smoothstep } from '../shared/math';
import type { TideState } from './types';

const LAST_STAGE = TIDE.levels.length - 1;

/** 段 0〜5 の水位 (ワールド y)。範囲外は端の段。 */
export function tideLevelAt(stage: number): number {
  const s = clamp(Math.trunc(stage), 0, LAST_STAGE);
  return (TIDE.levels[s] ?? 0) * TERRAIN_HEIGHT;
}

/** 次に上がる水位。最後の段の後とサドンデス中は null。 */
export function nextTideLevel(tide: TideState): number | null {
  if (tide.suddenDeath || tide.stage >= LAST_STAGE) return null;
  return tideLevelAt(tide.stage + 1);
}

/** 描画用の水位。夜明けの補間 (dawn01 0〜1) で最低潮位まで下げる (最低潮位以下ならそのまま)。sim は変えない。 */
export function dawnWaterLevel(level: number, dawn01: number): number {
  return lerp(level, Math.min(level, tideLevelAt(0)), smoothstep(0, 1, clamp01(dawn01)));
}
