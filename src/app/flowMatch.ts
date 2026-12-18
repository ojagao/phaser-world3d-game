// 試合の進行 (roundIntro → playing → roundEnd → scoreboard → result)、ひとり旅の地図、ヒント。純粋関数。
import { FLOW_TIMING } from '../config/flow';
import { JOURNEY_LIVES } from '../config/journey';
import { hash2 } from '../shared/rng';
import { computeAwards, createMatch, nextRoundConfig, scoreRound } from '../sim/match';
import type { MatchConfig, PlayerId, RoundState } from '../sim/types';
import { journeyMatchConfig, journeyStars, journeyWon } from './journey';
import {
  MAX_NIGHT, MODE_ITEMS, clampIndex, endSessionEffects, enterScreen, horizontalDelta, humanDevices, isBack, isKeyboard, isSelect, journeyMaxNight, leaveMatchEffects,
  result, seedOf, sfx, toJourneyMap, toLobbyFromMatch, toTitle, unchanged, verticalDelta, wrapIndex,
} from './flowMenus';
import { tickSpectate } from './flowSpectate';
import type { DeviceId, DevicePress, FlowEffect, FlowEvent, FlowResult, FlowState, HintState, JourneyRun } from './flowTypes';
import type { SaveData } from './saveTypes';

const EPS = 1e-9;
const HINT_MOVE_GOAL = 3;
const HINT_TIDE_SECONDS = 4;
const HINT_DONE = 4;
const GO_HOLD = 1;
const RESEED_SALT = 0x5e;
/** 連打の続きを拾わないための、押下と押下の最小の間隔 (秒)。 */
const PRESS_GAP_SEC = FLOW_TIMING.pressGapSec;

export type ResultOption = 'again' | 'nextNight' | 'lobby' | 'map' | 'title';
type SimProgress = Extract<FlowEvent, { type: 'simProgress' }>;

// ---- 共通 ----

/** 人間の PlayerId (bindings の最初)。ひとり旅は常に 0。 */
function humanIdOf(state: FlowState): PlayerId {
  const index = state.bindings.findIndex((d) => d !== null);
  return (index < 0 ? 0 : index) as PlayerId;
}

const sweepOf = (state: FlowState): number => (state.fastIntro ? FLOW_TIMING.fastIntroTotal : FLOW_TIMING.introSweep);
const introCamera = (state: FlowState): FlowEffect => ({ type: 'camera', mode: 'intro', focusIds: [], duration: sweepOf(state) });

function isJourneyLoss(state: FlowState): boolean {
  const { journey, summary } = state;
  return state.mode === 'journey' && summary !== null && !journeyWon(summary, humanIdOf(state), journey?.night ?? 1);
}

const withOvershoot = (r: FlowResult, over: number): FlowResult => ({ ...r, state: { ...r.state, screenT: Math.max(0, over) } });

// ---- 開始 ----

/** 試合を作って最初の roundIntro へ。 */
export function startMatch(
  state: FlowState, config: MatchConfig, bindings: readonly (DeviceId | null)[], journey: JourneyRun | null, before: readonly FlowEffect[] = [],
): FlowResult {
  const match = createMatch(config);
  const roundConfig = nextRoundConfig(match);
  const next = enterScreen(state, 'roundIntro', {
    matchesStarted: (state.matchesStarted ?? 0) + 1,
    mode: config.mode, match, bindings, roundConfig, summary: null, awards: [], journey, newDailyBest: false, returnTo: null,
  });
  return result(next, ...before, { type: 'startRound', config: roundConfig }, introCamera(next), { type: 'music', mode: 'battle' });
}

function nextRound(state: FlowState): FlowResult {
  if (state.match === null) return unchanged(state);
  const roundConfig = nextRoundConfig(state.match);
  const next = enterScreen(state, 'roundIntro', { roundConfig });
  return result(next, { type: 'startRound', config: roundConfig }, introCamera(next));
}

