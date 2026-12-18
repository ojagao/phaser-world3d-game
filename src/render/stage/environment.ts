// World3D の環境と画質 (C-2、C-4)。World3D を作った直後に initEnvironment、画質を変えるたびに applyQuality。
import type Phaser from 'phaser';
import type { QualityTier } from '../../contracts/render';
import { LIGHTS, NIGHT } from '../../config/palette';
import { QUALITY, WORLD_H, WORLD_W } from '../../config/world';

type World = Phaser.GameObjects.World3D;

/** 影の範囲 (島全体を 1 枚で覆う、u 四方) と強さ。 */
const SHADOW_SIZE = 56;
const SHADOW_STRENGTH = 0.6;

/** 描画先の大きさ (表示サイズ × 倍率)。 */
export function renderSize(tier: QualityTier): { readonly width: number; readonly height: number } {
  const scale = QUALITY[tier].renderScale;
  return { width: Math.round(WORLD_W * scale), height: Math.round(WORLD_H * scale) };
}

function applyShadows(world: World, tier: QualityTier): void {
  const map = QUALITY[tier].shadowMap;
  if (map <= 0) {
    world.clearShadows();
    return;
  }
  world.setShadows(SHADOW_SIZE, map, SHADOW_STRENGTH);
  world.shadowTarget = { x: 0, y: 0, z: 0 };
}

/**
 * 最初に環境光を下げる (G-4。既定の白のままではライトが見えない)。
 * 戻り値 = タイルドライトが使えたか。使えなければ maxLights を 12 にする (C-4 のフォールバック)。
 * allowTiledLights = false は非対応 GPU の再現用 (sandbox の ?tiled=0)。
 */
export function initEnvironment(world: World, tier: QualityTier, allowTiledLights = true): { readonly tiledLights: boolean } {
  world.camera.near = 1;
  world.setAmbientColor(NIGHT.ambient);
  world.setBackgroundColor(NIGHT.background);
  world.setDirectionalLight(NIGHT.moonDir.x, NIGHT.moonDir.y, NIGHT.moonDir.z, NIGHT.moonColor, NIGHT.moonIntensity);
  if (allowTiledLights) world.setTiledLights(LIGHTS.tiledLightsPerTile);
  const tiledLights = world.tiledLights;
  if (!tiledLights) world.maxLights = LIGHTS.fallbackMaxLights;
  world.setGlow(2, 1, QUALITY[tier].glowResolution);
  applyShadows(world, tier);
  return { tiledLights };
}

/** 画質を変える: resize → setDisplaySize → setGlow の順 (C-2)。 */
export function applyQuality(world: World, tier: QualityTier): void {
  const { width, height } = renderSize(tier);
  if (world.width !== width || world.height !== height) world.resize(width, height);
  world.setDisplaySize(WORLD_W, WORLD_H);
  world.setGlow(2, 1, QUALITY[tier].glowResolution);
  applyShadows(world, tier);
}
