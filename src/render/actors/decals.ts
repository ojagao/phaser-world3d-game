// 戦いの跡 (ひび、焦げ跡、飛沫。リングバッファ 40 枚) と、かがり火の回復の輪 (B-9)。
// デカールに setGlow は付けない (G-8)。足元リングは playerModel、予告の点は meteors が持つ。
import { FRAME, TEX } from '../../config/assets';
import { DECALS } from '../../config/feel/decals';
import { hash2 } from '../../shared/rng';
import { heightAt, normalAt, slopeAngleAt } from '../../sim/heightfield';
import type { BonfireState, IslandData } from '../../sim/types';
import type { DecalKind } from './fxRouter';
import type { Mesh, World } from './worldTypes';

const DEG = 180 / Math.PI;
const TRAIL_LIFT = 0.03;
const RING_LIFT = 0.03;

export interface TrailPlacement { readonly x: number; readonly y: number; readonly z: number; readonly nx: number; readonly ny: number; readonly nz: number }

/** 地面高が 水位 − 0.1 より低ければ水没 (B-9)。 */
export const isSubmerged = (groundY: number, level: number): boolean => groundY < level - DECALS.submergeMargin;

/** 戦いの跡を置ける位置。水没している、または斜面が 32° を超えるなら null。 */
export function trailPlacement(island: IslandData, x: number, z: number, level: number): TrailPlacement | null {
  const ground = heightAt(island, x, z);
  if (isSubmerged(ground, level)) return null;
  if (slopeAngleAt(island, x, z) * DEG > DECALS.maxTrailSlopeDeg) return null;
  const n = normalAt(island, x, z);
  return { x, y: ground + TRAIL_LIFT, z, nx: n.x, ny: n.y, nz: n.z };
}

/** 最大 max 個のリングバッファ。あふれたら古いものを返す (呼び出し側が destroy する)。 */
export interface RingBuffer<T> {
  push(item: T): T | null;
  /** 条件に合うものを取り除いて返す。 */
  removeWhere(pred: (item: T) => boolean): readonly T[];
  clear(): readonly T[];
  readonly size: () => number;
  readonly items: () => readonly T[];
}

export function createRingBuffer<T>(max: number): RingBuffer<T> {
  let list: readonly T[] = [];
  return {
    push(item) {
      const next = [...list, item];
      const evicted = next.length > max ? next[0] ?? null : null;
      list = next.length > max ? next.slice(next.length - max) : next;
      return evicted;
    },
    removeWhere(pred) {
      const removed = list.filter(pred);
      if (removed.length > 0) list = list.filter((i) => !pred(i));
      return removed;
    },
    clear() {
      const old = list;
      list = [];
      return old;
    },
    size: () => list.length,
    items: () => list,
  };
}

interface TrailDecal { readonly mesh: Mesh; readonly x: number; readonly z: number }

export interface Decals {
  /** 戦いの跡を 1 枚置く。置けない位置なら何もしない。 */
  addTrail(kind: DecalKind, x: number, z: number, size: number, tint: number, island: IslandData, level: number): boolean;
  /** 水没した跡を壊す。 */
  cullSubmerged(island: IslandData, level: number): void;
  clearTrails(): void;
  trailCount(): number;
  /** かがり火の足元の輪を置き直す (ラウンドの開始)。 */
  buildBonfireRings(bonfires: readonly BonfireState[]): void;
  /** 点灯中だけ表示する。 */
  updateBonfireRings(bonfires: readonly BonfireState[]): void;
}

const FRAME_OF: Readonly<Record<DecalKind, string>> = { scorch: DECALS.scorch.frame, splash: DECALS.splash.frame };

export function createDecals(world: World): Decals {
  const trails = createRingBuffer<TrailDecal>(DECALS.trailMax);
  const rings: { readonly mesh: Mesh; shown: boolean }[] = [];
  const destroyAll = (list: readonly TrailDecal[]): void => { for (const t of list) t.mesh.destroy(); };
  const ensureRings = (n: number): void => {
    while (rings.length < n) {
      const mesh = world.addDecal(0, 0, 0, 0, 1, 0, DECALS.recoverRing.size, TEX.atlas, FRAME.dRing, 0)
        .setTint(DECALS.recoverRing.tint).setLighting(false).setAlpha(DECALS.recoverRing.alpha).setVisible(false);
      rings.push({ mesh, shown: false });
    }
  };
  return {
    addTrail(kind, x, z, size, tint, island, level) {
      const p = trailPlacement(island, x, z, level);
      if (p === null) return false;
      const rotation = hash2(7, Math.round(x * 10), Math.round(z * 10)) * Math.PI * 2;
      const mesh = world.addDecal(p.x, p.y, p.z, p.nx, p.ny, p.nz, size, TEX.atlas, FRAME_OF[kind], rotation).setTint(tint);
      const evicted = trails.push({ mesh, x, z });
      if (evicted !== null) evicted.mesh.destroy();
      return true;
    },
    cullSubmerged(island, level) {
      destroyAll(trails.removeWhere((t) => isSubmerged(heightAt(island, t.x, t.z), level)));
    },
    clearTrails() { destroyAll(trails.clear()); },
    trailCount: () => trails.size(),
    buildBonfireRings(bonfires) {
      ensureRings(bonfires.length);
      rings.forEach((r, i) => {
        const b = bonfires[i];
        if (b === undefined) { r.mesh.setVisible(false); r.shown = false; return; }
        r.mesh.setPosition(b.x, b.groundY + RING_LIFT, b.z).setVisible(b.lit);
        r.shown = b.lit;
      });
    },
    updateBonfireRings(bonfires) {
      rings.forEach((r, i) => {
        const lit = bonfires[i]?.lit === true;
        if (r.shown === lit) return;
        r.shown = lit;
        r.mesh.setVisible(lit);
      });
    },
  };
}