export function quickStart(state: FlowState, config: MatchConfig, bindings: readonly (DeviceId | null)[]): FlowResult {
  const journey: JourneyRun | null = config.mode === 'journey' ? { night: 1, lives: JOURNEY_LIVES, lastStars: null, cleared: false } : null;
  return startMatch(state, config, bindings, journey);
}

// ---- ひとり旅の地図 ----

export function reduceJourneyMap(state: FlowState, press: DevicePress): FlowResult {
  const max = journeyMaxNight(state.save);
  const dir = horizontalDelta(press.button);
  if (dir !== 0) {
    const cursor = clampIndex(state.cursor + dir, max);
    return cursor === state.cursor ? unchanged(state) : result({ ...state, cursor }, sfx('uiMove'));
  }
  if (isSelect(press.button)) {
    const night = clampIndex(state.cursor, max) + 1;
    const run: JourneyRun = { night, lives: JOURNEY_LIVES, lastStars: null, cleared: false };
    return startMatch(state, journeyMatchConfig(night, seedOf(state)), [isKeyboard(press.device) ? 'kb1' : press.device, null, null, null], run, [sfx('uiConfirm')]);
  }
  if (isBack(press)) return { state: enterScreen(state, 'modeSelect', { cursor: MODE_ITEMS.indexOf('journey'), mode: null }), effects: [sfx('uiCancel')] };
  return unchanged(state);
}

// ---- 時間の進行 ----

function fight(state: FlowState): FlowResult {
  const fast = state.fastIntro;
  const next = enterScreen(state, 'playing', { introCountdown: fast ? null : 0 });
  return result(next, { type: 'beginFight' }, ...(fast ? [] : [sfx('go')]), { type: 'camera', mode: 'play', focusIds: [], duration: 0 });
}

function advanceIntro(state: FlowState): FlowResult | null {
  const sweep = sweepOf(state);
  if (state.fastIntro) return state.screenT + EPS >= sweep ? withOvershoot(fight(state), state.screenT - sweep) : null;
  const t = state.screenT - sweep + EPS;
  if (t >= FLOW_TIMING.countdown) return withOvershoot(fight(state), t - FLOW_TIMING.countdown);
  const value = t < 0 ? null : FLOW_TIMING.countdown - Math.floor(t);
  if (value === state.introCountdown) return null;
  return result({ ...state, introCountdown: value }, ...(value === null ? [] : [sfx('countdown')]));
}

function advancePlaying(state: FlowState): FlowResult | null {
  if (state.introCountdown === 0 && state.screenT + EPS >= GO_HOLD) return result({ ...state, introCountdown: null });
  return null;
}

const roundEndDuration = (state: FlowState): number => (isJourneyLoss(state) ? FLOW_TIMING.roundEndLost : FLOW_TIMING.roundEnd);

function enterScoreboard(state: FlowState): FlowResult {
  return result(enterScreen(state, 'scoreboard'), { type: 'camera', mode: 'scoreboard', focusIds: [], duration: 0 });
}

function afterScoreboard(state: FlowState): FlowResult {
  return state.match?.finished === true ? enterResult(state) : nextRound(state);
}

function advanceScreen(state: FlowState): FlowResult | null {
  switch (state.screen) {
    case 'roundIntro': return advanceIntro(state);
    case 'playing': return advancePlaying(state);
    case 'roundEnd': {
      const dur = roundEndDuration(state);
      if (state.screenT + EPS < dur) return null;
      return withOvershoot(state.mode === 'journey' ? enterResult(state) : enterScoreboard(state), state.screenT - dur);
    }
    case 'scoreboard': {
      if (state.screenT + EPS < FLOW_TIMING.scoreboard) return null;
      return withOvershoot(afterScoreboard(state), state.screenT - FLOW_TIMING.scoreboard);
    }
    default: return null;
  }
}

