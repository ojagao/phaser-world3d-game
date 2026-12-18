// 火種 (小)、大火種、大火種の予告 (光の柱と地面の輪)、拾われた火種の吸い込みの軌跡のプール (改訂9 1-9)。
// メッシュは作ったら使い回し、ラウンドをまたいで増やさない。大火種だけライトを持つ。
import { FRAME, TEX } from '../../config/assets';
import { EMBER_FX } from '../../config/feel/decals';
import type { QualityTier } from '../../contracts/render';
import type { EmberState, EmberWarnState, PlayerId } from '../../sim/types';
import { emberView, flightPosition, flightScale, warnView, type Vec3 } from './chargeView';
import { createRibbon, type GroundAt, type Ribbon } from './ringRibbon';
import type { Light, Mesh, World } from './worldTypes';

type Billboard = ReturnType<World['addBillboard']>;

const SPHERE_SEGMENTS = 8;
const FLIGHT_COLOR = 0xffe0a0;

interface SmallSlot { readonly core: Mesh; readonly corona: Billboard; id: number | null }
interface BigSlot { readonly core: Mesh; readonly corona: Billboard; readonly beam: Billboard; light: Light | null; id: number | null }
interface WarnSlot { readonly beam: Billboard; readonly ring: Ribbon; id: number | null }
interface Flight { readonly core: Mesh; active: boolean; t: number; from: Vec3; by: PlayerId; big: boolean }

export interface EmberPool {
  update(embers: readonly EmberState[], warns: readonly EmberWarnState[], ground: GroundAt, realTime: number, realDt: number, hooks: EmberHooks): void;
  /** 拾われた火種がプレイヤー by へ吸い込まれる軌跡を始める。 */
  fly(from: Vec3, by: PlayerId, big: boolean): void;
  setQuality(tier: QualityTier): void;
  hideAll(): void;
  /** いま見えている火種 (小と大)、予告、軌跡の数。確認用。 */
  readonly counts: () => { readonly small: number; readonly big: number; readonly warns: number; readonly flights: number };
}

export interface EmberHooks {
  /** プレイヤーの今の位置 (胴の高さ)。いなければ null。 */
  readonly playerAt: (id: PlayerId) => Vec3 | null;
  /** 軌跡の途中の尾 (プレイヤー色)。 */
  readonly trail: (by: PlayerId, x: number, y: number, z: number) => void;
  /** 軌跡が着いた。 */
  readonly arrive: (by: PlayerId, x: number, y: number, z: number) => void;
}

const sphere = (world: World, color: number, glow: number): Mesh =>
  world.addSphere(0, 0, 0, 0.5, TEX.atlas, FRAME.white, SPHERE_SEGMENTS).setTint(color).setLighting(false).setGlow(glow).setCastShadow(false).setVisible(false);

const corona = (world: World, color: number): Billboard =>
  world.addBillboard(0, 0, 0, TEX.atlas, FRAME.corona).setOrigin(0.5, 0.5).setUpright(false).setBlendMode('ADD').setLighting(false).setTint(color).setVisible(false);

function beam(world: World, color: number): Billboard {
  return world.addBillboard(0, 0, 0, TEX.atlas, FRAME.pSoft).setOrigin(0.5, 1).setUpright(true).setBlendMode('ADD').setLighting(false).setTint(color).setVisible(false);
}

const createSmall = (world: World): SmallSlot => ({ core: sphere(world, EMBER_FX.small.color, EMBER_FX.small.glow), corona: corona(world, EMBER_FX.small.color), id: null });
const createBig = (world: World): BigSlot => ({
  core: sphere(world, EMBER_FX.big.color, EMBER_FX.big.glow), corona: corona(world, EMBER_FX.big.color), beam: beam(world, EMBER_FX.big.color), light: null, id: null,
});
const createWarn = (world: World): WarnSlot => ({ beam: beam(world, EMBER_FX.warn.color), ring: createRibbon(world, 1), id: null });

/** id を持つスロットを返す。無ければ空きスロットへ割り当てる。無ければ null。 */
function slotFor<T extends { id: number | null }>(slots: readonly T[], id: number): T | null {
  return slots.find((s) => s.id === id) ?? slots.find((s) => s.id === null) ?? null;
}

