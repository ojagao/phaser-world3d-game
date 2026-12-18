// 毎描画フレームの処理 (E-3 の GameScene.update の順序)。計算は app-logic の純関数、ここは配線。
import { EMPTY_HOLD_MASK, EMPTY_LATCHES, holdMaskOf, latchPresses } from '../app/inputLatch';
import { advanceClock } from '../app/simClock';
import { buildHudModel, stepHudFeed } from '../app/hudModel';
import { stepLanternFeed } from '../app/lanternFeed';
import { sampleQuality } from '../app/quality';
import { stepSkipVote } from '../app/skipVote';
import type { DevicePress } from '../app/flowTypes';
import type { MusicIntensity } from '../contracts/audio';
import type { RenderFrame } from '../contracts/render';
import type { UiModel } from '../contracts/ui';
import { FLOW_TIMING } from '../config/flow';
import { LOOP } from '../config/integration';
import { SIM_DT } from '../config/world';
import { clamp } from '../shared/math';
import { isInWater } from '../sim/core';
import type { PlayerId } from '../sim/types';
import { ALL_DEVICES, dispatch, isAttract, type Runtime } from './runtime';
import { flushPending, stepAttract, stepDawn, stepFade, stepFireworks } from './sessionControl';
import { todayKey } from './dateKey';
import { layoutOfScreen } from './stageLayout';
import { checkHumansOut, flushProgress, seatInputs, stepOnce } from './simStep';

const PAD_DEVICES: ReadonlySet<DevicePress['device']> = new Set(['pad0', 'pad1', 'pad2', 'pad3']);

const isPlayingScreen = (rt: Runtime): boolean => rt.flow.screen === 'playing' && rt.flow.pause === null;

// ---- 入力 ----

function pollInput(rt: Runtime, nowMs: number): void {
  rt.input.update(nowMs);
  const wasPlaying = isPlayingScreen(rt);
  const presses = rt.input.drainPresses();
  for (const press of presses) {
    if (PAD_DEVICES.has(press.device)) rt.audio.unlock();   // パッドの押下でも音の解禁を再試行する
    reseatUnboundPad(rt, press);
    dispatch(rt, { type: 'press', press });
  }
  if (wasPlaying && isPlayingScreen(rt)) rt.latches = latchPresses(rt.latches, presses);
  for (const device of rt.input.drainLostDevices()) reportLost(rt, device);
  detectLostPads(rt);
}

/**
 * playing 中 (ポーズなし) に、席の無いパッドが pause / 決定を押し、未接続のパッド席があるときは、その席の切断ポーズを開く。
 * 続けて流す同じ押下が reseatPad で席をそのパッドへ付け替えて再開する (先にキーボードで再開した後、別 index でつなぎ直した人の復帰)。
 */
function reseatUnboundPad(rt: Runtime, press: DevicePress): void {
  if (!isPlayingScreen(rt) || !PAD_DEVICES.has(press.device) || rt.flow.bindings.includes(press.device)) return;
  if (press.button !== 'pause' && press.button !== 'dash' && press.button !== 'confirm') return;
  const lost = rt.flow.bindings.find((d) => d !== null && PAD_DEVICES.has(d) && !rt.input.isConnected(d));
  if (lost !== undefined && lost !== null) dispatch(rt, { type: 'deviceLost', device: lost });
}

/** playing 画面で、ポーズ中でない。ポーズ中は、ポーズの owner のパッドだけを調べる (ポーズした人のパッドの切断を拾う)。 */
function canDetectLost(rt: Runtime, device: DevicePress['device']): boolean {
  if (rt.flow.screen !== 'playing') return false;
  const pause = rt.flow.pause;
  return pause === null || pause.owner === device;
}

/** 切断を状態で拾う (切断の瞬間が playing でなくても、playing に入った最初のフレームで検出する)。 */
function detectLostPads(rt: Runtime): void {
  for (const device of rt.flow.bindings) {
    if (device === null || !PAD_DEVICES.has(device)) continue;
    if (rt.input.isConnected(device)) {
      rt.padLostHandled.delete(device);
      continue;
    }
    if (rt.padLostHandled.has(device) || !canDetectLost(rt, device)) continue;
    reportLost(rt, device);
  }
  detectLostLobbyPads(rt);
}

/** ロビーに残った、切れたパッドの人間枠を状態で拾う (試合中に切れて、切断の瞬間をロビーで受けられなかった場合)。 */
function detectLostLobbyPads(rt: Runtime): void {
  if (rt.flow.screen !== 'lobby') return;
  for (const slot of rt.flow.lobby.slots) {
    if (slot.kind !== 'human' || slot.device === null || !PAD_DEVICES.has(slot.device) || rt.input.isConnected(slot.device)) continue;
    dispatch(rt, { type: 'deviceLost', device: slot.device });   // 枠が空になるので次のフレームでは発火しない
  }
}

