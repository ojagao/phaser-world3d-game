// 細い筆の横罫 (REV9 2-1 の罫線)。区切りが要るところだけ。縦罫と囲み罫は作らない (横だけ)。
//   makeRule(scene, root, colX(0), 420, spanW(12));            // 1.5px、灰
//   makeRule(scene, root, x, y, w, { color: COLOR.shu, thickness: 2 });
// 両端が筆のようにかすれて細くなる。
import type Phaser from 'phaser';
import { COLOR } from '../theme';
import { UI_SLICE, UI_TEX } from './textureKeys';

export interface RuleOptions {
  readonly color?: number;
  readonly alpha?: number;
  /** 1〜2px。既定 1.5 (実際の線は筆のかすれで細く見える)。 */
  readonly thickness?: number;
}

/** brush テクスチャの高さ (px)。 */
const BRUSH_TEX_H = 20;
/** 筆の線は中央ほど太い。この倍率で見かけの太さが thickness になる。 */
const BODY_RATIO = 0.8;

export function makeRule(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, w: number, opts: RuleOptions = {}): Phaser.GameObjects.NineSlice {
  const t = Math.min(2, Math.max(1, opts.thickness ?? 1.5));
  const line = scene.add.nineslice(x, y, UI_TEX.brush, undefined, Math.max(UI_SLICE.brush * 2, w), BRUSH_TEX_H, UI_SLICE.brush, UI_SLICE.brush);
  line.setOrigin(0, 0.5).setTint(opts.color ?? COLOR.ash).setAlpha(opts.alpha ?? 0.75);
  line.setScale(w >= UI_SLICE.brush * 2 ? 1 : w / (UI_SLICE.brush * 2), t / (BRUSH_TEX_H * BODY_RATIO));
  parent.add(line);
  return line;
}