export function createEmberPool(world: World, quality: QualityTier): EmberPool {
  const smalls = Array.from({ length: EMBER_FX.small.pool }, () => createSmall(world));
  const bigs = Array.from({ length: EMBER_FX.big.pool }, () => createBig(world));
  const warns = Array.from({ length: EMBER_FX.warn.pool }, () => createWarn(world));
  const flights: Flight[] = Array.from({ length: EMBER_FX.flight.pool }, () => ({
    core: sphere(world, FLIGHT_COLOR, EMBER_FX.small.glow), active: false, t: 0, from: { x: 0, y: 0, z: 0 }, by: 0, big: false,
  }));
  let tier = quality;
  let nextFlight = 0;
  const lightAllowed = (): boolean => tier !== 'low' && world.tiledLights;

  const hideSmall = (s: SmallSlot): void => { s.id = null; s.core.setVisible(false); s.corona.setVisible(false); };
  const hideBig = (s: BigSlot): void => { s.id = null; s.core.setVisible(false); s.corona.setVisible(false); s.beam.setVisible(false); s.light?.setVisible(false); };
  const hideWarn = (s: WarnSlot): void => { s.id = null; s.beam.setVisible(false); s.ring.setVisible(false); };
  const hideFlight = (f: Flight): void => { f.active = false; f.core.setVisible(false); };

  const placeSmall = (s: SmallSlot, e: EmberState, realTime: number): void => {
    const v = emberView(e, realTime);
    const d = v.radius * 2 * v.scale;
    s.id = e.id;
    s.core.setVisible(true).setPosition(e.x, v.y, e.z).setSize(d).setTint(v.color).setAlpha(v.alpha);
    s.corona.setVisible(true).setPosition(e.x, v.y, e.z).setSize(v.coronaSize * v.scale, v.coronaSize * v.scale).setTint(v.color).setAlpha(v.alpha * 0.8);
  };

  const ensureLight = (s: BigSlot): Light | null => {
    if (!lightAllowed()) return null;
    if (s.light === null) s.light = world.addLight(0, 0, 0, EMBER_FX.big.light.radius, EMBER_FX.big.color, EMBER_FX.big.light.intensity).setVisible(false);
    return s.light;
  };

  const placeBig = (s: BigSlot, e: EmberState, realTime: number): void => {
    const v = emberView(e, realTime);
    const d = v.radius * 2 * v.scale;
    const spec = EMBER_FX.big;
    s.id = e.id;
    s.core.setVisible(true).setPosition(e.x, v.y, e.z).setSize(d);
    s.corona.setVisible(true).setPosition(e.x, v.y, e.z).setSize(v.coronaSize * v.scale, v.coronaSize * v.scale).setRotation(realTime * 0.5);
    s.beam.setVisible(true).setPosition(e.x, e.groundY, e.z).setSize(spec.beamWidth, spec.beamHeight * v.scale).setAlpha(spec.beamAlpha);
    ensureLight(s)?.setPosition(e.x, v.y + 0.3, e.z).setIntensity(spec.light.intensity * v.scale).setVisible(true);
  };

  const placeWarn = (s: WarnSlot, w: EmberWarnState, ground: GroundAt, realTime: number): void => {
    const v = warnView(w, realTime);
    const spec = EMBER_FX.warn;
    s.id = w.id;
    s.beam.setVisible(true).setPosition(w.x, w.groundY, w.z).setSize(spec.beamWidth, spec.beamHeight * v.beamGrow).setAlpha(v.beamAlpha);
    s.ring.place(w.x, w.z, v.ringRadius, spec.ringWidth, ground, spec.lift);
    s.ring.setTint(spec.color);
    s.ring.setAlpha(v.ringAlpha);
    s.ring.setVisible(true);
  };

  const syncKind = <T extends { id: number | null }, S extends { readonly id: number }>(
    slots: readonly T[], items: readonly S[], hide: (slot: T) => void, place: (slot: T, item: S) => void,
  ): void => {
    for (const slot of slots) {
      if (slot.id !== null && !items.some((i) => i.id === slot.id)) hide(slot);
    }
    for (const item of items) {
      const slot = slotFor(slots, item.id);
      if (slot !== null) place(slot, item);
    }
  };

  const stepFlights = (dt: number, hooks: EmberHooks): void => {
    for (const f of flights) {
      if (!f.active) continue;
      f.t += dt;
      const to = hooks.playerAt(f.by);
      const k = f.t / EMBER_FX.flight.sec;
      if (to === null || k >= 1) {
        if (to !== null) hooks.arrive(f.by, to.x, to.y, to.z);
        hideFlight(f);
        continue;
      }
      const p = flightPosition(f.from, to, k);
      const d = (f.big ? EMBER_FX.big.radius : EMBER_FX.small.radius) * 2 * flightScale(k);
      f.core.setVisible(true).setPosition(p.x, p.y, p.z).setSize(d);
      hooks.trail(f.by, p.x, p.y, p.z);
    }
  };

  return {
    update(embers, warnList, ground, realTime, realDt, hooks) {
      syncKind(smalls, embers.filter((e) => !e.big), hideSmall, (s, e) => placeSmall(s, e, realTime));
      syncKind(bigs, embers.filter((e) => e.big), hideBig, (s, e) => placeBig(s, e, realTime));
      syncKind(warns, warnList, hideWarn, (s, w) => placeWarn(s, w, ground, realTime));
      stepFlights(realDt, hooks);
    },
    fly(from, by, big) {
      const f = flights.find((x) => !x.active) ?? flights[nextFlight++ % flights.length];
      if (f === undefined) return;
      Object.assign(f, { active: true, t: 0, from, by, big });
      f.core.setTint(big ? EMBER_FX.big.color : FLIGHT_COLOR).setVisible(true).setPosition(from.x, from.y, from.z);
    },
    setQuality(next) {
      tier = next;
      if (!lightAllowed()) for (const s of bigs) s.light?.setVisible(false);
    },
    hideAll() {
      smalls.forEach(hideSmall);
      bigs.forEach(hideBig);
      warns.forEach(hideWarn);
      flights.forEach(hideFlight);
    },
    counts: () => ({
      small: smalls.filter((s) => s.id !== null).length,
      big: bigs.filter((s) => s.id !== null).length,
      warns: warns.filter((s) => s.id !== null).length,
      flights: flights.filter((f) => f.active).length,
    }),
  };
}

/** 胴の高さの位置 (吸い込みの行き先)。 */
export const playerChest = (p: { readonly x: number; readonly y: number; readonly z: number }): Vec3 => ({ x: p.x, y: p.y + 0.9, z: p.z });