/** roundIntro / playing / roundEnd / scoreboard の時間を進める。画面をまたぐ大きな dt も、遷移ごとに余りを引き継ぐ。 */
export function tickMatch(state: FlowState, dt: number): FlowResult {
  const ticked = tickHintTimer({ ...state, screenT: state.screenT + dt }, dt);
  const spectated = ticked.state.screen === 'playing' ? tickSpectate(ticked.state, dt) : result(ticked.state);
  let current = spectated.state;
  const effects: FlowEffect[] = [...ticked.effects, ...spectated.effects];
  for (let guard = 0; guard < 8; guard++) {
    const step = advanceScreen(current);
    if (step === null) break;
    current = step.state;
    effects.push(...step.effects);
  }
  return { state: current, effects };
}

// ---- ラウンド終了 ----

export function onRoundEnded(state: FlowState, final: RoundState): FlowResult {
  if (state.screen !== 'playing' || state.match === null) return unchanged(state);
  const scored = scoreRound(state.match, final);
  const base: FlowState = { ...state, match: scored.match, summary: scored.summary };
  const lost = isJourneyLoss(base);
  const winners = scored.summary.ranking[0] ?? [];
  const next = enterScreen(base, 'roundEnd');
  return result(
    next,
    { type: 'camera', mode: 'finish', focusIds: winners, duration: roundEndDuration(next) },
    { type: 'fireworks', ids: winners },
    { type: 'timeScale', scale: 1 },
    sfx(lost ? 'roundLose' : 'roundWin'),
  );
}

/**
 * 入力の受付。どの押下でも押したデバイスの押下時刻を更新し、受付待ちが明けていて、かつ同じデバイスの前の押下から PRESS_GAP_SEC あいた押下だけ通す
 * (受付待ちの直後に連打の続きが「次へ」「もう一度」にならないように)。
 */
function gatePress(state: FlowState, lockSec: number, press: DevicePress): { readonly open: boolean; readonly stamped: FlowState } {
  const { device } = press;
  // マウスは受付待ちだけ受ける。ui が 1 回の操作を複数の押下に直すので、間隔の判定には含めず、キーの連打の時刻も動かさない
  if (press.pointer === true) return { open: state.screenT + EPS >= lockSec, stamped: state };
  const byDevice = state.lastPressByDevice ?? {};
  const stamped: FlowState = { ...state, lastPressT: state.screenT, lastPressByDevice: { ...byDevice, [device]: state.screenT } };
  const last = byDevice[device];   // 間隔は同じデバイスの前回の押下から測る (他の人の連打に巻き込まれない)
  const gapOk = last === undefined || state.screenT - last >= PRESS_GAP_SEC - EPS;
  return { open: state.screenT + EPS >= lockSec && gapOk, stamped };
}

export function reduceScoreboardPress(state: FlowState, press: DevicePress): FlowResult {
  const { open, stamped } = gatePress(state, FLOW_TIMING.scoreboardInputLock, press);
  if (!open) return result(stamped);
  return isSelect(press.button) ? afterScoreboard(stamped) : result(stamped);
}

// ---- 結果 ----

function totalKos(state: FlowState): number {
  const ids = state.bindings.flatMap((d, i) => (d === null ? [] : [i]));
  return (state.match?.history ?? []).reduce((sum, round) => sum + ids.reduce((acc, id) => acc + (round.stats[id]?.kos ?? 0), 0), 0);
}

function journeyOutcome(state: FlowState, save: SaveData): { readonly save: SaveData; readonly journey: JourneyRun | null } {
  const { journey, summary } = state;
  if (state.mode !== 'journey' || journey === null || summary === null) return { save, journey };
  const id = humanIdOf(state);
  const won = journeyWon(summary, id, journey.night);
  const stars = journeyStars(summary, id, journey.night);
  const journeyStarsNext = save.journeyStars.map((v, i) => (i === journey.night - 1 ? Math.max(v, stars) : v));
  const bestNight = won ? Math.max(save.journeyBestNight, journey.night) : save.journeyBestNight;
  return {
    save: { ...save, journeyStars: journeyStarsNext, journeyBestNight: bestNight },
    journey: { ...journey, lives: won ? journey.lives : Math.max(0, journey.lives - 1), lastStars: stars, cleared: won },
  };
}

