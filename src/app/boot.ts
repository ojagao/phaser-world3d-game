// 起動 (E-10)。エラーの記録を始め、Phaser を作る。WebGL が使えなければ日本語の案内を DOM に出す。
import Phaser from 'phaser';
import { UI_TEXT } from '../config/text';
import { BootScene } from '../scenes/BootScene';
import { GameScene } from '../scenes/GameScene';
import { backbufferScale } from '../shared/backbuffer';
import type { UrlParams } from '../shared/urlParams';
import { createGameConfig } from './gameConfig';
import { installErrorTrap } from './errorTrap';

function showMessage(text: string): void {
  const host = document.getElementById('game') ?? document.body;
  const el = document.createElement('p');
  el.textContent = text;
  el.style.cssText = 'color:#f4ead8;font:20px sans-serif;text-align:center;margin-top:40vh';
  host.replaceChildren(el);
}

export function startGame(params: UrlParams): void {
  const trap = installErrorTrap();
  try {
    const fixed = params.e2e || params.sandbox !== null || params.probe;
    const scale = params.scale ?? backbufferScale(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1, fixed);
    const config = createGameConfig(params, scale, [new BootScene(), new GameScene(params, trap, scale, fixed || params.scale !== null)]);
    new Phaser.Game(config);
  } catch (error) {
    console.error('ゲームを起動できませんでした:', error);
    showMessage(UI_TEXT.noWebGL);
  }
}
