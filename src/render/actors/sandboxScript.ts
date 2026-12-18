// sandbox が使う台本 (純粋): 1P の状態を時刻から作り、キーごとの SimEvent を作る (F-12)。
// sim/testing.ts は import しない (土台の RoundState は sandbox.ts が渡す)。
import { BURST, SUPER, WATER } from '../../config/tuning';
import { facingFromDir } from '../../shared/math';
import { heightAt } from '../../sim/heightfield';
import type { IslandData, PlayerState, SimEvent } from '../../sim/types';

export const STATE_NAMES = ['待機', '移動', 'ダッシュ', '爆ぜ', 'ジャンプ', '被弾', '水中', '消灯', 'ヒトダマ', '灯気1', '灯気2', '灯気3', '奥義', '風前の灯', '吹き消し'] as const;

/** 奥義の状態の 1 周 (構え、発動、後隙、待ち) の秒。 */
export const SUPER_LOOP = 2.2;
/** 吹き消しの状態の 1 周 (生きている間、倒れている間) と、消える時刻 (秒)。 */
export const SNUFF_LOOP = 3.4;
export const SNUFF_AT = 1.4;
export type StateIndex = number;

/** 水中の状態で立たせる位置 (円錐の島の端。水位より低い)。 */
export const WATER_SPOT = { x: 16.5, z: 0 } as const;

const CIRCLE_RADIUS = 5;

/** t 秒目の 1P の状態の差分。state は STATE_NAMES の添字 (範囲外は待機)。 */
export function scriptPlayer(state: StateIndex, t: number, base: PlayerState, island: IslandData, level: number): Partial<PlayerState> {
  const ground = (x: number, z: number): number => heightAt(island, x, z);
  switch (state) {
    case 1: {
      const a = t * 1.2;
      const x = Math.cos(a) * CIRCLE_RADIUS;
      const z = Math.sin(a) * CIRCLE_RADIUS;
      const vx = -Math.sin(a) * CIRCLE_RADIUS * 1.2;
      const vz = Math.cos(a) * CIRCLE_RADIUS * 1.2;
      return { x, z, y: ground(x, z), vx, vz, facing: facingFromDir(vx, vz), action: 'idle' };
    }
    case 2: {
      const phase = t % 1.4;
      const dashing = phase < 0.22;
      const x = -7 + (dashing ? phase / 0.22 : 1) * 3.5;
      return { x, z: 0, y: ground(x, 0), vx: dashing ? 16 : 0, vz: 0, facing: facingFromDir(1, 0), action: dashing ? 'dash' : 'idle', actionT: dashing ? phase : 0 };
    }
    case 3: {
      return { action: 'burstStartup', actionT: (t % 0.6) / 0.6 * BURST.startup };
    }
    case 4: {
      const lift = Math.abs(Math.sin(t * 3)) * 2.2;
      const rising = Math.cos(t * 3) * Math.sign(Math.sin(t * 3)) > 0;
      return { action: 'idle', lift, y: ground(base.x, base.z) + lift, grounded: false, vy: rising ? 5 : -5 };
    }
    case 5: return { action: 'hitstun', actionT: t % 1.2, hitstunT: 0.3 };
    case 6: {
      const { x, z } = WATER_SPOT;
      return { x, z, y: level - 0.45, inWater: true, drown: ((t % 2) / 2) * WATER.drownMax, action: 'idle' };
    }
    case 7: return { alive: false, action: 'idle', ghost: null };
    case 8: {
      const a = t * 0.8;
      return { alive: false, action: 'idle', ghost: { x: Math.cos(a) * 6, z: Math.sin(a) * 6, vx: 0, vz: 0, gustCd: 1, assisted: false } };
    }
    case 9: return { charge: 40 };
    case 10: return { charge: 70 };
    case 11: return { charge: 100 };
    case 12: {
      const phase = t % SUPER_LOOP;
      if (phase < SUPER.windup) return { charge: 0, action: 'superWindup', actionT: phase };
      if (phase < SUPER.windup + SUPER.recovery) return { charge: 0, action: 'superRelease', actionT: phase - SUPER.windup };
      return { charge: 100 };
    }
    case 13: return { flame: 15, charge: 0 };
    case 14: return (t % SNUFF_LOOP) < SNUFF_AT ? { flame: 5, charge: 0 } : { alive: false, flame: 0, action: 'idle', ghost: null };
    default: return {};
  }
}

/** 状態に入った瞬間と、周期ごとに出すイベント。 */
export function stateEvents(state: StateIndex, t: number, prevT: number, p: PlayerState, level: number): readonly SimEvent[] {
  const crossed = (period: number): boolean => Math.floor(t / period) !== Math.floor(prevT / period);
  if (state === 2 && crossed(1.4)) return [{ type: 'dashStart', id: 0, x: p.x, y: p.y, z: p.z, dirX: 1, dirZ: 0, firework: false }];
  if (state === 5 && crossed(1.2)) {
    return [{ type: 'dashHit', attacker: 1, victim: 0, x: p.x, y: p.y + 0.5, z: p.z, dirX: 1, dirZ: 0, power: 0.6 }];
  }
  if (state === 12) {
    const at = { x: p.x, y: p.y, z: p.z };
    if (crossed(SUPER_LOOP)) return [{ type: 'superWindup', id: 0, ...at, radius: SUPER.radius }];
    const release = (u: number): number => Math.floor((u - SUPER.windup) / SUPER_LOOP);
    if (release(t) !== release(prevT)) return [{ type: 'superRelease', id: 0, ...at, radius: SUPER.radius }, { type: 'superHit', attacker: 0, victim: 1, x: p.x + 4, y: p.y, z: p.z + 3, power: 0.6 }];
  }
  if (state === 14) {
    const hit = (u: number): number => Math.floor((u - SNUFF_AT) / SNUFF_LOOP);
    if (hit(t) !== hit(prevT)) return [{ type: 'extinguish', id: 0, x: p.x, z: p.z, waterY: level, by: 1, assistBy: null, landX: p.x, landZ: p.z, last: false, cause: 'snuffed' }];
  }
  if (state === 6 && prevT < 0) return [{ type: 'splash', id: 0, x: p.x, z: p.z, waterY: level }];
  if (state === 7 && prevT < 0) {
    return [{ type: 'extinguish', id: 0, x: p.x, z: p.z, waterY: level, by: 1, assistBy: null, landX: p.lastLandX, landZ: p.lastLandZ, last: false, cause: 'water' }];
  }
  return [];
}

