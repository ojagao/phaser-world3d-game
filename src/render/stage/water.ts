// 水面と予告の水面 (C-7)。水面の中心は毎フレーム、カメラ前方の遠くへ置く (半透明の並び順のため)。
import type Phaser from 'phaser';
import { TEX } from '../../config/assets';
import { NIGHT } from '../../config/palette';
import { lerpColor, waterCenter } from './atmosphereMath';

type World = Phaser.GameObjects.World3D;

export interface WaterInput {
  readonly level: number;
  /** 予告の水位。null なら予告の水面は出さない。 */
  readonly previewLevel: number | null;
  readonly warning: boolean;
  readonly realTime: number;
  readonly camX: number; readonly camZ: number;
  /** カメラの前方向の水平成分。 */
  readonly forwardX: number; readonly forwardZ: number;
}
export interface Water {
  update(input: WaterInput): void;
  destroy(): void;
}

/** 模様 1 枚 = 16u。900u の板に 56.25 回繰り返す。 */
const PLANE_SIZE = 900;
const TILE_UNITS = 16;
const PREVIEW_SIZE = 60;
const PREVIEW_TINT = 0x6ad0ff;
const SCROLL_X = 0.012;
const SCROLL_Z = 0.008;

export function createWater(world: World): Water {
  const water = world.addPlane(0, 0, -250, PLANE_SIZE, PLANE_SIZE, TEX.water)
    .setTransparent().setAlpha(0.8).setTextureRepeat(PLANE_SIZE / TILE_UNITS).setReflection(0.35).setTint(NIGHT.water);
  water.name = 'stage-water';
  const preview = world.addPlane(0, 0, 0, PREVIEW_SIZE, PREVIEW_SIZE, TEX.waterPreview)
    .setBlendMode('ADD').setLighting(false).setTint(PREVIEW_TINT).setCastShadow(false).setAlpha(0.2).setVisible(false);
  preview.name = 'stage-water-preview';
  let lastTint: number = NIGHT.water;

  return {
    update(i) {
      const c = waterCenter(i.camX, i.camZ, i.forwardX, i.forwardZ);
      water.setPosition(c.x, i.level, c.z);
      // 模様が流れないよう位置の分を打ち消す (符号はプローブ water-order で確認: +x/TILE_UNITS)
      water.setTextureScroll(i.realTime * SCROLL_X + c.x / TILE_UNITS, i.realTime * SCROLL_Z + c.z / TILE_UNITS);
      const tint = i.warning ? lerpColor(NIGHT.water, NIGHT.waterWarning, 0.5 + 0.5 * Math.sin(i.realTime * 9)) : NIGHT.water;
      if (tint !== lastTint) {
        water.setTint(tint);
        lastTint = tint;
      }
      if (i.previewLevel === null) {
        preview.setVisible(false);
        return;
      }
      preview.setVisible(true).setPosition(0, i.previewLevel, 0).setAlpha(0.2 + 0.08 * Math.sin(i.realTime * 6));
    },
    destroy() {
      water.destroy();
      preview.destroy();
    },
  };
}
