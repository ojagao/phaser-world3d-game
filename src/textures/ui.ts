// UI 用の手続きテクスチャの入口 (REV9 2-4)。createStaticTextures から呼ばれる。
import type Phaser from 'phaser';
import { createKeycapTextures } from './uiKeycaps';
import { createLanternTextures } from './uiLanterns';
import { createMarkTextures } from './uiMarks';
import { createShadeTextures } from './uiShade';

export function createUiTextures(scene: Phaser.Scene): void {
  createKeycapTextures(scene);
  createLanternTextures(scene);
  createMarkTextures(scene);
  createShadeTextures(scene);
}

export { UI_TEX, UI_SLICE } from './uiKeys';
