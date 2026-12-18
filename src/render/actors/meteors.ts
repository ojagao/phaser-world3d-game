// 流星 (落下する球、ライト、尾) と予告の点 12 個 (C-7、B-9)。MeteorState を id で割り当てる。
import { DECALS } from '../../config/feel/decals';
import { FRAME, TEX } from '../../config/assets';
import { LIGHTS } from '../../config/palette';
import { METEOR } from '../../config/tuning';
import { clamp01, lerp } from '../../shared/math';
import { heightAt, normalAt } from '../../sim/heightfield';
import type { IslandData, MeteorState } from '../../sim/types';
import type { Light, Mesh, World } from './worldTypes';

const METEOR_COLOR = 0xdff0ff;
const FALL_SEC = 0.6;
const FALL_FROM = { x: 6, y: 30, z: -4 } as const;
const POOL = 2;
const DOT_BLINK_HZ = 7;
const DOT_BRIGHT = 0xff6a3a;
const DOT_DIM = 0x40180e;
/** 予告の円が収束する割合 (最終半径 = radius × この値)。 */
const CONVERGE_TO = 0.55;
const GROUND_LIFT = 0.04;

interface MeteorSlot {
  readonly ball: Mesh;
  readonly light: Light;
  readonly dots: readonly Mesh[];
  meteorId: number | null;
}

export interface MeteorPool {
  update(meteors: readonly MeteorState[], island: IslandData, waterLevel: number, realTime: number, trail: (x: number, y: number, z: number) => void): void;
  hideAll(): void;
}

/** 予告の円周の i 番目の点の位置 (収束を含む)。 */
export function dotPosition(m: MeteorState, i: number, count: number): { readonly x: number; readonly z: number } {
  const warnK = clamp01(m.t / METEOR.warn);
  const r = m.radius * lerp(1, CONVERGE_TO, warnK);
  const a = (i / count) * Math.PI * 2;
  return { x: m.x + Math.cos(a) * r, z: m.z + Math.sin(a) * r };
}

/** 落下中の球の位置。落下は予告の最後の 0.6 秒。それ以前は null。 */
export function meteorBallPosition(m: MeteorState): { readonly x: number; readonly y: number; readonly z: number } | null {
  const u = clamp01((m.t - (METEOR.warn - FALL_SEC)) / FALL_SEC);
  if (m.t < METEOR.warn - FALL_SEC) return null;
  const k = 1 - u;
  return { x: m.x + FALL_FROM.x * k, y: m.groundY + FALL_FROM.y * k, z: m.z + FALL_FROM.z * k };
}

function createSlot(world: World): MeteorSlot {
  const ball = world.addSphere(0, 0, 0, 0.5, TEX.atlas, FRAME.white, 8).setTint(METEOR_COLOR).setLighting(false).setGlow(1).setCastShadow(false).setVisible(false);
  const light = world.addLight(0, 0, 0, LIGHTS.meteor.radius, LIGHTS.meteor.color, LIGHTS.meteor.intensity).setVisible(false);
  const dots = Array.from({ length: DECALS.meteorDot.count }, () =>
    world.addDecal(0, 0, 0, 0, 1, 0, DECALS.meteorDot.size, TEX.atlas, DECALS.meteorDot.frame, 0).setTint(DOT_BRIGHT).setLighting(false).setVisible(false));
  return { ball, light, dots, meteorId: null };
}

function placeDots(slot: MeteorSlot, m: MeteorState, island: IslandData, level: number, realTime: number): void {
  const n = slot.dots.length;
  const blink = 0.5 + 0.5 * Math.sin(realTime * Math.PI * 2 * DOT_BLINK_HZ);
  const tint = mixTint(blink);
  slot.dots.forEach((dot, i) => {
    const p = dotPosition(m, i, n);
    const ground = heightAt(island, p.x, p.z);
    const submerged = ground < level;
    const y = Math.max(ground, level) + GROUND_LIFT;
    const nrm = submerged ? { x: 0, y: 1, z: 0 } : normalAt(island, p.x, p.z);
    dot.setVisible(true).setPosition(p.x, y, p.z).lookAt(p.x - nrm.x, y - nrm.y, p.z - nrm.z);
    dot.setTint(tint);
  });
}

function mixTint(k: number): number {
  const m = (a: number, b: number): number => Math.round(a + (b - a) * k);
  const r = m((DOT_DIM >> 16) & 255, (DOT_BRIGHT >> 16) & 255);
  const g = m((DOT_DIM >> 8) & 255, (DOT_BRIGHT >> 8) & 255);
  const b = m(DOT_DIM & 255, DOT_BRIGHT & 255);
  return (r << 16) | (g << 8) | b;
}

export function createMeteorPool(world: World): MeteorPool {
  const slots = Array.from({ length: POOL }, () => createSlot(world));
  const hide = (s: MeteorSlot): void => {
    s.meteorId = null;
    s.ball.setVisible(false);
    s.light.setVisible(false);
    for (const d of s.dots) d.setVisible(false);
  };
  return {
    update(meteors, island, level, realTime, trail) {
      for (const s of slots) if (s.meteorId !== null && !meteors.some((m) => m.id === s.meteorId)) hide(s);
      for (const m of meteors) {
        const s = slots.find((x) => x.meteorId === m.id) ?? slots.find((x) => x.meteorId === null);
        if (!s) continue;
        s.meteorId = m.id;
        placeDots(s, m, island, level, realTime);
        const ball = meteorBallPosition(m);
        if (ball === null) {
          s.ball.setVisible(false);
          s.light.setVisible(false);
          continue;
        }
        s.ball.setVisible(true).setPosition(ball.x, ball.y, ball.z);
        s.light.setPosition(ball.x, ball.y, ball.z).setVisible(true);
        trail(ball.x, ball.y, ball.z);
      }
    },
    hideAll() {
      for (const s of slots) hide(s);
    },
  };
}
