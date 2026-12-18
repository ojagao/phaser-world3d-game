// 出来事 (SimEvent) → 演出コマンドの純粋な計画 (B-8、B-9)。phaser を import しない。
// 実行 (エミッタ、デカール、閃光、リングの操作) は index.ts と各プールが行う。
import { AURA, DECALS, EMBER_FX, FLASHES, RINGS, SUPER_FX } from '../../config/feel/decals';
import { EMIT_COUNTS, type EmitterKey } from '../../config/feel/particles';
import { SUPER_RELEASE_FX } from './superFx';
import { mixColor } from './worldTypes';
import type { PlayerId, SimEvent } from '../../sim/types';

export interface FxContext {
  readonly colorOf: (id: PlayerId) => number;
  readonly groundAt: (x: number, z: number) => number;
  readonly waterLevel: number;
  /** プレイヤーの今の位置 (位置を持たないイベント用)。分からなければ null。 */
  readonly posOf?: (id: PlayerId) => { readonly x: number; readonly y: number; readonly z: number } | null;
}

export type FlashKind = 'dashHit' | 'clash' | 'explosion' | 'emberBig' | 'levelUp' | 'superWindup' | 'superRelease';
/** FLASHES の値を置き換える (奥義の発動の閃光は FLASHES より短く小さい)。 */
export interface FlashOverride { readonly radius: number; readonly intensity: number; readonly sec: number; readonly sprite: number }
export type DecalKind = 'scorch' | 'splash';

export type FxCommand =
  | { readonly kind: 'emit'; readonly emitter: EmitterKey; readonly count: number; readonly x: number; readonly y: number; readonly z: number; readonly dirX?: number; readonly dirY?: number; readonly dirZ?: number }
  | { readonly kind: 'emitRing'; readonly emitter: EmitterKey; readonly count: number; readonly x: number; readonly y: number; readonly z: number; readonly radius: number }
  | { readonly kind: 'firework'; readonly count: number; readonly x: number; readonly y: number; readonly z: number; readonly color: number }
  | { readonly kind: 'ring'; readonly x: number; readonly y: number; readonly z: number; readonly radius: number; readonly color: number; readonly scale: number; readonly sec?: number }
  | { readonly kind: 'flash'; readonly flash: FlashKind; readonly x: number; readonly y: number; readonly z: number; readonly color: number; readonly override?: FlashOverride }
  | { readonly kind: 'decal'; readonly decal: DecalKind; readonly x: number; readonly z: number; readonly size: number; readonly tint: number }
  /** 拾われた火種がプレイヤー by へ吸い込まれる軌跡。 */
  | { readonly kind: 'flight'; readonly x: number; readonly y: number; readonly z: number; readonly by: PlayerId; readonly big: boolean };

const FALLBACK_COLOR = 0xffb060;
const WHITE = 0xffffff;
const SNUFF_SMOKE_HEIGHT = 0.8;
const GUST_COLOR = 0xbfd8ff;
const CLASH_RING_RADIUS = 3;

export const trailKey = (id: PlayerId): EmitterKey => `trail${id}` as EmitterKey;

const emit = (emitter: EmitterKey, count: number, x: number, y: number, z: number, dir?: { readonly x: number; readonly y: number; readonly z: number }): FxCommand =>
  dir ? { kind: 'emit', emitter, count, x, y, z, dirX: dir.x, dirY: dir.y, dirZ: dir.z } : { kind: 'emit', emitter, count, x, y, z };

const colorOf = (c: FxContext, id: PlayerId | null): number => (id === null ? FALLBACK_COLOR : c.colorOf(id));

type EventOf<K extends SimEvent['type']> = Extract<SimEvent, { type: K }>;
type Handlers = { readonly [K in SimEvent['type']]: (e: EventOf<K>, c: FxContext) => readonly FxCommand[] };

/** 吹き消し: 水しぶきは出さない。煙がひと吹き上がる。 */
function snuffed(e: EventOf<'extinguish'>, c: FxContext): readonly FxCommand[] {
  const y = Math.max(c.groundAt(e.x, e.z), c.waterLevel) + SNUFF_SMOKE_HEIGHT;
  return [
    emit('smoke', EMIT_COUNTS.snuff.smoke, e.x, y, e.z, { x: 0, y: 1, z: 0 }),
    emit('spark', EMIT_COUNTS.snuff.spark, e.x, y, e.z),
  ];
}

