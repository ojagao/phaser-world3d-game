// 背景のグラデーション (REV9 2-1)。矩形の地は敷かず、読みやすさは背景の側で確保する。
//   makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);      // メニュー用: 左 88% → 右 0% の濃紺の横グラデーション。島は右に見える
//   makeCornerShade(scene, root, VIEW_W, VIEW_H);       // HUD 用: 四隅から中央へ薄くなる小さいグラデーション
//   makeDimmer(scene, root, VIEW_W, VIEW_H);            // ポーズ用: 全面を濃紺 70% で暗くする。中央に箱は出さない
// 下端の操作の案内のために、メニュー用は下に薄い濃紺を足している (bottom)。
import type Phaser from 'phaser';
import { COLOR } from '../theme';
import { UI_TEX } from './textureKeys';

export interface BackdropOptions {
  /** 横グラデーション全体の濃さの倍率 (0〜1)。既定 1。 */
  readonly strength?: number;
  /** 下端の操作の案内のための濃さ (alpha 0〜1)。既定 0.5。 */
  readonly bottom?: number;
}

export const BACKDROP = { dim: 0.7, bottom: 0.5, bottomH: 0.22 } as const;

export function makeMenuBackdrop(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, w: number, h: number, opts: BackdropOptions = {}): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0);
  const fade = scene.add.image(0, 0, UI_TEX.fadeH).setOrigin(0, 0).setDisplaySize(w, h).setTint(COLOR.aiDeep).setAlpha(opts.strength ?? 1);
  root.add(fade);
  const bottomH = h * BACKDROP.bottomH;
  const g = scene.add.graphics();
  g.fillGradientStyle(COLOR.aiDeep, COLOR.aiDeep, COLOR.aiDeep, COLOR.aiDeep, 0, 0, opts.bottom ?? BACKDROP.bottom, opts.bottom ?? BACKDROP.bottom).fillRect(0, h - bottomH, w, bottomH);
  root.add(g);
  parent.add(root);
  return root;
}

export interface CornerShadeOptions {
  /** 影の濃さの倍率 (0〜1)。既定 1。 */
  readonly strength?: number;
}

/** 四隅から中央へ薄くなる影 (全面 1 枚)。HUD の四隅のまとまり (文字) の下に敷く。矩形の地は敷かない。 */
export function makeCornerShade(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, w: number, h: number, opts: CornerShadeOptions = {}): Phaser.GameObjects.Image {
  const img = scene.add.image(0, 0, UI_TEX.corner).setOrigin(0, 0).setDisplaySize(w, h).setTint(COLOR.aiDeep).setAlpha(opts.strength ?? 1);
  parent.add(img);
  return img;
}

/** ポーズ用: 全面を濃紺 (既定 70%) で暗くする。 */
export function makeDimmer(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, w: number, h: number, alpha: number = BACKDROP.dim): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillStyle(COLOR.aiDeep, alpha).fillRect(0, 0, w, h);
  parent.add(g);
  return g;
}