/** 0 時をまたいだら、試合中でないときに flow の日付を更新する (1 秒に 1 回調べ、適用されるまで毎秒送り直す)。 */
function stepDateKey(rt: Runtime, realDt: number): void {
  if (Math.floor(rt.realTime) === Math.floor(rt.realTime - realDt)) return;
  const key = todayKey();
  if (key !== rt.flow.dateKey) dispatch(rt, { type: 'dateChanged', dateKey: key });
}

function reportLost(rt: Runtime, device: DevicePress['device']): void {
  dispatch(rt, { type: 'deviceLost', device });
  if (rt.flow.pause?.lostDevice === device) rt.padLostHandled.add(device);
}

// ---- sim ----

/** sim を進めてよいか。タイトル背景は常に、本編は beginFight 後の playing と roundEnd (決着後のヒトダマと水位の演出) の間だけ。 */
export function canStep(rt: Runtime): boolean {
  const s = rt.session;
  if (s === null || rt.pending !== null || rt.flow.pause !== null) return false;
  if (s.attract) return true;
  return rt.fighting && (rt.flow.screen === 'playing' || rt.flow.screen === 'roundEnd');
}

function runSteps(rt: Runtime, realDt: number): { readonly alpha: number; readonly frozen: boolean } {
  if (!canStep(rt)) return { alpha: rt.lastAlpha, frozen: false };
  const adv = advanceClock(rt.clock, realDt);
  rt.clock = adv.clock;
  for (let i = 0; i < adv.steps; i++) {
    const { hitstop } = stepOnce(rt, seatInputs(rt, true), true);
    if (hitstop) {   // ヒットストップが入ったら、残りのステップは次のフレームへ回す
      rt.clock = { ...rt.clock, accumulator: rt.clock.accumulator + (adv.steps - i - 1) * SIM_DT };
      break;
    }
  }
  checkHumansOut(rt);
  rt.lastAlpha = adv.alpha;
  return { alpha: adv.alpha, frozen: adv.frozen };
}

/** 消灯した人間が全員 A + B を長押ししたら skipRound (A-3-11)。ひとり旅は対象外。 */
function stepSpectateSkip(rt: Runtime, realDt: number): void {
  const s = rt.session;
  if (rt.flow.pause !== null) return;   // ポーズ中は長押しを数えず、進みも戻さない
  if (s === null || rt.flow.spectate === null || rt.flow.mode === 'journey' || rt.flow.screen !== 'playing') {
    rt.skipProgress = null;
    return;
  }
  const out = s.curr.players.filter((p) => !p.isBot && !p.alive).map((p) => p.id);
  const holding = [0, 1, 2, 3].map((id) => {
    const device = rt.flow.bindings[id] ?? null;
    if (device === null) return false;
    const held = rt.input.read(device);
    return held.dash && held.burst;
  });
  const r = stepSkipVote(rt.skipVote, holding, out, realDt, FLOW_TIMING.skipHold);
  rt.skipVote = r.vote;
  rt.skipProgress = r.progress01;
  if (r.passed) dispatch(rt, { type: 'skipRound' });
}

/** 流し灯籠を1個ずつ出す。タイトル背景は待たずに全部。 */
function stepLanterns(rt: Runtime, realDt: number): readonly PlayerId[] {
  const attract = rt.session?.attract === true;
  const ledger = (attract ? rt.attractMatch : rt.flow.match)?.lanternLedger ?? [];
  const releasing = attract || rt.flow.screen === 'scoreboard' || rt.flow.screen === 'result';
  if (!releasing) rt.lanternPitch = 0;
  const r = stepLanternFeed(rt.lanternFeed, ledger.length, releasing, attract, realDt, FLOW_TIMING.lanternStagger);
  rt.lanternFeed = r.feed;
  if (r.released > 0 && !attract) rt.audio.playSfx('lanternFloat', { pitchStep: rt.lanternPitch++ });
  return ledger.slice(0, r.feed.shown);
}

// ---- 描画 ----

function buildFrame(rt: Runtime, realDt: number, alpha: number, frozen: boolean, ledger: readonly PlayerId[]): RenderFrame | null {
  const s = rt.session;
  if (s === null) return null;
  return {
    prev: s.prev, curr: s.curr, alpha, events: rt.frameEvents, realTime: rt.realTime, realDt, frozen, paused: rt.flow.pause !== null,
    cameraMode: rt.camera.mode, cameraModeT: rt.camera.t, cameraModeDuration: rt.camera.duration, focusIds: rt.camera.focusIds,
    lanternLedger: ledger, dawn: rt.dawn.value, attract: s.attract, layout: layoutOfScreen(rt.flow.screen),
  };
}

const HUD_SCREENS: ReadonlySet<string> = new Set(['roundIntro', 'playing', 'roundEnd']);

