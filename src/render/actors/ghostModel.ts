// ヒトダマ (プール 4): 球 + 逆さの円錐の尾。持ち主の色を白に 50% 寄せ、unlit、glow 1 (C-7)。
import { FRAME, TEX } from '../../config/assets';
import { PLAYER_COLORS } from '../../config/palette';
import type { GhostState, PlayerId } from '../../sim/types';
import { mixColor, type Mesh, type World } from './worldTypes';

const FLOAT_HEIGHT = 1.6;
const BOB_AMP = 0.15;
const BOB_HZ = 1.4;

export interface GhostModel {
  /** 位置 (ゆらぎ込み) と、ライトに使う中心を返す。 */
  show(id: PlayerId, ghost: GhostState, baseY: number, realTime: number): { readonly x: number; readonly y: number; readonly z: number };
  hide(id: PlayerId): void;
  hideAll(): void;
  readonly isShown: (id: PlayerId) => boolean;
}

interface GhostSlot { readonly root: Mesh; shown: boolean }

/** ヒトダマの色: 持ち主の色を白へ 50%。 */
export const ghostColor = (id: PlayerId): number => mixColor(PLAYER_COLORS[id] ?? 0xffffff, 0xffffff, 0.5);

export function createGhostModels(world: World): GhostModel {
  const slots: GhostSlot[] = ([0, 1, 2, 3] as const).map((id) => {
    const color = ghostColor(id);
    const root = world.addContainer(0, 0, 0);
    const orb = world.addSphere(0, 0, 0, 0.28, TEX.atlas, FRAME.white, 8).setTint(color).setLighting(false).setGlow(1).setCastShadow(false);
    // 尾: 上向きの円錐を逆さにして、球の下へ垂らす
    const tail = world.addCone(0, -0.3, 0, 0.2, 0.5, TEX.atlas, FRAME.white, 6).setRotation(Math.PI, 0, 0).setTint(color).setLighting(false).setGlow(1).setCastShadow(false);
    root.add([orb, tail]);
    root.setVisible(false);
    return { root, shown: false };
  });
  return {
    show(id, ghost, baseY, realTime) {
      const s = slots[id];
      const y = baseY + FLOAT_HEIGHT + Math.sin(realTime * Math.PI * 2 * BOB_HZ + id) * BOB_AMP;
      if (s !== undefined) {
        s.shown = true;
        s.root.setVisible(true).setPosition(ghost.x, y, ghost.z);
      }
      return { x: ghost.x, y, z: ghost.z };
    },
    hide(id) {
      const s = slots[id];
      if (s === undefined || !s.shown) return;
      s.shown = false;
      s.root.setVisible(false);
    },
    hideAll() { slots.forEach((s) => { s.shown = false; s.root.setVisible(false); }); },
    isShown: (id) => slots[id]?.shown === true,
  };
}
