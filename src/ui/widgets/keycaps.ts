// キーキャップ: 実物のキーを表す絵 (形を持ってよい例外)。キー名を文章で書かず、1 文字で出す。
//   makeKeycap(scene, root, x, y, 'Q');                                       // 1 キー。(x, y) は左端の縦中央
//   makeKeycaps(scene, root, x, y, ['Space', 'Enter', 'Esc']);                // 並び
//   makeKeycaps(scene, root, x, y, ['Q', 'E'], { join: '+' });                // 同時押し: Q + E
//   makeKeycaps(scene, root, x, y, [{ pad: 'A' }]);                           // パッドのボタン (丸)
//   makeKeyCross(scene, root, x, y, ['W', 'A', 'S', 'D']);                    // 十字の 4 キー (上 / 左 / 下 / 右の順)。(x, y) は左上
//   makeKeycaps(scene, root, x, y, [...], { tint: COLOR.ash });               // 灰のキー (未参加の列など)
// 文字は KeyboardEvent.code から keyCodeLabel で作る。幅は 1 文字なら正方形、長い名前は広がる。
import type Phaser from 'phaser';
import { COLOR, FONT, css } from '../theme';
import { crossLayout, keycapWidth, layoutRow } from './keyLabels';
import { UI_SLICE, UI_TEX } from './textureKeys';

export type KeySpec = string | { readonly pad: string };

export interface KeycapOptions {
  /** キーの高さ (px)。32 以上。既定 40。 */
  readonly height?: number;
  readonly gap?: number;
  /** キーの間に出す文字 ('+' など)。 */
  readonly join?: string;
  readonly align?: 'left' | 'center' | 'right';
  /** キーの色合い (掛け算)。灰にすると「いまは使えない」キーになる。 */
  readonly tint?: number;
}

export interface Keycaps {
  readonly root: Phaser.GameObjects.Container;
  readonly width: number;
  readonly height: number;
}

const FONT_PX = 22;

function oneKey(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, spec: KeySpec, w: number, h: number, tint: number | undefined): void {
  const round = typeof spec !== 'string';
  const label = typeof spec === 'string' ? spec : spec.pad;
  const s = UI_SLICE.keycap;
  const cap = scene.add.nineslice(x, y, round ? UI_TEX.keycapRound : UI_TEX.keycap, undefined, w, h, s, s, s, s).setOrigin(0, 0);
  if (tint !== undefined) cap.setTint(tint);
  const text = scene.add.text(x + w / 2, y + (h - 5) / 2, label, {
    fontFamily: FONT.sans, fontSize: `${FONT_PX}px`, fontStyle: 'bold', color: css(COLOR.aiDeep), resolution: 2,
  }).setOrigin(0.5);
  parent.add([cap, text]);
}

export function makeKeycaps(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, keys: readonly KeySpec[], opts: KeycapOptions = {}): Keycaps {
  const h = Math.max(32, opts.height ?? 40);
  const join = opts.join ?? '';
  const gap = opts.gap ?? (join === '' ? 6 : 26);
  const widths = keys.map((k) => (typeof k === 'string' ? keycapWidth(k, FONT_PX, h) : h));
  const { xs, total } = layoutRow(widths, gap);
  const root = scene.add.container(x - (opts.align === 'center' ? total / 2 : opts.align === 'right' ? total : 0), y);
  keys.forEach((k, i) => {
    oneKey(scene, root, xs[i] ?? 0, -h / 2, k, widths[i] ?? h, h, opts.tint);
    if (join !== '' && i < keys.length - 1) {
      const sep = scene.add.text((xs[i] ?? 0) + (widths[i] ?? 0) + gap / 2, -2, join, {
        fontFamily: FONT.sans, fontSize: '22px', fontStyle: 'bold', color: css(COLOR.ash), stroke: css(COLOR.aiDeep), strokeThickness: 3, resolution: 2,
      }).setOrigin(0.5);
      root.add(sep);
    }
  });
  parent.add(root);
  return { root, width: total, height: h };
}

export function makeKeycap(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, key: KeySpec, opts: KeycapOptions = {}): Keycaps {
  return makeKeycaps(scene, parent, x, y, [key], opts);
}

/** 十字の 4 キー。keys は [上, 左, 下, 右]。 */
export function makeKeyCross(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, keys: readonly [string, string, string, string], opts: Pick<KeycapOptions, 'height' | 'gap' | 'tint'> = {}): Keycaps {
  const h = Math.max(32, opts.height ?? 40);
  const lay = crossLayout(h, opts.gap ?? 6);
  const root = scene.add.container(x, y);
  keys.forEach((k, i) => {
    const p = lay.cells[i] ?? { x: 0, y: 0 };
    oneKey(scene, root, p.x, p.y, k, h, h, opts.tint);
  });
  parent.add(root);
  return { root, width: lay.width, height: lay.height };
}