function buildUiModel(rt: Runtime, frame: RenderFrame | null): UiModel {
  const s = rt.session;
  const showHud = frame !== null && s !== null && !s.attract && rt.pending === null && HUD_SCREENS.has(rt.flow.screen);
  const hud = showHud
    ? buildHudModel({
      flow: rt.flow, prev: s.prev, curr: s.curr, alpha: frame.alpha, project: (x, y, z, out) => rt.stage.worldToScreen(x, y, z, out),
      feed: rt.feed, skipProgress01: rt.skipProgress,
    })
    : null;
  const connected = Object.fromEntries(ALL_DEVICES.map((d) => [d, rt.input.isConnected(d)])) as UiModel['connected'];
  return {
    flow: rt.flow, hud, realTime: rt.realTime, connected, audioLocked: !rt.audio.isRunning(),
    debug: rt.debugOverlay ? { fps: rt.fps, frameMs: rt.frameMs, simTick: s?.curr.tick ?? 0, stage: rt.stage.getStats() } : null,
  };
}

/** ラウンド開始の演出中 (beginFight の前、または次のラウンドの開始待ち)。タイトル背景は対象外。 */
function isPreFight(rt: Runtime): boolean {
  const s = rt.session;
  if (s === null || s.attract) return false;
  return !rt.fighting || rt.pending?.attract === false;
}

function musicIntensity(rt: Runtime): MusicIntensity | null {
  const s = rt.session;
  if (s === null) return null;
  const humans = s.curr.players.filter((p) => !p.isBot && p.alive);
  const wet = humans.filter((p) => isInWater(s.curr.island, p.x, p.z, s.curr.tide.level)).length;
  return {
    tideStage: s.curr.tide.stage, suddenDeath: s.curr.tide.suddenDeath, fog: s.curr.config.whim === 'fog',
    humansInWater01: humans.length === 0 ? 0 : wet / humans.length, roundOver: s.curr.phase === 'ended', preFight: isPreFight(rt),
  };
}

function syncPause(rt: Runtime): void {
  const paused = rt.flow.pause !== null;
  if (paused === rt.lastPaused) return;
  const resumed = rt.lastPaused && !paused;
  rt.lastPaused = paused;
  if (resumed) {
    rt.latches = EMPTY_LATCHES;
    rt.holdMask = holdMaskOf(ALL_DEVICES, (d) => rt.input.read(d));
  }
  rt.audio.setPaused(paused);
  rt.actors.setPaused(paused);
}

function sampleFrameTime(rt: Runtime, realDt: number): void {
  const ms = realDt * 1000;
  rt.frameMs += (ms - rt.frameMs) * LOOP.frameEma;
  rt.fps = 1000 / Math.max(rt.frameMs, 0.001);
  const q = sampleQuality(rt.quality, ms);
  rt.quality = q.state;
  if (q.changeTo !== null) {
    rt.stage.setQuality(q.changeTo);
    rt.actors.setQuality(q.changeTo);
  }
}

export function updateFrame(rt: Runtime, nowMs: number): void {
  const realDt = rt.lastNowMs === null ? 0 : clamp((nowMs - rt.lastNowMs) / 1000, 0, LOOP.maxRealDt);
  rt.lastNowMs = nowMs;
  rt.realTime += realDt;
  pollInput(rt, nowMs);
  stepDateKey(rt, realDt);
  dispatch(rt, { type: 'tick', dt: realDt });
  const paused = rt.flow.pause !== null;
  rt.camera.t += paused ? 0 : realDt;
  stepFade(rt, realDt);
  stepAttract(rt, realDt);
  stepFireworks(rt);
  stepDawn(rt, realDt);
  syncPause(rt);
  rt.frameEvents = [];
  const { alpha, frozen } = runSteps(rt, realDt);
  stepSpectateSkip(rt, realDt);
  flushProgress(rt, realDt);
  const ledger = stepLanterns(rt, realDt);
  if (rt.session !== null) rt.feed = stepHudFeed(rt.feed, rt.frameEvents, realDt, rt.session.curr);
  const frame = buildFrame(rt, realDt, alpha, frozen, ledger);
  if (frame !== null) {
    rt.stage.update(frame);
    rt.actors.update(frame);
  }
  rt.ui.render(buildUiModel(rt, frame));
  const intensity = musicIntensity(rt);
  if (intensity !== null) rt.audio.setMusicIntensity(intensity);
  sampleFrameTime(rt, realDt);
}

/** デバッグ用 advance: 描画を待たずに flow と sim を 1/60 秒刻みで進める (演出は捨てる。流し灯籠は待たずに出す)。 */
export function advanceSync(rt: Runtime, seconds: number): void {
  const steps = Math.round(seconds / SIM_DT);
  for (let i = 0; i < steps; i++) {
    flushPending(rt);
    dispatch(rt, { type: 'tick', dt: SIM_DT });
    flushPending(rt);
    if (canStep(rt)) {
      stepOnce(rt, seatInputs(rt, false), false);
      checkHumansOut(rt);
    }
    stepAttract(rt, SIM_DT);
    stepDawn(rt, SIM_DT);
    rt.camera.t += SIM_DT;
  }
  rt.frameEvents = [];
  const ledger = (isAttract(rt) ? rt.attractMatch : rt.flow.match)?.lanternLedger.length ?? 0;
  rt.lanternFeed = stepLanternFeed(rt.lanternFeed, ledger, false, true, 0, FLOW_TIMING.lanternStagger).feed;
}