const HANDLERS: Handlers = {
  dashStart: (e) => [emit('dust', EMIT_COUNTS.dashStartDust, e.x, e.y + 0.1, e.z, { x: -e.dirX, y: 0.15, z: -e.dirZ })],
  waterSkip: (e, c) => [emit('splash', EMIT_COUNTS.recover.splash, e.x, c.waterLevel + 0.1, e.z)],
  dashHit: (e) => {
    const n = EMIT_COUNTS.dashHit;
    return [
      emit('spark', n.spark, e.x, e.y + 0.6, e.z),
      emit(trailKey(e.attacker), n.trail, e.x, e.y + 0.6, e.z),
      { kind: 'flash', flash: 'dashHit', x: e.x, y: e.y + 1, z: e.z, color: FLASHES.dashHit.color },
    ];
  },
  clash: (e) => [
    emit('spark', EMIT_COUNTS.clash.spark, e.x, e.y + 0.6, e.z),
    emit('dust', EMIT_COUNTS.clash.dust, e.x, e.y + 0.1, e.z),
    { kind: 'flash', flash: 'clash', x: e.x, y: e.y + 1, z: e.z, color: FLASHES.clash.color },
    { kind: 'ring', x: e.x, y: e.y + 0.3, z: e.z, radius: CLASH_RING_RADIUS, color: WHITE, scale: 1 },
  ],
  burst: (e, c) => [
    { kind: 'emitRing', emitter: 'dust', count: EMIT_COUNTS.burst.dust, x: e.x, y: e.y + 0.1, z: e.z, radius: e.radius },
    emit('spark', EMIT_COUNTS.burst.spark, e.x, e.y + 0.4, e.z),
    { kind: 'ring', x: e.x, y: e.y + 0.3, z: e.z, radius: e.radius, color: c.colorOf(e.id), scale: 1 },
  ],
  burstHit: (e) => [emit('spark', 6, e.x, e.y + 0.6, e.z)],
  land: (e) => [emit('dust', EMIT_COUNTS.land.dust, e.x, e.y + 0.1, e.z)],
  splash: (e) => [emit('splash', EMIT_COUNTS.splash.splash, e.x, e.waterY, e.z), emit('steam', EMIT_COUNTS.splash.steam, e.x, e.waterY, e.z)],
  recover: (e, c) => [emit('splash', EMIT_COUNTS.recover.splash, e.x, c.waterLevel + 0.1, e.z)],
  extinguish: (e, c) => {
    if (e.cause === 'snuffed') return snuffed(e, c);
    return [
      emit('steam', EMIT_COUNTS.extinguish.steam, e.x, e.waterY, e.z),
      emit('splash', EMIT_COUNTS.extinguish.splash, e.x, e.waterY, e.z),
      { kind: 'decal', decal: 'splash', x: e.landX, z: e.landZ, size: DECALS.splash.size, tint: e.by === null ? DECALS.splash.selfTint : c.colorOf(e.by) },
    ];
  },
  tideWarning: () => [],
  tideRise: () => [],
  suddenDeath: () => [],
  bonfireOut: (e) => [emit('steam', EMIT_COUNTS.bonfireOut.steam, e.x, e.y + 1.2, e.z)],
  itemSpawn: (e) => [emit('spark', 6, e.x, e.y + 0.7, e.z)],
  itemPickup: (e) => [
    emit(trailKey(e.by), EMIT_COUNTS.itemPickup.trail, e.x, e.y + 0.7, e.z),
    emit('spark', EMIT_COUNTS.itemPickup.spark, e.x, e.y + 0.7, e.z),
  ],
  itemLost: (e, c) => [emit('splash', 6, e.x, Math.max(e.y, c.waterLevel) + 0.1, e.z)],
  meteorWarn: () => [],
  explosion: (e, c) => {
    const out: FxCommand[] = [];
    if (e.source === 'firework') {
      out.push({ kind: 'firework', count: EMIT_COUNTS.fireworkExplosion.firework, x: e.x, y: e.y + 0.8, z: e.z, color: colorOf(c, e.by) });
      out.push(emit('spark', EMIT_COUNTS.fireworkExplosion.spark, e.x, e.y + 0.8, e.z));
      out.push(emit('dust', EMIT_COUNTS.fireworkExplosion.dust, e.x, e.y + 0.1, e.z));
    } else {
      out.push(emit('spark', EMIT_COUNTS.meteorImpact.spark, e.x, e.y + 0.4, e.z));
      out.push(emit('dust', EMIT_COUNTS.meteorImpact.dust, e.x, e.y + 0.1, e.z));
      if (e.inWater) out.push(emit('splash', EMIT_COUNTS.meteorImpact.splash, e.x, c.waterLevel + 0.1, e.z));
    }
    out.push({ kind: 'flash', flash: 'explosion', x: e.x, y: e.y + 1.5, z: e.z, color: FLASHES.explosion.color });
    out.push({ kind: 'ring', x: e.x, y: e.y + 0.3, z: e.z, radius: e.radius, color: colorOf(c, e.by), scale: 1 });
    if (!e.inWater) out.push({ kind: 'decal', decal: 'scorch', x: e.x, z: e.z, size: DECALS.scorch.size, tint: DECALS.scorch.tint });
    return out;
  },
  explosionHit: () => [],
  gust: (e, c) => [
    emit('wisp', EMIT_COUNTS.wisp.gust, e.x, Math.max(c.groundAt(e.x, e.z), c.waterLevel) + 1.2, e.z),
    { kind: 'ring', x: e.x, y: Math.max(c.groundAt(e.x, e.z), c.waterLevel) + 1.2, z: e.z, radius: e.radius, color: GUST_COLOR, scale: RINGS.gustScale },
  ],
  emberSpawn: (e) => [emit('spark', EMIT_COUNTS.emberSpawn.spark, e.x, e.y + 0.5, e.z)],
  emberWarn: (e) => [{ kind: 'ring', x: e.x, y: e.y + 0.3, z: e.z, radius: EMBER_FX.warn.ringRadius * 1.6, color: EMBER_FX.warn.color, scale: 1 }],
  emberPickup: (e, c) => {
    const n = EMIT_COUNTS.emberPickup;
    const out: FxCommand[] = [
      emit('spark', e.big ? n.bigSpark : n.spark, e.x, e.y + 0.5, e.z),
      emit('ember', e.big ? n.bigEmber : n.ember, e.x, e.y + 0.5, e.z),
      { kind: 'flight', x: e.x, y: e.y + 0.5, z: e.z, by: e.by, big: e.big },
    ];
    if (e.big) {
      out.push({ kind: 'flash', flash: 'emberBig', x: e.x, y: e.y + 1, z: e.z, color: FLASHES.emberBig.color });
      out.push({ kind: 'ring', x: e.x, y: e.y + 0.3, z: e.z, radius: 4, color: EMBER_FX.big.color, scale: 1 });
    }
    return out;
  },
  emberDrop: (e) => [emit('spark', EMIT_COUNTS.emberDrop.spark, e.x, e.y + 0.5, e.z)],
  emberLost: (e, c) => [emit('splash', EMIT_COUNTS.emberLost.splash, e.x, Math.max(e.y, c.waterLevel) + 0.1, e.z)],
  chargeLevel: (e, c) => {
    const at = c.posOf?.(e.id) ?? null;
    if (at === null) return [];
    if (!e.up) return [emit('spark', 4, at.x, at.y + 0.8, at.z)];
    const color = mixColor(c.colorOf(e.id), AURA.mixColor, AURA.mixAmount);
    return [
      emit('spark', EMIT_COUNTS.levelUp.spark, at.x, at.y + 0.8, at.z),
      emit('ember', EMIT_COUNTS.levelUp.ember, at.x, at.y + 0.3, at.z),
      { kind: 'flash', flash: 'levelUp', x: at.x, y: at.y + 1.2, z: at.z, color },
      { kind: 'ring', x: at.x, y: at.y + 0.2, z: at.z, radius: AURA.levelUpRing, color, scale: 1 },
    ];
  },
  lowFlame: (e, c) => {
    const at = c.posOf?.(e.id) ?? null;
    return at === null ? [] : [emit('spark', EMIT_COUNTS.lowFlame.spark, at.x, at.y + 1, at.z)];
  },
  superWindup: (e, c) => [
    emit('spark', EMIT_COUNTS.superWindup.spark, e.x, e.y + 0.4, e.z),
    { kind: 'flash', flash: 'superWindup', x: e.x, y: e.y + 1, z: e.z, color: FLASHES.superWindup.color },
  ],
  superCancel: (e, c) => {
    const at = c.posOf?.(e.id) ?? null;
    if (at === null) return [];
    return [emit('spark', EMIT_COUNTS.superCancel.spark, at.x, at.y + 0.8, at.z), emit('smoke', EMIT_COUNTS.superCancel.smoke, at.x, at.y + 0.9, at.z, { x: 0, y: 1, z: 0 })];
  },
  superRelease: (e, c) => {
    const n = EMIT_COUNTS.superRelease;
    const r = SUPER_RELEASE_FX;
    return [
      { kind: 'ring', x: e.x, y: e.y + 0.3, z: e.z, radius: e.radius, color: c.colorOf(e.id), scale: 1, sec: r.ringSec },
      { kind: 'ring', x: e.x, y: e.y + 0.3, z: e.z, radius: e.radius, color: WHITE, scale: SUPER_FX.innerRingScale, sec: r.innerRingSec },
      { kind: 'flash', flash: 'superRelease', x: e.x, y: e.y + 1, z: e.z, color: FLASHES.superRelease.color, override: r.flash },
      emit('spark', n.spark, e.x, e.y + 0.8, e.z),
      emit('ember', n.ember, e.x, e.y + 0.4, e.z),
      // 範囲 (e.radius) の縁に火の粉と火種の粒を輪にして出す: 衝撃波がどこまで届くかを読ませる
      { kind: 'emitRing', emitter: 'spark', count: r.rimSpark, x: e.x, y: e.y + 0.3, z: e.z, radius: e.radius },
      { kind: 'emitRing', emitter: 'ember', count: r.rimEmber, x: e.x, y: e.y + 0.3, z: e.z, radius: e.radius },
      { kind: 'firework', count: n.firework, x: e.x, y: e.y + 1.2, z: e.z, color: c.colorOf(e.id) },
      { kind: 'emitRing', emitter: 'dust', count: n.dust, x: e.x, y: e.y + 0.1, z: e.z, radius: e.radius * 0.8 },
      { kind: 'decal', decal: 'scorch', x: e.x, z: e.z, size: DECALS.superScorch.size, tint: DECALS.superScorch.tint },
    ];
  },
  superHit: (e) => [
    emit('spark', EMIT_COUNTS.superHit.spark, e.x, e.y + 0.6, e.z),
    { kind: 'flash', flash: 'dashHit', x: e.x, y: e.y + 1, z: e.z, color: FLASHES.dashHit.color },
  ],
  roundEnd: () => [],
};

/** ハンドラを持つ SimEvent の種類 (すべての種類に対応しているかのテストに使う)。 */
export const FX_EVENT_TYPES: readonly string[] = Object.keys(HANDLERS);

/** 1つのイベントの演出。知らない種類や壊れた値でも例外にしない。 */
export function planFx(event: SimEvent, ctx: FxContext): readonly FxCommand[] {
  const handler = (HANDLERS as Readonly<Record<string, ((e: SimEvent, c: FxContext) => readonly FxCommand[]) | undefined>>)[event?.type];
  return handler ? handler(event, ctx) : [];
}

const MAX_FIRES_PER_ADVANCE = 3;

/** 一定間隔の発生。acc に dt を足し、interval ごとに 1 回発火する (停止明けでも上限 3 回)。 */
export function advanceCadence(acc: number, dt: number, interval: number): { readonly acc: number; readonly fires: number } {
  const total = acc + dt;
  const fires = Math.floor(total / interval);
  return { acc: fires > 0 ? total - fires * interval : total, fires: Math.min(fires, MAX_FIRES_PER_ADVANCE) };
}
