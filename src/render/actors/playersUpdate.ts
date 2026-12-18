// 毎フレームのプレイヤーの更新: 補間、姿勢、足元の印、ヒトダマ、連続して出るパーティクル (B-7、B-8、B-9)。
import { EMIT_COUNTS } from '../../config/feel/particles';
import { AURA, SNUFF } from '../../config/feel/decals';
import { POSE } from '../../config/feel/pose';
import { LIGHTS, PLAYER_COLORS } from '../../config/palette';
import { WATER } from '../../config/tuning';
import type { RenderFrame } from '../../contracts/render';
import { hash2 } from '../../shared/rng';
import { heightAt, normalAt } from '../../sim/heightfield';
import { chargeLevel, getPlayer } from '../../sim/players';
import { clamp01 } from '../../shared/math';
import { dawnWaterLevel } from '../../sim/tideMath';
import type { IslandData, PlayerState, RoundState } from '../../sim/types';

import { tickCadence, type ActorsCtx } from './actorsCtx';
import { trailKey } from './fxRouter';
import { applyModelView, placeFootRing, useLightAt } from './playerModel';
import { groundFn } from './rings';
import { blinkScale, hideAfterDeath, interpolatePlayer, isTeamMatch, teamRingTint, PLAYER_IDS, playerSlots, victoryMotion, type Pose } from './poseMath';

const MAX_DT = 0.1;
const RING_LIFT = 0.03;

interface Placed { readonly x: number; readonly y: number; readonly z: number; readonly facing: number }
interface Scene { readonly island: IslandData; readonly level: number; readonly fog: boolean; readonly victory: boolean; readonly teamed: boolean; readonly dt: number; readonly realTime: number }

function shakeOffset(realTime: number, id: number, active: boolean): { readonly x: number; readonly z: number } {
  if (!active) return { x: 0, z: 0 };
  const n = Math.floor(realTime * 60);
  return { x: (hash2(id + 11, n, 1) * 2 - 1) * POSE.hitstopJitter, z: (hash2(id + 13, n, 2) * 2 - 1) * POSE.hitstopJitter };
}

function emitFootFx(ctx: ActorsCtx, p: PlayerState, at: Placed, s: Scene): void {
  const speed = Math.hypot(p.vx, p.vz);
  const run = EMIT_COUNTS.runDust;
  if (p.grounded && !p.inWater && speed >= run.minSpeed) {
    for (let i = tickCadence(ctx, `run${p.id}`, s.dt, run.intervalSec); i > 0; i--) ctx.emitters.emit('dust', run.count, at.x, at.y + 0.1, at.z);
  }
  if (chargeLevel(p.charge) >= 3) {
    for (let i = tickCadence(ctx, `rise${p.id}`, s.dt, AURA.riseIntervalSec); i > 0; i--) {
      const a = (i * 2.399 + s.realTime * 3 + p.id) % (Math.PI * 2);
      ctx.emitters.emit('ember', EMIT_COUNTS.auraRise.ember, at.x + Math.cos(a) * 0.9, at.y + AURA.riseHeight, at.z + Math.sin(a) * 0.9);
    }
  }
  if (p.action === 'dash') ctx.emitters.emit(trailKey(p.id), EMIT_COUNTS.dashTrailPerFrame, at.x, at.y + 0.7, at.z);
  const steam = EMIT_COUNTS.underwaterSteam;
  if (p.inWater) {
    for (let i = tickCadence(ctx, `uw${p.id}`, s.dt, steam.intervalSec); i > 0; i--) ctx.emitters.emit('steam', steam.count, at.x, s.level, at.z);
  }
}

/** 足元の印: 陸なら足元リング、入水中 (または足場が水没) なら水中リング。生きている間はどちらか一方が必ず出る。 */
function placeIndicator(ctx: ActorsCtx, p: PlayerState, at: Placed, s: Scene): void {
  const model = ctx.models[p.id];
  if (model === undefined) return;
  const ground = heightAt(s.island, at.x, at.z);
  const color = PLAYER_COLORS[p.id] ?? 0xffffff;
  if (p.inWater || ground < s.level) {
    ctx.waterRings.show(p.id, at.x, at.z, s.level, color, p.drown / WATER.drownMax, s.realTime);
    placeFootRing(model, { visible: false, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, dashReady: true });
    return;
  }
  ctx.waterRings.hide(p.id);
  const n = normalAt(s.island, at.x, at.z);
  placeFootRing(model, { visible: true, x: at.x, y: ground + RING_LIFT, z: at.z, nx: n.x, ny: n.y, nz: n.z, dashReady: p.dashCd <= 0, teamTint: s.teamed ? teamRingTint(p.team) : null });
}