function dailyOutcome(state: FlowState, save: SaveData): { readonly save: SaveData; readonly newBest: boolean } {
  if (state.mode !== 'daily' || state.match === null || humanDevices(state).length !== 1) return { save, newBest: false };
  const score = state.match.scores[humanIdOf(state)] ?? 0;
  const best = save.dailyBest;
  if (best !== null && best.dateKey === state.dateKey && best.score >= score) return { save, newBest: false };
  return { save: { ...save, dailyBest: { dateKey: state.dateKey, score } }, newBest: true };
}

/** 結果画面の音。敗退は roundEnd の roundLose と重ねず 'matchLose'、新記録は 'record' を足す。 */
function resultSfx(lost: boolean, newBest: boolean): readonly FlowEffect[] {
  return [sfx(lost ? 'matchLose' : 'matchWin'), ...(newBest ? [sfx('record')] : [])];
}

function enterResult(state: FlowState): FlowResult {
  if (state.match === null) return unchanged(state);
  const counted: SaveData = { ...state.save, totals: { matches: state.save.totals.matches + 1, kos: state.save.totals.kos + totalKos(state) } };
  const journey = journeyOutcome(state, counted);
  const daily = dailyOutcome(state, journey.save);
  const lost = isJourneyLoss(state);
  const next = enterScreen(state, 'result', {
    awards: computeAwards(state.match), save: daily.save, journey: journey.journey, newDailyBest: daily.newBest,
  });
  return result(
    next,
    { type: 'camera', mode: 'dawn', focusIds: [], duration: 0 },
    { type: 'dawn', on: true },
    { type: 'music', mode: 'result' },
    ...resultSfx(lost, daily.newBest),
    { type: 'save', data: daily.save },
  );
}

/** 結果画面の選択肢 (ui も同じ規則で並べる)。 */
export function resultOptions(state: FlowState): readonly ResultOption[] {
  if (state.mode !== 'journey') return ['again', 'lobby', 'title'];
  const run = state.journey;
  if (run === null) return ['map', 'title'];
  if (run.cleared) return run.night < MAX_NIGHT ? ['nextNight', 'map', 'title'] : ['map', 'title'];
  return run.lives > 0 ? ['again', 'map', 'title'] : ['map', 'title'];
}
function reseed(match: NonNullable<FlowState['match']>): number {
  return Math.floor(hash2(match.config.baseSeed, match.history.length, RESEED_SALT) * 4294967296);
}

function again(state: FlowState, match: NonNullable<FlowState['match']>): FlowResult {
  const run = state.journey;
  const before: FlowEffect[] = [{ type: 'dawn', on: false }, sfx('uiConfirm')];
  if (state.mode === 'journey' && run !== null) {
    const config = journeyMatchConfig(run.night, match.config.baseSeed);
    return startMatch(state, config, state.bindings, { ...run, lastStars: null, cleared: false }, before);
  }
  const config = state.mode === 'daily' ? match.config : { ...match.config, baseSeed: reseed(match) };
  return startMatch(state, config, state.bindings, null, before);
}

function nextNight(state: FlowState, match: NonNullable<FlowState['match']>): FlowResult {
  const night = Math.min(MAX_NIGHT, (state.journey?.night ?? 0) + 1);
  const run: JourneyRun = { night, lives: JOURNEY_LIVES, lastStars: null, cleared: false };
  const config = journeyMatchConfig(night, match.config.baseSeed);
  return startMatch(state, config, state.bindings, run, [{ type: 'dawn', on: false }, sfx('uiConfirm')]);
}

