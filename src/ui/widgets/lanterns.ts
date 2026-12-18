// 提灯の印 (灯り / 消灯、tint でプレイヤー色)。吊り提灯は作らない (REV9b)。
//   const icon = makeLanternIcon(scene, root, x, y, { size: 40, color: PLAYER_COLORS[0] });   // (x, y) は中心
//   icon.setLit(false);            // 消灯 (参加待ちなど)
//   icon.update(model.realTime);   // 灯っている間のゆるい明滅 (呼ばなくてもよい)
import type Phaser from 'phaser';
import { COLOR } from '../theme';
import { UI_TEX } from './textureKeys';

export interface LanternIcon {
  readonly obj: Phaser.GameObjects.Image;
  setLit(lit: boolean): void;
  setColor(color: number): void;
  update(realTime: number): void;
}

export interface LanternIconOptions {
  readonly size?: number;
  readonly color?: number;
  readonly lit?: boolean;
}

export function makeLanternIcon(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, opts: LanternIconOptions = {}): LanternIcon {
  const size = opts.size ?? 40;
  let lit = opts.lit !== false;
  let color = opts.color ?? COLOR.shu;
  const obj = scene.add.image(x, y, lit ? UI_TEX.lanternOn : UI_TEX.lanternOff).setDisplaySize(size, size).setTint(color);
  parent.add(obj);
  const paint = (): void => {
    obj.setTexture(lit ? UI_TEX.lanternOn : UI_TEX.lanternOff);
    obj.setDisplaySize(size, size);
    obj.setTint(color);
    obj.setAlpha(lit ? 1 : 0.8);
  };
  paint();
  return {
    obj,
    setLit(next: boolean): void { if (next !== lit) { lit = next; paint(); } },
    setColor(next: number): void { if (next !== color) { color = next; paint(); } },
    update(realTime: number): void { if (lit) obj.setAlpha(0.8 + 0.2 * (0.5 + 0.5 * Math.sin(realTime * Math.PI * 1.6))); },
  };
}
