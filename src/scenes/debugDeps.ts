// デバッグ用フック (H-3) が読む・操作する口を Runtime から組み立てる。
import type { DebugDeps, PerfView, RoundView } from '../app/debugApi';
import { dispatch, isAttract, type Runtime } from './runtime';
import { advanceSync } from './frame';
import { applyQualitySetting } from './sessionControl';
import { chargeLevel } from '../sim/players';
import { setSpeed } from '../app/simClock';
import type { ScreenPoint } from '../contracts/render';

export const GAME_VERSION = '0.1.0';
const scratch: ScreenPoint = { x: 0, y: 0, depth: 0, onScreen: false };   // 使い回し (E-4 の例外3)

function roundView(rt: Runtime): RoundView | null {
  const s = rt.session;
  if (s === null || isAttract(rt) || rt.pending !== null) return null;
  const c = s.curr;
  return {
    time: c.time, tick: c.tick, phase: c.phase,
    tide: { stage: c.tide.stage, level: c.tide.level, warning: c.tide.warning, suddenDeath: c.tide.suddenDeath },
    players: c.players.map((p) => ({ id: p.id, alive: p.alive, isBot: p.isBot, x: p.x, y: p.y, z: p.z, flame: p.flame, charge: p.charge, chargeLevel: chargeLevel(p.charge), action: p.action, inWater: p.inWater })),
    items: c.items.length, embers: c.embers.length, bigEmbers: c.embers.filter((e) => e.big).length, emberWarns: c.emberWarns.length, meteors: c.meteors.length, bonfiresLit: c.bonfires.filter((b) => b.lit).length,
    eventCounts: { ...rt.eventCounts },
  };
}

function perfView(rt: Runtime): PerfView {
  const stats = rt.stage.getStats();
  const world = rt.stage.world;
  return {
    fps: rt.fps, frameMs: rt.frameMs, drawCalls: stats.drawCalls, lightsDrawn: stats.lightsDrawn, lightsDropped: stats.lightsDropped,
    tiledLights: stats.tiledLights, quality: stats.quality, meshes: world.meshes.length, lights: world.lights.length, emitters: world.emitters.length,
  };
}

export function createDebugDeps(rt: Runtime, getErrors: () => string[], quickStartDefaults: DebugDeps['quickStartDefaults']): DebugDeps {
  return {
    version: GAME_VERSION,
    isReady: () => rt.ready,
    getFlow: () => ({ screen: rt.flow.screen, paused: rt.flow.pause !== null, mode: rt.flow.mode, cursor: rt.flow.cursor, introCountdown: rt.flow.introCountdown }),
    getRound: () => roundView(rt),
    getMatch: () => {
      const m = rt.flow.match;
      return m === null ? null : { roundIndex: m.roundIndex, scores: [...m.scores], finished: m.finished, winners: [...m.winners] };
    },
    getPerf: () => perfView(rt),
    getErrors,
    worldToScreen: (x, y, z) => {
      const p = rt.stage.worldToScreen(x, y, z, scratch);
      return { x: p.x, y: p.y, onScreen: p.onScreen };
    },
    quickStartDefaults,
    quickStart: (config, bindings) => { dispatch(rt, { type: 'quickStart', config, bindings }); },
    setAutopilot: (on) => { rt.autopilot = on; },
    setTimeScale: (scale) => { rt.clock = setSpeed(rt.clock, scale); },
    advance: (seconds) => { advanceSync(rt, seconds); },
    setWhim: (whim) => { dispatch(rt, { type: 'debugSetWhim', whim }); },
    setQuality: (tier) => { applyQualitySetting(rt, tier, true); },
    toggleDebugOverlay: () => { rt.debugOverlay = !rt.debugOverlay; },
  };
}
