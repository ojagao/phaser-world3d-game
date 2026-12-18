// 手続きテクスチャの入口 (F-10)。外部ファイルは一切読まず、Canvas 2D だけで描く。
import type Phaser from 'phaser';
import { createAtlasTexture } from './atlas';
import { createSkyTextures } from './sky';
import { createUiTextures } from './ui';
import { createVignetteTexture } from './vignette';
import { createWaterPreviewTexture, createWaterTexture } from './water';

/** tex-atlas (全フレーム登録)、tex-water、tex-sky-night / fog / dawn、tex-vignette、ui-* (UI 用)。既にあれば何もしない。 */
export function createStaticTextures(scene: Phaser.Scene): void {
  createAtlasTexture(scene);
  createWaterTexture(scene);
  createWaterPreviewTexture(scene);
  createSkyTextures(scene);
  createVignetteTexture(scene);
  createUiTextures(scene);
}

export { updateTerrainTexture } from './terrainTexture';
