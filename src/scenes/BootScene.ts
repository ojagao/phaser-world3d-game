// 手続きテクスチャを作ってから GameScene を始める (E-10)。
import Phaser from 'phaser';
import { createStaticTextures } from '../textures';

export const BOOT_SCENE_KEY = 'boot';
export const GAME_SCENE_KEY = 'game';

export class BootScene extends Phaser.Scene {
  constructor() { super(BOOT_SCENE_KEY); }

  create(): void {
    createStaticTextures(this);
    this.scene.start(GAME_SCENE_KEY);
  }
}
