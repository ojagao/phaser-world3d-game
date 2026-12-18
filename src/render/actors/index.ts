// 役者: プレイヤー、ヒトダマ、アイテム、流星、リング、パーティクル、デカール、閃光 (F-12)。
// World3D は 1 つを使い回す前提で、プールを作ったら生成と破棄を繰り返さず setVisible で使い回す (G-10)。
import type Phaser from 'phaser';
import type { Actors, RenderFrame, QualityTier } from '../../contracts/render';
import { FLASHES } from '../../config/feel/decals';
import { EMIT_COUNTS } from '../../config/feel/particles';
import { PLAYER_COLORS } from '../../config/palette';
import { heightAt } from '../../sim/heightfield';
import { getPlayer } from '../../sim/players';
import type { PlayerId, RoundState } from '../../sim/types';
import { tickCadence, type ActorsCtx } from './actorsCtx';
import { createAuraPool } from './aura';
import { createDecals } from './decals';
import { createEmberPool, playerChest } from './embers';
import { createFlashPool } from './flashes';
import { planFx, trailKey, type FxCommand, type FxContext } from './fxRouter';
import { createGhostModels } from './ghostModel';
import { createItemPool } from './items';
import { createMeteorPool } from './meteors';
import { createEmitters } from './particles';
import { createAnimator } from './playerAnim';
import { createPlayerModel, followBody, resetModel } from './playerModel';
import { PLAYER_IDS, playerSlots } from './poseMath';
import { updatePlayers } from './playersUpdate';
import { createRingPool, groundFn } from './rings';
import { createWaterRings } from './waterRings';
import type { Emitter, Light, Mesh, World } from './worldTypes';

export interface ActorsOptions { readonly quality: QualityTier }

/** テストと sandbox が状態を確かめるための読み取り専用の窓。 */
export interface ActorsDebug {
  readonly emitterCount: number;
  readonly trailCount: number;
  readonly models: readonly { readonly id: PlayerId; readonly visible: boolean; readonly x: number; readonly y: number; readonly z: number; readonly footRingShown: boolean; readonly waterRingShown: boolean; readonly ghostShown: boolean }[];
}
export interface ActorsHandle extends Actors { debug(): ActorsDebug }

const MAX_DT = 0.1;
const EMBER_HEIGHT = 2.3;
const FIREWORK_FLASH = { radius: 8, intensity: 3, sec: 0.3 } as const;

function runCommand(ctx: ActorsCtx, state: RoundState, cmd: FxCommand): void {
  const e = ctx.emitters;
  switch (cmd.kind) {
    case 'emit': e.emit(cmd.emitter, cmd.count, cmd.x, cmd.y, cmd.z, cmd.dirX === undefined ? undefined : { x: cmd.dirX, y: cmd.dirY ?? 0, z: cmd.dirZ ?? 0 }); break;
    case 'emitRing': e.emitRing(cmd.emitter, cmd.count, cmd.x, cmd.y, cmd.z, cmd.radius); break;
    case 'firework': e.firework(cmd.count, cmd.x, cmd.y, cmd.z, cmd.color); break;
    case 'ring': ctx.rings.fire(cmd.x, cmd.z, cmd.radius, cmd.color, cmd.scale, groundFn(state.island, state.tide.level), cmd.sec); break;
    case 'flash': {
      const f = cmd.override ?? FLASHES[cmd.flash];
      ctx.flashes.fire(cmd.x, cmd.y, cmd.z, f.radius, cmd.color, f.intensity, f.sec, 'sprite' in f ? f.sprite : 0);
      break;
    }
    case 'flight': ctx.embers.fly({ x: cmd.x, y: cmd.y, z: cmd.z }, cmd.by, cmd.big); break;
    case 'decal': ctx.decals.addTrail(cmd.decal, cmd.x, cmd.z, cmd.size, cmd.tint, state.island, state.tide.level); break;
  }
}

function runEvents(ctx: ActorsCtx, frame: RenderFrame): void {
  const { curr } = frame;
  const fx: FxContext = {
    colorOf: (id) => PLAYER_COLORS[id] ?? 0xffffff,
    groundAt: (x, z) => heightAt(curr.island, x, z),
    waterLevel: curr.tide.level,
    posOf: (id) => getPlayer(curr, id),
  };
  for (const event of frame.events) {
    for (const cmd of planFx(event, fx)) runCommand(ctx, curr, cmd);
  }
}

