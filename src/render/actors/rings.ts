// 衝撃波リング (プール 4)。地形に沿う細いリボン (ringRibbon) を ADD で重ねる。衝撃波は 0.25 秒で 0.3 → 半径へ広がって消える (B-9)。
import { RING_LIFT, RINGS } from '../../config/feel/decals';
import { heightAt } from '../../sim/heightfield';
import { clamp01, lerp } from '../../shared/math';
import type { IslandData } from '../../sim/types';
import { createRibbon, type GroundAt, type Ribbon } from './ringRibbon';
import type { World } from './worldTypes';

/** 帯の幅は半径の 6% (以前は 14%)。小さい輪でも読める最小幅を持つ。 */
const WIDTH_RATIO = 0.06;
const MIN_WIDTH = 0.12;
/** 輪を浮かせる高さ。板の幅方向 (斜面の向き) の沈みを見込んで足す。 */
const RIBBON_LIFT = RING_LIFT + 0.04;

export const ribbonWidth = (radius: number): number => Math.max(MIN_WIDTH, radius * WIDTH_RATIO);

/** 地面高 (水面より下なら水面) の関数。輪を水面の下に沈めないために使う。 */
export const groundFn = (island: IslandData, level: number): GroundAt => (x, z) => Math.max(heightAt(island, x, z), level);

interface RingSlot { readonly ribbon: Ribbon; cx: number; cz: number; ground: GroundAt; t: number; sec: number; radius: number; active: boolean }

export interface RingPool {
  /** sec = 輪が消えるまでの秒 (省略は RINGS.sec)。 */
  fire(x: number, z: number, radius: number, color: number, scale: number, groundAt: GroundAt, sec?: number): void;
  update(realDt: number): void;
  hideAll(): void;
  readonly activeCount: () => number;
}

/** easeOutCubic。 */
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

/** 経過秒 t のときのリングの半径と alpha。 */
export function ringState(t: number, radius: number, sec: number = RINGS.sec): { readonly radius: number; readonly alpha: number } {
  const k = easeOutCubic(clamp01(t / sec));
  return { radius: lerp(RINGS.scaleFrom, radius, k), alpha: 1 - k };
}

export function createRingPool(world: World): RingPool {
  const slots: RingSlot[] = Array.from({ length: RINGS.pool }, () => ({
    ribbon: createRibbon(world, RINGS.glow), cx: 0, cz: 0, ground: () => 0, t: 0, sec: RINGS.sec, radius: 1, active: false,
  }));
  let next = 0;
  const hide = (s: RingSlot): void => { s.active = false; s.ribbon.setVisible(false); };
  const placeShock = (s: RingSlot, radius: number): void => s.ribbon.place(s.cx, s.cz, radius, ribbonWidth(radius), s.ground, RIBBON_LIFT);
  return {
    fire(x, z, radius, color, scale, groundAt, sec = RINGS.sec) {
      const slot = slots.find((s) => !s.active) ?? slots[next++ % slots.length];
      if (slot === undefined) return;
      slot.active = true;
      slot.t = 0;
      slot.sec = sec;
      slot.cx = x;
      slot.cz = z;
      slot.ground = groundAt;
      slot.radius = radius * scale;
      placeShock(slot, RINGS.scaleFrom * slot.radius);
      slot.ribbon.setTint(color);
      slot.ribbon.setAlpha(1);
      slot.ribbon.setVisible(true);
    },
    update(realDt) {
      for (const s of slots) {
        if (!s.active) continue;
        s.t += realDt;
        if (s.t >= s.sec) { hide(s); continue; }
        const st = ringState(s.t, 1, s.sec);
        placeShock(s, st.radius * s.radius);
        s.ribbon.setAlpha(st.alpha);
      }
    },
    hideAll() {
      for (const s of slots) hide(s);
    },
    activeCount: () => slots.filter((s) => s.active).length,
  };
}
