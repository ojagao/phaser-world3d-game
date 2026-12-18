// 小さな絵: 炎、火種、波 (潮ゲージ用)。白で描いてあり、tint で色を決める。
//   makeIcon(scene, root, UI_TEX.flame, x, y, 24, 30, COLOR.flame);   // (x, y) は中心
//   const wave = makeWave(scene, root, x, y, 56, { color: COLOR.tideDone });   // 幅 56 の波の帯 (左上が x, y)
//   wave.update(realTime);   // ゆっくり流れる (呼ばなければ止まる)
import type Phaser from 'phaser';
import { COLOR } from '../theme';
import { UI_TEX } from './textureKeys';

export function makeIcon(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, key: string, x: number, y: number, w: number, h: number, tint: number = COLOR.text): Phaser.GameObjects.Image {
  const img = scene.add.image(x, y, key).setDisplaySize(w, h).setTint(tint);
  parent.add(img);
  return img;
}

export interface WaveOptions {
  readonly color?: number;
  readonly height?: number;
}

export interface Wave {
  readonly obj: Phaser.GameObjects.TileSprite;
  setColor(color: number): void;
  update(realTime: number): void;
}

export function makeWave(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, w: number, opts: WaveOptions = {}): Wave {
  const h = opts.height ?? 28;
  const obj = scene.add.tileSprite(x, y, w, h, UI_TEX.wave).setOrigin(0, 0).setTint(opts.color ?? COLOR.tideDone);
  parent.add(obj);
  return {
    obj,
    setColor(color: number): void { obj.setTint(color); },
    update(realTime: number): void { obj.tilePositionX = realTime * 18; },
  };
}