function updateWorldProps(ctx: ActorsCtx, curr: RoundState, frame: RenderFrame, dt: number): void {
  const { emitters } = ctx;
  ctx.items.update(curr.items, frame.realTime, dt, (x, y, z) => emitters.emit('spark', 1, x, y, z));
  ctx.embers.update(curr.embers, curr.emberWarns, groundFn(curr.island, curr.tide.level), frame.realTime, dt, {
    playerAt: (id) => { const p = getPlayer(curr, id); return p === null ? null : playerChest(p); },
    trail: (by, x, y, z) => emitters.emit(trailKey(by), 1, x, y, z),
    arrive: (_by, x, y, z) => emitters.emit('spark', EMIT_COUNTS.flightArrive.spark, x, y, z),
  });
  ctx.meteors.update(curr.meteors, curr.island, curr.tide.level, frame.realTime, (x, y, z) => emitters.emit('meteorTrail', EMIT_COUNTS.meteorFall.meteorTrail, x, y, z));
  ctx.decals.updateBonfireRings(curr.bonfires);
  ctx.decals.cullSubmerged(curr.island, curr.tide.level);
  for (const b of curr.bonfires) {
    if (!b.lit) continue;
    for (let i = tickCadence(ctx, `ember${b.id}`, dt, EMIT_COUNTS.bonfire.intervalSec); i > 0; i--) emitters.emit('ember', EMIT_COUNTS.bonfire.ember, b.x, b.groundY + EMBER_HEIGHT, b.z);
  }
  ctx.rings.update(dt);
  ctx.flashes.update(dt);
}

function hideEverything(ctx: ActorsCtx): void {
  ctx.rings.hideAll();
  ctx.flashes.hideAll();
  ctx.items.hideAll();
  ctx.embers.hideAll();
  ctx.aura.hideAll();
  ctx.meteors.hideAll();
  ctx.ghosts.hideAll();
  ctx.waterRings.hideAll();
  ctx.decals.clearTrails();
  ctx.cadence.clear();
  ctx.animator.reset();
}

function placeInitial(ctx: ActorsCtx, state: RoundState): void {
  for (const id of PLAYER_IDS) {
    const p = getPlayer(state, id);
    const model = ctx.models[id];
    if (p !== null && model !== undefined) model.root.setPosition(p.x, p.y, p.z).setRotation(0, p.facing, 0);
  }
}

export function createActors(_scene: Phaser.Scene, world: World, opts: ActorsOptions): ActorsHandle {
  const meshesBefore = new Set<Mesh>(world.meshes);
  const lightsBefore = new Set<Light>(world.lights);
  const emittersBefore = new Set<Emitter>(world.emitters);
  const ctx: ActorsCtx = {
    world,
    models: PLAYER_IDS.map((id) => createPlayerModel(world, id)),
    ghosts: createGhostModels(world),
    items: createItemPool(world, opts.quality),
    embers: createEmberPool(world, opts.quality),
    aura: createAuraPool(world),
    meteors: createMeteorPool(world),
    rings: createRingPool(world),
    waterRings: createWaterRings(world),
    flashes: createFlashPool(world),
    decals: createDecals(world),
    emitters: createEmitters(world, opts.quality),
    animator: createAnimator(),
    cadence: new Map(),
  };
  let paused = false;
  let built = false;

  const buildRound = (state: RoundState): void => {
    hideEverything(ctx);
    const slots = playerSlots(state);
    for (const id of PLAYER_IDS) {
      const p = slots[id] ?? null;
      const model = ctx.models[id];
      if (model === undefined) continue;
      resetModel(model, p !== null, p?.isBot === true);
      ctx.waterRings.setBot(id, p?.isBot === true);
      followBody(model);
      if (p === null) model.light.setVisible(false);
    }
    ctx.decals.buildBonfireRings(state.bonfires);
    placeInitial(ctx, state);
    built = true;
  };

  return {
    buildRound,
    update(frame) {
      if (!built) buildRound(frame.curr);
      if (paused || frame.paused) return;
      const dt = Math.min(Math.max(frame.realDt, 0), MAX_DT);
      ctx.animator.setFrozen(frame.frozen);
      ctx.animator.noteEvents(frame.events, frame.realTime, (id) => getPlayer(frame.curr, id));
      runEvents(ctx, frame);
      updatePlayers(ctx, frame);
      updateWorldProps(ctx, frame.curr, frame, dt);
    },
    launchFirework(x, y, z, color) {
      ctx.emitters.firework(EMIT_COUNTS.victoryFirework.firework, x, y, z, color);
      ctx.flashes.fire(x, y, z, FIREWORK_FLASH.radius, color, FIREWORK_FLASH.intensity, FIREWORK_FLASH.sec);
    },
    setQuality(tier) {
      ctx.emitters.setQuality(tier);
      ctx.items.setQuality(tier);
      ctx.embers.setQuality(tier);
    },
    setPaused(p) {
      paused = p;
      ctx.emitters.setPaused(p);
    },
    debug: () => ({
      emitterCount: ctx.emitters.all.length,
      trailCount: ctx.decals.trailCount(),
      models: ctx.models.map((m) => ({
        id: m.id, visible: m.memo.rootShown === true, x: m.root.x, y: m.root.y, z: m.root.z,
        footRingShown: m.memo.ringShown === true, waterRingShown: ctx.waterRings.isShown(m.id), ghostShown: ctx.ghosts.isShown(m.id),
      })),
    }),
    destroy() {
      ctx.decals.clearTrails();
      for (const m of world.meshes.filter((x) => !meshesBefore.has(x))) m.destroy();
      for (const l of world.lights.filter((x) => !lightsBefore.has(x))) world.removeLight(l);
      for (const e of world.emitters.filter((x) => !emittersBefore.has(x))) e.destroy();
    },
  };
}

