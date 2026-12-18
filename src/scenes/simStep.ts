// sim を1ステップ進める配線 (E-3 の手順4)。入力の組み立て、演出の振り分け、ラウンド終了と全員消灯の通知。
import { routeFeel } from '../app/feelRouter';
import { HUD_TIMING } from '../app/hudModel';
import { applyHoldMask, applyLatch, clearLatch } from '../app/inputLatch';
import { crowdCount, requestHitstop, requestSlow } from '../app/simClock';
import { stepSession } from '../app/session';
import { panFromScreenX } from '../audio/engine';
import { ATTRACT, LOOP } from '../config/integration';
import type { ScreenPoint } from '../contracts/render';
import { getPlayer } from '../sim/players';
import type { PlayerId, PlayerInput, SimEvent } from '../sim/types';
import { BOT_DEPS, dispatch, isAttract, type Runtime } from './runtime';
import { botContextFor } from './sessionControl';

const SEATS: readonly PlayerId[] = [0, 1, 2, 3];
const scratch: ScreenPoint = { x: 0, y: 0, depth: 0, onScreen: false };   // 毎フレームの確保を避ける使い回し (E-4 の例外3)

/** 人間の席は入力 (ラッチつき) を、CPU と autopilot 中の席は null (session が bot に決めさせる)。 */
export function seatInputs(rt: Runtime, useLatch: boolean): (PlayerInput | null)[] {
  const s = rt.session;
  if (s === null) return [null, null, null, null];
  return SEATS.map((id) => {
    const p = getPlayer(s.curr, id);
    const device = rt.flow.bindings[id] ?? null;
    if (p === null || p.isBot || rt.autopilot || device === null) return null;
    const masked = applyHoldMask(rt.input.read(device), rt.holdMask[device]);
    const { [device]: _old, ...restMask } = rt.holdMask;
    rt.holdMask = masked.mask === undefined ? restMask : { ...restMask, [device]: masked.mask };
    const held = masked.input;
    if (!useLatch) return held;
    const input = applyLatch(held, rt.latches[device]);
    rt.latches = clearLatch(rt.latches, device);
    return input;
  });
}

export function panOf(rt: Runtime, x: number, y: number, z: number): number {
  return panFromScreenX(rt.stage.worldToScreen(x, y, z, scratch).x);
}

/** 演出の指示を各相手へ。ヒットストップが入ったら true。 */
function routeEvents(rt: Runtime, events: readonly SimEvent[]): boolean {
  const s = rt.session;
  if (s === null || events.length === 0) return false;
  const attract = s.attract;
  const { command, combo } = routeFeel(events, s.curr, rt.combo);
  rt.combo = combo;
  const alive = crowdCount(s.curr.players.filter((p) => p.alive).length, s.curr.players.filter((p) => !p.isBot && p.alive).length);
  if (command.hitstopMs > 0) rt.clock = requestHitstop(rt.clock, command.hitstopMs, alive);
  if (command.trauma > 0) rt.stage.addTrauma(command.trauma);
  if (command.fov > 0) rt.stage.kickFov(command.fov, command.fovHoldSec);
  if (command.slow !== null) rt.clock = requestSlow(rt.clock, command.slow.scale, command.slow.sec);
  if (!attract) {
    for (const r of command.rumbles) {
      const device = rt.flow.bindings[r.id] ?? null;
      if (device !== null) rt.input.rumble(device, r.strong, r.weak, r.ms);
    }
  }
  const quiet = attract && rt.params.e2e;
  if (!quiet) {
    for (const f of command.sfx) {
      rt.audio.playSfx(f.id, {
        pan: panOf(rt, f.x, f.y, f.z), intensity: f.intensity, pitchStep: f.pitchStep,
        ...(attract ? { gain: ATTRACT.sfxGain * (f.gain ?? 1) } : f.gain === undefined ? {} : { gain: f.gain }),
      });
    }
  }
  return command.hitstopMs > 0;
}

/** 最初の人間のヒント用の集計 (F-6 の simProgress)。 */
function trackProgress(rt: Runtime, events: readonly SimEvent[]): void {
  const s = rt.session;
  if (s === null || s.attract) return;
  const index = rt.flow.bindings.findIndex((d) => d !== null);
  const p = index < 0 ? null : getPlayer(s.curr, index as PlayerId);
  if (p === null) return;
  const acc = rt.progress;
  if (acc.x !== null && acc.z !== null) acc.dist += Math.hypot(p.x - acc.x, p.z - acc.z);
  acc.x = p.x;
  acc.z = p.z;
  for (const e of events) {
    if (e.type === 'dashStart' && e.id === p.id) acc.dashed = true;
    if (e.type === 'burst' && e.id === p.id) acc.bursted = true;
    if (e.type === 'gust' && e.id === p.id) acc.gusted = true;
  }
}

/** 0.25秒ごとに simProgress を流す。 */
export function flushProgress(rt: Runtime, realDt: number): void {
  const s = rt.session;
  if (s === null || s.attract || rt.flow.screen !== 'playing' || rt.flow.pause !== null || rt.flow.hints.step >= 4) return;
  const acc = rt.progress;
  acc.t += realDt;
  if (acc.t < LOOP.progressIntervalSec) return;
  const index = rt.flow.bindings.findIndex((d) => d !== null);
  const p = index < 0 ? null : getPlayer(s.curr, index as PlayerId);
  const sent = { dist: acc.dist, dashed: acc.dashed, bursted: acc.bursted, gusted: acc.gusted };
  rt.progress = { t: 0, dist: 0, x: acc.x, z: acc.z, dashed: false, bursted: false, gusted: false };
  if (p === null) return;
  dispatch(rt, {
    type: 'simProgress', movedDist: sent.dist, dashed: sent.dashed, bursted: sent.bursted, inWater: p.inWater,
    lowFlame: p.flame < HUD_TIMING.lowFlame, tideWarned: s.curr.tide.warning, eliminated: !p.alive, gusted: sent.gusted,
  });
}
/** 1ステップ進める。live = false (advance) では演出を出さない。 */
export function stepOnce(rt: Runtime, inputs: readonly (PlayerInput | null)[], live: boolean): { readonly events: readonly SimEvent[]; readonly hitstop: boolean } {
  const s = rt.session;
  if (s === null) return { events: [], hitstop: false };
  const r = stepSession(BOT_DEPS, s, inputs, botContextFor(rt));
  rt.session = r.session;
  for (const e of r.events) rt.eventCounts[e.type] = (rt.eventCounts[e.type] ?? 0) + 1;
  trackProgress(rt, r.events);
  let hitstop = false;
  if (live) {
    rt.frameEvents.push(...r.events);
    hitstop = routeEvents(rt, r.events);
  }
  if (!r.session.attract && !rt.endedSent && r.events.some((e) => e.type === 'roundEnd')) {
    rt.endedSent = true;
    dispatch(rt, { type: 'roundEnded', final: r.session.curr });
  }
  return { events: r.events, hitstop };
}

/** 生存中の人間が0人になった瞬間に1回だけ humansOut を流す (タイトル背景を除く)。 */
export function checkHumansOut(rt: Runtime): void {
  const s = rt.session;
  if (s === null || isAttract(rt) || rt.humansOutSent || !rt.fighting || s.curr.phase !== 'fight') return;
  const humans = s.curr.players.filter((p) => !p.isBot);
  if (humans.length === 0 || humans.some((p) => p.alive)) return;
  rt.humansOutSent = true;
  dispatch(rt, { type: 'humansOut' });
}
