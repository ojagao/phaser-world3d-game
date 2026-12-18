// 選択の表現 (1 種類): 左に灯った小さな提灯の印 + 文字が朱 + 16px 右へ寄る。移動は 120ms。枠も帯も使わない。
//   const mark = makeSelectMark(scene, root);
//   mark.moveTo(restX, centerY);          // 文字の元の左端 x と行の縦中央。120ms で滑る
//   mark.moveTo(restX, centerY, true);    // 最初の置き方 (動かさない)
//   mark.update(model.realTime);          // 毎フレーム (ゆっくり明滅)
//   slideX(scene, text.obj, restX + SELECT.shiftPx);   // 選択された行の文字を右へ寄せる (戻すときは restX)
import type Phaser from 'phaser';
import { COLOR } from '../theme';
import { SELECT } from './rowLayout';
import { UI_TEX } from './textureKeys';

export interface SelectMark {
  readonly obj: Phaser.GameObjects.Image;
  moveTo(restX: number, centerY: number, instant?: boolean): void;
  update(realTime: number): void;
  setVisible(visible: boolean): void;
}

export function makeSelectMark(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, color: number = COLOR.shu): SelectMark {
  const size = SELECT.markSize;
  const obj = scene.add.image(0, 0, UI_TEX.lanternOn).setDisplaySize(size, size).setTint(color).setVisible(false);
  parent.add(obj);
  const state = { x: 0, y: 0 };
  let placed = false;
  let wanted = true;
  const apply = (): void => { obj.setPosition(state.x, state.y); };
  return {
    obj,
    moveTo(restX: number, centerY: number, instant = false): void {
      // 印の中心は、文字が寄る前の左端より少し左。寄った文字との間に 4px ほど空く
      const target = { x: restX - 6, y: centerY };
      scene.tweens.killTweensOf(state);
      obj.setVisible(wanted);
      if (instant || !placed) {
        Object.assign(state, target);
        placed = true;
        apply();
        return;
      }
      scene.tweens.add({ targets: state, x: target.x, y: target.y, duration: SELECT.ms, ease: 'Sine.easeOut', onUpdate: apply });
    },
    update(realTime: number): void {
      const pulse = 0.5 + 0.5 * Math.sin(realTime * Math.PI * 2 * 0.8);
      obj.setAlpha(0.8 + 0.2 * pulse);
      obj.setScale((size / 64) * (1 + 0.04 * pulse));
    },
    setVisible(visible: boolean): void { wanted = visible; obj.setVisible(visible && placed); },
  };
}

/** x を 120ms で動かす。同じ対象の前の動きは止める。 */
export function slideX(scene: Phaser.Scene, target: { x: number }, x: number, instant = false): void {
  scene.tweens.killTweensOf(target);
  if (instant) { target.x = x; return; }
  scene.tweens.add({ targets: target, x, duration: SELECT.ms, ease: 'Sine.easeOut' });
}
