// 知覚: 高さの標本 (1回の判断で最大64点)、水際の推定、敵や水位の問い合わせ。sim の状態は読むだけ。
import { BOT_INTENT } from '../config/bots';
import { WATER_SINK } from '../config/world';
import { clamp01 } from '../shared/math';
import { heightAt } from '../sim/heightfield';
import { nextTideLevel } from '../sim/tideMath';
import type { IslandData, PlayerState, RoundState, Vec2 } from '../sim/types';
import { landAreaAbove } from '../sim/core';
import type { EdgeInfo } from './memory';
import { NO_EDGE } from './memory';

/** 高さの標本器。上限を超えたら直前の値を返す (数えるためのカウンタだけが変わる)。 */
export interface Sampler {
  readonly island: IslandData;
  readonly cap: number;
  used: number;
  last: number;
  height(x: number, z: number): number;
}

export function createSampler(island: IslandData, cap: number = BOT_INTENT.maxHeightSamples): Sampler {
  const s: Sampler = {
    island, cap, used: 0, last: 0,
    height(x, z) {
      if (s.used >= s.cap) return s.last;
      s.used += 1;
      s.last = heightAt(island, x, z);
      return s.last;
    },
  };
  return s;
}

function dirsOf(n: number): readonly Vec2[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return { x: Math.cos(a), z: Math.sin(a) };
  });
}

export const DIRS8: readonly Vec2[] = dirsOf(8);
export const DIRS16: readonly Vec2[] = dirsOf(16);

export interface Sample { readonly x: number; readonly z: number; readonly h: number; readonly r: number; readonly dir: number }
export interface Probe { readonly x: number; readonly z: number; readonly h: number; readonly samples: readonly Sample[] }

/** 中心 (center = false なら省く) と、方向 × 半径の標本。 */
export function probe(s: Sampler, x: number, z: number, radii: readonly number[], dirs: readonly Vec2[] = DIRS8, center = true): Probe {
  const samples: Sample[] = [];
  for (const r of radii) {
    dirs.forEach((d, i) => {
      const sx = x + d.x * r;
      const sz = z + d.z * r;
      samples.push({ x: sx, z: sz, h: s.height(sx, sz), r, dir: i });
    });
  }
  return { x, z, h: center ? s.height(x, z) : Number.NaN, samples };
}

export function isWet(h: number, level: number): boolean {
  return h < level - WATER_SINK;
}

/** 点から、標本のうち水中のものまでの最短距離。なければ Infinity。 */
export function wetDistance(p: Probe, x: number, z: number, level: number): number {
  let best = Infinity;
  for (const s of p.samples) {
    if (isWet(s.h, level)) best = Math.min(best, Math.hypot(s.x - x, s.z - z));
  }
  return best;
}

/** 水中の標本への向きの合成が、重みの合計のこの割合に満たなければ向きなしとする。 */
const EDGE_COHERENCE = 0.35;

/** 水際の推定。水中の標本への向きを距離の逆数で重ねる。 */
export function edgeOf(p: Probe, level: number): EdgeInfo {
  let sx = 0;
  let sz = 0;
  let weight = 0;
  let nearest = Infinity;
  for (const s of p.samples) {
    if (!isWet(s.h, level)) continue;
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    if (d < 1e-6) continue;
    sx += (s.x - p.x) / (d * d);
    sz += (s.z - p.z) / (d * d);
    weight += 1 / d;
    nearest = Math.min(nearest, d);
  }
  const len = Math.hypot(sx, sz);
  // 周りを水に囲まれている (向きが打ち消し合う) ときは、水際の向きを決められない。
  if (nearest === Infinity || len < EDGE_COHERENCE * weight) return NO_EDGE;
  return { dirX: sx / len, dirZ: sz / len, proximity: clamp01(1 - (nearest - 1) / 6) };
}

/** 生存していて、チームメイトでない相手。 */
export function enemiesOf(state: RoundState, me: PlayerState): readonly PlayerState[] {
  return state.players.filter((p) => p.alive && p.id !== me.id && p.team !== me.team);
}

/** 警告中または lookaheadSec 以内に来る次の水位。なければ null。 */
export function upcomingLevel(state: RoundState): number | null {
  const tide = state.tide;
  if (tide.suddenDeath) return null;
  if (tide.previewLevel !== null) return tide.previewLevel;
  if (tide.nextRiseAt - state.time <= BOT_INTENT.retreat.lookaheadSec) return nextTideLevel(tide);
  return null;
}

/** 今の水位と、近く来る水位の高い方。 */
export function dangerLevel(state: RoundState): number {
  const up = upcomingLevel(state);
  return up === null ? state.tide.level : Math.max(state.tide.level, up);
}

/** 退避の余裕 (u)。その水位より上の陸地が狭いときは小さくする。 */
export function retreatMargin(state: RoundState, level: number): number {
  const r = BOT_INTENT.retreat;
  return landAreaAbove(state.island, level) < r.smallLandArea ? r.marginSmallLand : r.margin;
}

export function distTo(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** 敵が自分の方を向いている角度の誤差 (ラジアン。0 = 正面)。 */
export function facingError(from: PlayerState, to: Vec2): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-9) return 0;
  const fx = -Math.sin(from.facing);
  const fz = -Math.cos(from.facing);
  return Math.acos(Math.max(-1, Math.min(1, (fx * dx + fz * dz) / len)));
}

/** ダッシュがすぐ撃てる状態か。 */
export function dashReady(p: PlayerState): boolean {
  return p.alive && p.grounded && !p.inWater && p.action === 'idle' && p.dashCd <= 0.05;
}
