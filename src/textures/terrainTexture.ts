// tex-terrain (1024²): 島ごとに描き直す (C-5)。Canvas の上端 = 最小 z、左端 = 最小 x。
import type Phaser from 'phaser';
import { TEX } from '../config/assets';
import { TIDE } from '../config/tuning';
import { TERRAIN_HEIGHT } from '../config/world';
import { tideLevelAt } from '../sim/tideMath';
import type { IslandData } from '../sim/types';
import { paintTerrain } from './terrainPaint';

export const TERRAIN_TEXTURE_SIZE = 1024;

/** 各潮位 (段0〜) を島の最大高に対する 0〜1 にしたもの。 */
export function tideLevels01(): readonly number[] {
  return TIDE.levels.map((_, stage) => tideLevelAt(stage) / TERRAIN_HEIGHT);
}

/** pixels = 塗り済みの画素 (Worker が作ったもの)。省略はここで塗る (80〜100ms かかる)。 */
export function updateTerrainTexture(scene: Phaser.Scene, island: IslandData, pixels?: Uint8ClampedArray): void {
  const existing = scene.textures.exists(TEX.terrain) ? scene.textures.get(TEX.terrain) : null;
  const tex = (existing as Phaser.Textures.CanvasTexture | null) ?? scene.textures.createCanvas(TEX.terrain, TERRAIN_TEXTURE_SIZE, TERRAIN_TEXTURE_SIZE);
  if (tex === null) throw new Error(`テクスチャを作れませんでした: ${TEX.terrain}`);
  const data = pixels ?? paintTerrain(island, TERRAIN_TEXTURE_SIZE, tideLevels01());
  tex.context.putImageData(new ImageData(data as ImageDataArray, TERRAIN_TEXTURE_SIZE, TERRAIN_TEXTURE_SIZE), 0, 0);
  tex.refresh();
}