export const EVENT_NAMES = [
  'dashStart', 'dashHit', 'clash', 'burst', 'land', 'splash', 'extinguish', 'fireworkExplosion',
  'meteorImpact', 'gust', 'itemPickup', 'bonfireOut', 'victoryFirework',
  'emberPickup', 'emberPickupBig', 'emberDrop', 'emberLost', 'emberWarn', 'chargeLevel', 'superRelease', 'superCancel', 'snuff', 'lowFlame', 'superHit',
] as const;

/** sandbox の火種の置き場 (島の上)。event の位置にも使う。 */
export const EMBER_SPOTS = {
  small: [{ x: -3, z: -6 }, { x: -6, z: -2 }, { x: -9, z: -4 }, { x: -4, z: -10 }, { x: 3, z: -2 }, { x: 8, z: 2 }, { x: -8, z: 6 }, { x: 2, z: 8 }],
  drop: { x: -2, z: -3 },
  big: { x: 0, z: 0 },
  warn: { x: 9, z: -1 },
} as const;

export interface EventScene { readonly p1: PlayerState; readonly p2: PlayerState; readonly island: IslandData; readonly level: number }

const pointAt = (s: EventScene, p: { readonly x: number; readonly z: number }): { readonly x: number; readonly y: number; readonly z: number } => ({ x: p.x, y: heightAt(s.island, p.x, p.z), z: p.z });

/** キーに対応する SimEvent。victoryFirework はイベントではなく launchFirework の呼び出し (null)。 */
export function eventFor(index: number, s: EventScene): SimEvent | null {
  const { p1, p2, level } = s;
  const at = { x: p1.x, y: p1.y, z: p1.z };
  switch (EVENT_NAMES[index]) {
    case 'dashStart': return { type: 'dashStart', id: 0, ...at, dirX: 1, dirZ: 0, firework: false };
    case 'dashHit': return { type: 'dashHit', attacker: 1, victim: 0, ...at, dirX: 1, dirZ: 0, power: 0.5 };
    case 'clash': return { type: 'clash', a: 0, b: 1, x: (p1.x + p2.x) / 2, y: p1.y, z: (p1.z + p2.z) / 2 };
    case 'burst': return { type: 'burst', id: 0, ...at, radius: BURST.radius };
    case 'land': return { type: 'land', id: 0, ...at, speed: 8 };
    case 'splash': return { type: 'splash', id: 0, x: p1.x, z: p1.z, waterY: level };
    case 'extinguish': return { type: 'extinguish', id: 0, x: p1.x, z: p1.z, waterY: level, by: 1, assistBy: null, landX: p1.x, landZ: p1.z, last: false, cause: 'water' };
    case 'fireworkExplosion': return { type: 'explosion', source: 'firework', by: 1, ...at, radius: 3.6, inWater: false };
    case 'meteorImpact': return { type: 'explosion', source: 'meteor', by: null, x: p1.x, y: heightAt(s.island, p1.x, p1.z), z: p1.z, radius: 3.6, inWater: false };
    case 'gust': return { type: 'gust', id: 2, x: p1.x, z: p1.z, radius: 3, hits: 1 };
    case 'itemPickup': return { type: 'itemPickup', id: 1, kind: 'oil', by: 0, ...at };
    case 'emberPickup': return { type: 'emberPickup', id: 1, by: 0, value: 12, big: false, ...pointAt(s, EMBER_SPOTS.small[0]), charge: 46 };
    case 'emberPickupBig': return { type: 'emberPickup', id: 2, by: 0, value: 50, big: true, ...pointAt(s, EMBER_SPOTS.big), charge: 100 };
    case 'emberDrop': return { type: 'emberDrop', from: 0, id: 3, ...at, value: 15 };
    case 'emberLost': return { type: 'emberLost', id: 4, x: WATER_SPOT.x, y: level - 0.2, z: WATER_SPOT.z };
    case 'emberWarn': return { type: 'emberWarn', id: 5, ...pointAt(s, EMBER_SPOTS.warn) };
    case 'chargeLevel': return { type: 'chargeLevel', id: 0, level: 2, up: true };
    case 'superRelease': return { type: 'superRelease', id: 0, ...at, radius: SUPER.radius };
    case 'superCancel': return { type: 'superCancel', id: 0 };
    case 'snuff': return { type: 'extinguish', id: 0, x: p1.x, z: p1.z, waterY: level, by: 1, assistBy: null, landX: p1.x, landZ: p1.z, last: false, cause: 'snuffed' };
    case 'lowFlame': return { type: 'lowFlame', id: 0 };
    case 'superHit': return { type: 'superHit', attacker: 0, victim: 1, x: p2.x, y: p2.y, z: p2.z, power: 0.6 };
    case 'bonfireOut': return { type: 'bonfireOut', id: 0, ...at };
    default: return null;
  }
}
