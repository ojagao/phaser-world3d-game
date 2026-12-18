// 水中リング (プール 4): 入水中のプレイヤーの足元の印。デカールは水面下で覆われるので、水面の上の半透明の板で示す (B-9)。
import { FRAME, TEX } from '../../config/assets';
import { DECALS } from '../../config/feel/decals';
import type { PlayerId } from '../../sim/types';
import { waterRingTint } from './poseMath';
import type { Mesh, World } from './worldTypes';

export interface WaterRings {
  /** 入水中なら level + 0.03 に置いて明滅させる。そうでなければ隠す。 */
  show(id: PlayerId, x: number, z: number, level: number, color: number, drown01: number, realTime: number): void;
  hide(id: PlayerId): void;
  setBot(id: PlayerId, isBot: boolean): void;
  hideAll(): void;
  readonly isShown: (id: PlayerId) => boolean;
}

export function createWaterRings(world: World): WaterRings {
  const meshes: Mesh[] = Array.from({ length: DECALS.waterRing.pool }, () =>
    world.addPlane(0, 0, 0, DECALS.waterRing.size, DECALS.waterRing.size, TEX.atlas, FRAME.ringSolid)
      .setBlendMode('ADD').setLighting(false).setGlow(0.5).setCastShadow(false).setVisible(false));
  const shown: boolean[] = meshes.map(() => false);
  return {
    show(id, x, z, level, color, drown01, realTime) {
      const m = meshes[id];
      if (m === undefined) return;
      shown[id] = true;
      m.setVisible(true).setPosition(x, level + DECALS.waterRing.surfaceOffset, z).setTint(waterRingTint(color, drown01, realTime));
    },
    hide(id) {
      const m = meshes[id];
      if (m === undefined || !shown[id]) return;
      shown[id] = false;
      m.setVisible(false);
    },
    setBot(id, isBot) {
      meshes[id]?.setFrame(isBot ? DECALS.waterRing.frameDash : DECALS.waterRing.frameSolid);
    },
    hideAll() { meshes.forEach((_, i) => { shown[i] = false; }); meshes.forEach((m) => m.setVisible(false)); },
    isShown: (id) => shown[id] === true,
  };
}
