// アイテム (油つぼ、花火玉) と光芒とライトのプール (C-7、C-4)。ItemState を id で割り当てる。
import { FRAME, GEO, TEX } from '../../config/assets';
import { LIGHTS } from '../../config/palette';
import { ITEM } from '../../config/tuning';
import type { QualityTier } from '../../contracts/render';
import type { ItemState } from '../../sim/types';
import { ensureLathe, type Light, type Mesh, type World } from './worldTypes';

const POT_OUTLINE = [0, 0, 0.22, 0, 0.32, 0.2, 0.30, 0.42, 0.16, 0.52, 0.2, 0.6, 0, 0.6] as const;
const OIL_COLOR = LIGHTS.item.oilColor;
const FIREWORK_COLOR = LIGHTS.item.fireworkColor;
const HOVER = 0.7;
const BOB_AMP = 0.12;
const SPIN_RATE = 1.5;
const FUSE_INTERVAL = 0.1;
const CORONA_SPIN = 0.6;
const CORONA_SIZE = 1.6;

interface ItemSlot {
  readonly oil: Mesh;
  readonly firework: Mesh;
  readonly corona: Mesh;
  light: Light | null;
  itemId: number | null;
  fuseAcc: number;
}

export interface ItemPool {
  update(items: readonly ItemState[], realTime: number, realDt: number, spark: (x: number, y: number, z: number) => void): void;
  setQuality(tier: QualityTier): void;
  hideAll(): void;
}

function createSlot(world: World): ItemSlot {
  ensureLathe(world, GEO.pot, POT_OUTLINE, 10);
  const oil = world.addMesh(0, 0, 0, GEO.pot, TEX.atlas, FRAME.white).setTint(OIL_COLOR).setLighting(false).setGlow(0.6).setCastShadow(false).setVisible(false);
  const firework = world.addSphere(0, 0, 0, 0.3, TEX.atlas, FRAME.white, 8).setTint(FIREWORK_COLOR).setLighting(false).setGlow(0.8).setCastShadow(false).setVisible(false);
  const corona = world.addBillboard(0, 0, 0, TEX.atlas, FRAME.corona).setSize(CORONA_SIZE, CORONA_SIZE).setOrigin(0.5, 0.5).setUpright(false).setBlendMode('ADD').setLighting(false).setVisible(false);
  return { oil, firework, corona, light: null, itemId: null, fuseAcc: 0 };
}

export function createItemPool(world: World, quality: QualityTier): ItemPool {
  const slots = Array.from({ length: ITEM.maxActive }, () => createSlot(world));
  let tier = quality;

  const lightAllowed = (): boolean => tier !== 'low' && world.tiledLights;
  const ensureLight = (slot: ItemSlot): Light | null => {
    if (!lightAllowed()) return null;
    if (slot.light === null) slot.light = world.addLight(0, 0, 0, LIGHTS.item.radius, OIL_COLOR, LIGHTS.item.intensity).setVisible(false);
    return slot.light;
  };
  const slotFor = (item: ItemState): ItemSlot | null =>
    slots.find((s) => s.itemId === item.id) ?? slots.find((s) => s.itemId === null) ?? null;

  const hideSlot = (slot: ItemSlot): void => {
    slot.itemId = null;
    slot.oil.setVisible(false);
    slot.firework.setVisible(false);
    slot.corona.setVisible(false);
    slot.light?.setVisible(false);
  };

  const place = (slot: ItemSlot, item: ItemState, realTime: number, realDt: number, spark: (x: number, y: number, z: number) => void): void => {
    const isOil = item.kind === 'oil';
    const color = isOil ? OIL_COLOR : FIREWORK_COLOR;
    const y = item.groundY + HOVER + Math.sin(realTime * 2.4 + item.id) * BOB_AMP;
    slot.itemId = item.id;
    slot.oil.setVisible(isOil).setPosition(item.x, y, item.z).setRotation(0, realTime * SPIN_RATE, 0);
    slot.firework.setVisible(!isOil).setPosition(item.x, y, item.z);
    slot.corona.setVisible(true).setPosition(item.x, y, item.z).setTint(color).setRotation(realTime * CORONA_SPIN);
    const light = ensureLight(slot);
    light?.setColor(color).setPosition(item.x, y + 0.3, item.z).setVisible(true);
    if (!isOil) {
      slot.fuseAcc += realDt;
      while (slot.fuseAcc >= FUSE_INTERVAL) {
        slot.fuseAcc -= FUSE_INTERVAL;
        spark(item.x, y + 0.34, item.z);
      }
    }
  };

  return {
    update(items, realTime, realDt, spark) {
      for (const slot of slots) {
        if (slot.itemId !== null && !items.some((i) => i.id === slot.itemId)) hideSlot(slot);
      }
      for (const item of items) {
        const slot = slotFor(item);
        if (slot !== null) place(slot, item, realTime, realDt, spark);
      }
    },
    setQuality(next) {
      tier = next;
      if (!lightAllowed()) for (const s of slots) s.light?.setVisible(false);
    },
    hideAll() {
      for (const s of slots) hideSlot(s);
    },
  };
}
