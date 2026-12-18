// 画面遷移の状態機械 (A-9)。純粋関数: Date、localStorage、乱数を使わない。
// 日付、保存データ、種は createFlow の引数で受ける。画面ごとの処理は flow*.ts に分けてある。
import type { HintState, FlowEvent, FlowResult, FlowState, DeviceId, FlowEffect, DevicePress } from './flowTypes';
import { onLobbyDeviceLost, reduceLobbyPress, tickLobby } from './flowLobby';
import { quickStart, onRoundEnded, reduceJourneyMap, reduceResultPress, reduceScoreboardPress, reduceSimProgress, tickMatch } from './flowMatch';
import {
  NO_BINDINGS, attractEffects, emptyLobby, isKeyboard, reduceHowto, reduceModeSelect, reduceSettings, reduceTitle, unchanged,
} from './flowMenus';
import { onDeviceLost, onVisibility, openUserPause, reducePausePress } from './flowPause';
import { skipRound, startSpectate } from './flowSpectate';
import type { MatchState } from '../sim/types';
import { setNextWhim } from '../sim/match';
import type { SaveData } from './saveTypes';

export { buildMatchConfig } from './flowLobby';

const MENU_SCREENS: ReadonlySet<string> = new Set(['title', 'modeSelect', 'journeyMap', 'howto', 'settings']);
const MATCH_TICK_SCREENS: ReadonlySet<string> = new Set(['roundIntro', 'playing', 'roundEnd', 'scoreboard']);

interface SoloKeyboard { readonly device: DeviceId | null; readonly actions: boolean }

function initialHints(save: SaveData): HintState {
  const done = save.tutorialDone;
  return { step: done ? 4 : 0, movedDist: 0, warnT: 0, shownWater: done, shownBonfire: done, shownGhost: done, gustDone: done };
}

/** 最初の画面 (title) と最初の effects。seed は FlowState に入れる。 */
export function createFlow(save: SaveData, dateKey: string, seed: number, opts?: { readonly fastIntro?: boolean }): FlowResult {
  const state: FlowState = {
    screen: 'title', screenT: 0, lastPressT: -1, introCountdown: null, cursor: 0, mode: null, lobby: emptyLobby(), journey: null, match: null,
    bindings: NO_BINDINGS, roundConfig: null, summary: null, awards: [], pause: null, spectate: null, hints: initialHints(save),
    save, dateKey, returnTo: null, newDailyBest: false, fastIntro: opts?.fastIntro === true, seed, matchesStarted: 0,
  };
  return { state, effects: [...attractEffects(), { type: 'soloKeyboard', device: 'kb1', actions: true }] };
}

// ---- soloKeyboard (A-5-2) ----

function keyboardsOf(devices: readonly (DeviceId | null)[]): readonly DeviceId[] {
  return [...new Set(devices.filter((d): d is DeviceId => d !== null && isKeyboard(d)))];
}

/** 場面ごとの規則。メニュー = kb1 + actions、ロビー = 参加中のキーボード数で決まる + actions なし、試合 = 人間のキーボードが1台ならその台。 */
export function soloKeyboardOf(state: FlowState): SoloKeyboard {
  if (MENU_SCREENS.has(state.screen)) return { device: 'kb1', actions: true };
  if (state.screen === 'lobby') {
    const kbs = keyboardsOf(state.lobby.slots.map((s) => (s.kind === 'human' ? s.device : null)));
    return { device: kbs.length === 0 ? 'kb1' : kbs.length === 1 ? (kbs[0] ?? null) : null, actions: false };
  }
  const kbs = keyboardsOf(state.bindings);
  return { device: kbs.length === 1 ? (kbs[0] ?? null) : null, actions: true };
}

function withSoloEffect(prev: FlowState, r: FlowResult): FlowResult {
  if (r.state === prev) return r;
  const before = soloKeyboardOf(prev);
  const after = soloKeyboardOf(r.state);
  if (prev.screen === r.state.screen && before.device === after.device && before.actions === after.actions) return r;
  const effect: FlowEffect = { type: 'soloKeyboard', device: after.device, actions: after.actions };
  return { state: r.state, effects: [...r.effects, effect] };
}

// ---- 入力の振り分け ----

function reducePress(state: FlowState, press: DevicePress): FlowResult {
  if (state.pause !== null) return reducePausePress(state, press);
  switch (state.screen) {
    case 'title': return reduceTitle(state);
    case 'modeSelect': return reduceModeSelect(state, press);
    case 'howto': return reduceHowto(state, press);
    case 'settings': return reduceSettings(state, press);
    case 'journeyMap': return reduceJourneyMap(state, press);
    case 'lobby': return reduceLobbyPress(state, press);
    case 'playing': return press.button === 'pause' ? openUserPause(state, press.device) : unchanged(state);
    case 'scoreboard': return reduceScoreboardPress(state, press);
    case 'result': return reduceResultPress(state, press);
    default: return unchanged(state);
  }
}

function reduceTick(state: FlowState, dt: number): FlowResult {
  if (!(dt > 0) || !Number.isFinite(dt)) return unchanged(state);
  if (state.pause !== null) return unchanged(state);   // ポーズ中は試合の時間 (screenT、spectate) を進めない
  if (state.screen === 'lobby') return tickLobby(state, dt);
  if (MATCH_TICK_SCREENS.has(state.screen)) return tickMatch(state, dt);
  return { state: { ...state, screenT: state.screenT + dt }, effects: [] };
}

function debugSetWhim(state: FlowState, whim: Parameters<typeof setNextWhim>[1]): FlowResult {
  const match: MatchState | null = state.match;
  return match === null ? unchanged(state) : { state: { ...state, match: setNextWhim(match, whim) }, effects: [] };
}

function reduceEvent(state: FlowState, event: FlowEvent): FlowResult {
  switch (event.type) {
    case 'press': return reducePress(state, event.press);
    case 'tick': return reduceTick(state, event.dt);
    case 'roundEnded': return onRoundEnded(state, event.final);
    case 'simProgress': return reduceSimProgress(state, event);
    case 'humansOut': return startSpectate(state);
    case 'skipRound': return skipRound(state);
    case 'debugSetWhim': return debugSetWhim(state, event.whim);
    case 'deviceLost': return state.screen === 'lobby' ? onLobbyDeviceLost(state, event.device) : onDeviceLost(state, event.device);
    case 'visibility': return onVisibility(state, event.hidden);
    case 'dateChanged': return state.match !== null || state.dateKey === event.dateKey ? unchanged(state) : { state: { ...state, dateKey: event.dateKey }, effects: [] };
    case 'quickStart': return quickStart(state, event.config, event.bindings);
    default: return unchanged(state);
  }
}

/** 状態 + イベント → 新しい状態 + effects。未知のイベントや画面に合わないイベントでは、状態をそのまま返す。 */
export function flowReduce(state: FlowState, event: FlowEvent): FlowResult {
  if (typeof event !== 'object' || event === null) return unchanged(state);
  return withSoloEffect(state, reduceEvent(state, event));
}