function hideIndicators(ctx: ActorsCtx, id: PlayerState['id']): void {
  const model = ctx.models[id];
  ctx.waterRings.hide(id);
  if (model !== undefined) placeFootRing(model, { visible: false, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, dashReady: true });
}

function updateGhost(ctx: ActorsCtx, p: PlayerState, s: Scene): void {
  const model = ctx.models[p.id];
  if (p.ghost === null || model === undefined) {
    ctx.ghosts.hide(p.id);
    model?.light.setVisible(false);
    return;
  }
  const baseY = Math.max(heightAt(s.island, p.ghost.x, p.ghost.z), s.level);
  const pos = ctx.ghosts.show(p.id, p.ghost, baseY, s.realTime);
  useLightAt(model, pos.x, pos.y, pos.z, LIGHTS.player.ghostRadius, LIGHTS.player.ghostIntensity);
  for (let i = tickCadence(ctx, `wisp${p.id}`, s.dt, EMIT_COUNTS.wisp.intervalSec); i > 0; i--) ctx.emitters.emit('wisp', EMIT_COUNTS.wisp.count, pos.x, pos.y, pos.z);
}

function updateOne(ctx: ActorsCtx, p: PlayerState, before: PlayerState, frame: RenderFrame, s: Scene): void {
  const model = ctx.models[p.id];
  if (model === undefined) return;
  const at = interpolatePlayer(before, p, frame.alpha);
  const ev = ctx.animator.evaluate(p, s.realTime, s.dt);
  const victory = s.victory && p.alive ? victoryMotion(s.realTime, p.id) : { offsetY: 0, yaw: 0 };
  const pose: Pose = victory.offsetY === 0 ? ev.pose : { ...ev.pose, offsetY: ev.pose.offsetY + victory.offsetY };
  const sinceDeath = ev.transient.sinceDeath;
  const shake = shakeOffset(s.realTime, p.id, ev.transient.frozen);
  applyModelView(model, {
    ...at, pose, footPhase: ev.footPhase, stride: Math.min(1, Math.hypot(p.vx, p.vz) / 7), blink: blinkScale(s.realTime, p.id * 7 + 1),
    flame: p.flame, alive: p.alive, visible: p.alive || (sinceDeath !== undefined && sinceDeath < hideAfterDeath(ev.transient.snuffed === true)),
    outK: ev.transient.snuffed === true && sinceDeath !== undefined ? clamp01(sinceDeath / SNUFF.lightOutSec) : 1,
    yawExtra: victory.yaw, fog: s.fog, realTime: s.realTime, shakeX: shake.x, shakeZ: shake.z,
  });
  if (p.alive) {
    placeIndicator(ctx, p, at, s);
    ctx.aura.update(p, at, groundFn(s.island, s.level), s.realTime);
    ctx.ghosts.hide(p.id);
    emitFootFx(ctx, p, at, s);
  } else {
    hideIndicators(ctx, p.id);
    ctx.aura.hide(p.id);
    updateGhost(ctx, p, s);
  }
}

export function sceneOf(curr: RoundState, frame: RenderFrame): Scene {
  return {
    island: curr.island, level: dawnWaterLevel(curr.tide.level, frame.dawn), fog: curr.config.whim === 'fog',
    teamed: isTeamMatch(curr.config.participants),
    victory: frame.cameraMode === 'finish' && curr.phase === 'ended',
    dt: Math.min(Math.max(frame.realDt, 0), MAX_DT), realTime: frame.realTime,
  };
}

/** 参加者全員を id のスロットへ更新する (players の添字は使わない。E-6)。 */
export function updatePlayers(ctx: ActorsCtx, frame: RenderFrame): void {
  const s = sceneOf(frame.curr, frame);
  const slots = playerSlots(frame.curr);
  for (const id of PLAYER_IDS) {
    const p = slots[id];
    if (p === null || p === undefined) continue;
    updateOne(ctx, p, getPlayer(frame.prev, id) ?? p, frame, s);
  }
}
