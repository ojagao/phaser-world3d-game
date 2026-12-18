// 閃光 (Light3D のプール 4)。強度 i → 0 を sec 秒で (B-9)。
import { FRAME, TEX } from '../../config/assets';
import { FLASHES } from '../../config/feel/decals';
import type { Light, World } from './worldTypes';

interface FlashSlot { readonly light: Light; readonly sprite: ReturnType<World['addBillboard']>; t: number; sec: number; peak: number; size: number; active: boolean }

const SPRITE_GROW = 0.6;

export interface FlashPool {
  /** sprite > 0 なら、光の玉 (ビルボード) をその大きさまで広げながら薄くする。 */
  fire(x: number, y: number, z: number, radius: number, color: number, intensity: number, sec: number, sprite?: number): void;
  update(realDt: number): void;
  hideAll(): void;
}

export const flashIntensity = (peak: number, t: number, sec: number): number => (t >= sec ? 0 : peak * (1 - t / sec));

export function createFlashPool(world: World): FlashPool {
  const slots: FlashSlot[] = Array.from({ length: FLASHES.pool }, () => ({
    light: world.addLight(0, 0, 0, 1, 0xffffff, 0).setVisible(false),
    sprite: world.addBillboard(0, 0, 0, TEX.atlas, FRAME.corona).setOrigin(0.5, 0.5).setUpright(false).setBlendMode('ADD').setLighting(false).setVisible(false),
    t: 0, sec: 1, peak: 0, size: 0, active: false,
  }));
  let next = 0;
  const hide = (s: FlashSlot): void => { s.active = false; s.light.setVisible(false); s.sprite.setVisible(false); };
  return {
    fire(x, y, z, radius, color, intensity, sec, sprite = 0) {
      const slot = slots.find((s) => !s.active) ?? slots[next++ % slots.length];
      if (slot === undefined) return;
      Object.assign(slot, { t: 0, sec, peak: intensity, size: sprite, active: true });
      if (sprite > 0) slot.sprite.setVisible(true).setPosition(x, y, z).setTint(color).setSize(sprite * SPRITE_GROW, sprite * SPRITE_GROW).setAlpha(1);
      else slot.sprite.setVisible(false);
      slot.light.setPosition(x, y, z).setRadius(radius).setColor(color).setIntensity(intensity).setVisible(true);
    },
    update(realDt) {
      for (const s of slots) {
        if (!s.active) continue;
        s.t += realDt;
        if (s.t >= s.sec) { hide(s); continue; }
        s.light.setIntensity(flashIntensity(s.peak, s.t, s.sec));
        if (s.size > 0) {
          const k = s.t / s.sec;
          const d = s.size * (SPRITE_GROW + (1 - SPRITE_GROW) * Math.min(1, k * 2));
          s.sprite.setSize(d, d).setAlpha(1 - k);
        }
      }
    },
    hideAll() { for (const s of slots) hide(s); },
  };
}
