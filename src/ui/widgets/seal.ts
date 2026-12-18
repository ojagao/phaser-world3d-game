// 朱の落款 (角印)。小さな四角い朱の印に 1 文字。題の右肩に 1 つだけ置く飾り。
//   makeSeal(scene, root, x, y, '灯', { size: 44 });   // (x, y) は印の中心
//   makeSeal(scene, root, x, y, '勝', { size: 56, rotation: -0.06 });
import type Phaser from 'phaser';
import { COLOR, FONT, css } from '../theme';
import { UI_TEX } from './textureKeys';

export interface SealOptions {
  /** 一辺 (px)。文字は 20px 未満にならないよう、36 以上を勧める。 */
  readonly size?: number;
  readonly color?: number;
  readonly textColor?: number;
  readonly rotation?: number;
}

export interface Seal {
  readonly root: Phaser.GameObjects.Container;
  setChar(ch: string): void;
}

export function makeSeal(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, ch: string, opts: SealOptions = {}): Seal {
  const size = opts.size ?? 44;
  const root = scene.add.container(x, y);
  const base = scene.add.image(0, 0, UI_TEX.seal).setDisplaySize(size, size).setTint(opts.color ?? COLOR.shu);
  const glyph = scene.add.text(0, 1, ch, {
    fontFamily: FONT.serif,
    fontSize: `${Math.max(20, Math.round(size * 0.58))}px`,
    fontStyle: 'bold',
    color: css(opts.textColor ?? COLOR.text),
    resolution: 2,
  }).setOrigin(0.5);
  root.add([base, glyph]);
  root.setRotation(opts.rotation ?? 0);
  parent.add(root);
  return { root, setChar(next: string): void { glyph.setText(next); } };
}
