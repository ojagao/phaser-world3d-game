// Phaser のゲーム設定 (E-10)。
import Phaser from 'phaser';
import type { UrlParams } from '../shared/urlParams';
import { VIEW_H, VIEW_W } from '../config/world';

export function createGameConfig(params: UrlParams, backbuffer: number, scenes: readonly Phaser.Scene[]): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.WEBGL,                      // 非対応なら例外が出る。boot で捕まえて日本語の案内を DOM に出す
    parent: 'game',
    width: VIEW_W * backbuffer,
    height: VIEW_H * backbuffer,
    backgroundColor: '#05080f',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, mipmapFilter: 'LINEAR_MIPMAP_LINEAR', powerPreference: 'high-performance', preserveDrawingBuffer: params.e2e },
    input: { gamepad: false },               // パッドは navigator.getGamepads() を直接読む
    audio: { noAudio: true },                // 自前の AudioContext を使う
    // render.stencil は指定しない (既定の true のまま。false にすると深度バッファが 16bit になり z-fighting する)
    scene: [...scenes],
  };
}