function chooseResult(state: FlowState, option: ResultOption): FlowResult {
  const { match } = state;
  if (match === null) return unchanged(state);
  switch (option) {
    case 'again': return again(state, match);
    case 'nextNight': return nextNight(state, match);
    case 'lobby': return toLobbyFromMatch(state, [...leaveMatchEffects(true), sfx('uiConfirm')]);
    case 'map': {
      const run = state.journey;
      const night = run === null ? 1 : run.cleared ? run.night + 1 : run.night;
      return toJourneyMap(state, night, [...leaveMatchEffects(true), sfx('uiConfirm')]);
    }
    case 'title': return toTitle(state, [...endSessionEffects(true), sfx('uiConfirm')]);
  }
}

export function reduceResultPress(input: FlowState, press: DevicePress): FlowResult {
  const { open, stamped: state } = gatePress(input, FLOW_TIMING.resultInputLock, press);
  if (!open) return result(state);
  const options = resultOptions(state);
  const move = verticalDelta(press.button) + horizontalDelta(press.button);
  if (move !== 0) return result({ ...state, cursor: wrapIndex(state.cursor, move, options.length) }, sfx('uiMove'));
  if (isSelect(press.button)) {
    const option = options[clampIndex(state.cursor, options.length)];
    return option === undefined ? unchanged(state) : chooseResult(state, option);
  }
  if (isBack(press)) return chooseResult(state, options.includes('map') ? 'map' : 'lobby');
  return unchanged(state);
}

// ---- ヒント (A-11) ----

function hintsDone(hints: HintState): boolean {
  return hints.step >= HINT_DONE;
}

/** 4つ目のヒントが消えたら tutorialDone を保存する。 */
function finishHints(state: FlowState, hints: HintState): FlowResult {
  const finished = hintsDone(hints) && !hintsDone(state.hints);
  if (!finished) return result({ ...state, hints });
  const data: SaveData = { ...state.save, tutorialDone: true };
  return result({ ...state, hints, save: data }, { type: 'save', data });
}

/** 段 0〜2 を進める (1回のイベントで複数の段が済むこともある)。段 3 の4秒は tick で数える。 */
function advanceHintStep(hints: HintState, ev: SimProgress): HintState {
  let h = hints;
  for (let i = 0; i < HINT_DONE; i++) {
    if (h.step === 0 && h.movedDist >= HINT_MOVE_GOAL) h = { ...h, step: 1, movedDist: 0 };
    else if (h.step === 1 && ev.dashed) h = { ...h, step: 2 };
    else if (h.step === 2 && ev.bursted) h = { ...h, step: 3 };
    else break;
  }
  return h;
}

export function reduceSimProgress(state: FlowState, ev: SimProgress): FlowResult {
  if (state.screen !== 'playing') return unchanged(state);
  const h = state.hints;
  const moved: HintState = h.step === 0 ? { ...h, movedDist: h.movedDist + Math.max(0, ev.movedDist) } : h;
  const stepped = advanceHintStep(moved, ev);
  const timer = stepped.step === 3 && stepped.warnT <= 0 && ev.tideWarned ? { ...stepped, warnT: EPS } : stepped;
  const hints: HintState = {
    ...timer,
    shownWater: timer.shownWater || ev.inWater,
    shownBonfire: timer.shownBonfire || ev.lowFlame,
    shownGhost: timer.shownGhost || ev.eliminated,
    gustDone: timer.gustDone || ev.gusted,
  };
  return finishHints(state, hints);
}

/** 段 3 は「最初の満ち潮の警告が出てから4秒」。タイマーは warnT に実時間で積む。 */
function tickHintTimer(state: FlowState, dt: number): FlowResult {
  const h = state.hints;
  if (state.screen !== 'playing' || h.step !== 3 || h.warnT <= 0) return result(state);
  const elapsed = h.warnT + dt;
  return finishHints(state, elapsed >= HINT_TIDE_SECONDS ? { ...h, step: HINT_DONE, warnT: 0 } : { ...h, warnT: elapsed });
}
