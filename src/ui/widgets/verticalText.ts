// 縦書き。1 文字ずつ縦に並べる。長音「ー」は 90° 回して縦棒にする。改行で次の列 (右から左)。
//   makeVerticalText(scene, root, 1100, 120, 'ミチシオ\n灯籠合戦', { size: 72, serif: true, bold: true, originX: 0.5 });
// (x, y) と originX / originY (0〜1) は全体の箱に対する基準点 (Phaser の origin と同じ)。
import type Phaser from 'phaser';
import { COLOR, FONT, css } from '../theme';
import { layoutVertical } from './verticalLayout';

export interface VerticalTextOptions {
  readonly size?: number;
  readonly color?: number;
  readonly serif?: boolean;
  readonly bold?: boolean;
  readonly originX?: number;
  readonly originY?: number;
  /** 縦の送り (size に対する倍率)。 */
  readonly pitch?: number;
}

export interface VerticalText {
  readonly root: Phaser.GameObjects.Container;
  readonly w: number;
  readonly h: number;
}

export function makeVerticalText(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, text: string, opts: VerticalTextOptions = {}): VerticalText {
  const size = Math.max(20, opts.size ?? 32);
  const lay = layoutVertical(text, size, opts.pitch);
  const ox = (opts.originX ?? 0) * lay.w;
  const oy = (opts.originY ?? 0) * lay.h;
  const root = scene.add.container(x, y);
  for (const g of lay.glyphs) {
    const t = scene.add.text(g.cx - ox, g.cy - oy, g.ch, {
      fontFamily: opts.serif === true ? FONT.serif : FONT.sans,
      fontSize: `${size}px`,
      fontStyle: opts.bold === true ? 'bold' : 'normal',
      color: css(opts.color ?? COLOR.text),
      stroke: css(COLOR.stroke),
      strokeThickness: Math.max(3, Math.round(size / 12)),
      resolution: 2,
    }).setOrigin(0.5);
    if (g.rotate) t.setRotation(Math.PI / 2);
    root.add(t);
  }
  parent.add(root);
  return { root, w: lay.w, h: lay.h };
}
