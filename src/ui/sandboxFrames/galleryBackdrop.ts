// 見本帳の背景: 3D の島の代わりに、空と島のようなものを粗く描き、その上にメニュー背景 (グラデーション + 周辺減光) を重ねる。
import type Phaser from 'phaser';
import { VIEW_H, VIEW_W } from '../../config/world';
import { makeMenuBackdrop } from '../widgets/menuBackdrop';

export function makeSampleScene(scene: Phaser.Scene, root: Phaser.GameObjects.Container, withBackdrop = true, moonX = 1130): void {
  const g = scene.add.graphics();
  g.fillGradientStyle(0x2a4a78, 0x2a4a78, 0x7d9fc0, 0x7d9fc0, 1, 1, 1, 1).fillRect(0, 0, VIEW_W, VIEW_H * 0.55);
  g.fillGradientStyle(0x2d6a8a, 0x2d6a8a, 0x1a3c58, 0x1a3c58, 1, 1, 1, 1).fillRect(0, VIEW_H * 0.55, VIEW_W, VIEW_H * 0.45);
  g.fillStyle(0xcdb78a, 1).fillEllipse(900, 480, 560, 110);
  g.fillStyle(0x5f8f4a, 1).fillEllipse(900, 462, 450, 80);
  g.fillStyle(0xff8a3c, 1).fillCircle(960, 438, 14);
  g.fillStyle(0xfff0c8, 0.9).fillCircle(moonX, moonX === 1130 ? 100 : 300, 40);
  root.add(g);
  if (withBackdrop) makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);
}
