// 画面遷移の土台と、試合の外のメニュー画面 (title / modeSelect / howto / settings)。純粋関数。
import type { SfxId } from '../contracts/audio';
import { hash2 } from '../shared/rng';
import { HOWTO_PAGE_COUNT } from './flowTypes';
import type {
  Button, DeviceId, DevicePress, FlowEffect, FlowResult, FlowState, LobbyState, Screen,
} from './flowTypes';
import type { SaveData, Settings } from './saveTypes';

export const MODE_ITEMS = ['versus', 'journey', 'daily', 'howto', 'settings'] as const;
export const NO_BINDINGS: readonly (DeviceId | null)[] = [null, null, null, null];
export const MAX_NIGHT = 6;

// ---- 小さな部品 ----

export const sfx = (id: SfxId): FlowEffect => ({ type: 'sfx', id });
export const result = (state: FlowState, ...effects: FlowEffect[]): FlowResult => ({ state, effects });
export const unchanged = (state: FlowState): FlowResult => ({ state, effects: [] });

export const isKeyboard = (device: DeviceId): boolean => device.startsWith('kb');
export const isSelect = (button: Button): boolean => button === 'dash' || button === 'confirm';
/** メニューの「戻る」: B / cancel、またはキーボードの Escape (pause)。パッドの Start は戻るに使わない。 */
export const isBack = (press: DevicePress): boolean =>
  press.button === 'burst' || press.button === 'cancel' || (press.button === 'pause' && isKeyboard(press.device));

export const wrapIndex = (index: number, delta: number, count: number): number => (((index + delta) % count) + count) % count;
export const clampIndex = (index: number, count: number): number => Math.min(count - 1, Math.max(0, index));

/** up/left = -1、down/right = +1。方向以外は 0。 */
export function verticalDelta(button: Button): number {
  return button === 'up' ? -1 : button === 'down' ? 1 : 0;
}
export function horizontalDelta(button: Button): number {
  return button === 'left' ? -1 : button === 'right' ? 1 : 0;
}

export function humanDevices(state: FlowState): readonly DeviceId[] {
  return state.bindings.filter((d): d is DeviceId => d !== null);
}

/** createFlow が渡された seed と、保存済みの試合数から、新しい試合ごとの種を作る。 */
export function seedOf(state: FlowState): number {
  const base = Math.floor(hash2(state.seed, state.save.totals.matches, 0x6d) * 4294967296);
  return Math.floor(hash2(base, state.matchesStarted ?? 0, 0x6e) * 4294967296);
}

// ---- 状態の作り方 ----

export function emptyLobby(): LobbyState {
  const slot = { kind: 'empty', device: null, ready: false, botLevel: 'normal', botStyle: 'rusher', team: 0, notice: null } as const;
  return {
    slots: [slot, slot, slot, slot],
    options: { teamMode: 'ffa', botCount: 3, botLevel: 'normal', goal: 10, island: 'random' },
    cursor: 0,
    countdown: null,
  };
}

/** 画面に入る。画面ごとの値 (screenT、カーソル、ポーズ、観戦) をそろえて初期化する。 */
export function enterScreen(state: FlowState, screen: Screen, patch: Partial<FlowState> = {}): FlowState {
  return { ...state, screen, screenT: 0, lastPressT: -1, lastPressByDevice: {}, introCountdown: null, howtoPage: 0, cursor: 0, pause: null, spectate: null, ...patch };
}

export function attractEffects(): FlowEffect[] {
  return [{ type: 'startAttract' }, { type: 'music', mode: 'menu' }, { type: 'camera', mode: 'attract', focusIds: [], duration: 0 }];
}

/** セッションを止める effects (attract は含まない。toTitle が足す)。 */
export function endSessionEffects(fromResult: boolean): FlowEffect[] {
  return [
    { type: 'stopSession' },
    { type: 'timeScale', scale: 1 },
    ...(fromResult ? [{ type: 'dawn', on: false } as const] : []),
  ];
}

/** 試合を終えてメニュー (ロビー、地図) へ戻るときに出す effects。 */
export function leaveMatchEffects(fromResult: boolean): FlowEffect[] {
  return [...endSessionEffects(fromResult), ...attractEffects()];
}

function clearedMatch(state: FlowState): FlowState {
  return {
    ...state, match: null, journey: null, roundConfig: null, summary: null, awards: [], bindings: NO_BINDINGS, newDailyBest: false,
  };
}

export function toTitle(state: FlowState, extra: readonly FlowEffect[] = []): FlowResult {
  return { state: enterScreen(clearedMatch(state), 'title', { mode: null, returnTo: null }), effects: [...extra, ...attractEffects()] };
}

export function toModeSelect(state: FlowState, cursor: number, extra: readonly FlowEffect[] = []): FlowResult {
  return { state: enterScreen(clearedMatch(state), 'modeSelect', { cursor, mode: null, returnTo: null }), effects: [...extra] };
}

export function journeyMaxNight(save: SaveData): number {
  return Math.min(MAX_NIGHT, save.journeyBestNight + 1);
}

/** 旅の地図。cursor = 選んでいる夜 − 1 (0〜5)。 */
export function toJourneyMap(state: FlowState, night: number, extra: readonly FlowEffect[] = []): FlowResult {
  const index = clampIndex(night - 1, journeyMaxNight(state.save));
  return { state: enterScreen(clearedMatch(state), 'journeyMap', { cursor: index, mode: 'journey' }), effects: [...extra] };
}

/** 試合 (またはポーズ) からロビーへ。人間の準備OKとカウントダウンを解く。 */
export function toLobbyFromMatch(state: FlowState, extra: readonly FlowEffect[] = []): FlowResult {
  const slots = state.lobby.slots.map((s) => (s.kind === 'human' ? { ...s, ready: false, notice: null } : s));
  const lobby: LobbyState = { ...state.lobby, slots, countdown: null };
  return { state: enterScreen(clearedMatch(state), 'lobby', { lobby }), effects: [...extra] };
}

// ---- 設定 ----

export const SETTING_ROWS = 5;
const QUALITIES: readonly Settings['quality'][] = ['auto', 'high', 'mid', 'low'];
const SHAKES: readonly Settings['shake'][] = ['strong', 'weak', 'off'];
const RUMBLES: readonly boolean[] = [true, false];
const VOLUME_STEP = 0.1;

function stepIn<T>(list: readonly T[], value: T, dir: number): T {
  const index = list.indexOf(value);
  return list[clampIndex((index < 0 ? 0 : index) + dir, list.length)] ?? value;
}

const stepVolume = (value: number, dir: number): number => Math.round(Math.min(1, Math.max(0, value + dir * VOLUME_STEP)) * 10) / 10;

/** row: 0 BGM、1 SE、2 画質、3 揺れ、4 振動。端では止まる (回らない)。 */
export function adjustSettings(settings: Settings, row: number, dir: number): Settings {
  switch (row) {
    case 0: return { ...settings, bgmVolume: stepVolume(settings.bgmVolume, dir) };
    case 1: return { ...settings, seVolume: stepVolume(settings.seVolume, dir) };
    case 2: return { ...settings, quality: stepIn(QUALITIES, settings.quality, dir) };
    case 3: return { ...settings, shake: stepIn(SHAKES, settings.shake, dir) };
    case 4: return { ...settings, rumble: stepIn(RUMBLES, settings.rumble, dir) };
    default: return settings;
  }
}

const sameSettings = (a: Settings, b: Settings): boolean =>
  a.bgmVolume === b.bgmVolume && a.seVolume === b.seVolume && a.quality === b.quality && a.shake === b.shake && a.rumble === b.rumble;

/** 設定の変更を即 applySettings と save にする。値が変わらなければ何も出さない。 */
export function changeSettings(state: FlowState, row: number, dir: number): FlowResult {
  const next = adjustSettings(state.save.settings, row, dir);
  if (sameSettings(next, state.save.settings)) return unchanged(state);
  const data: SaveData = { ...state.save, settings: next };
  return result({ ...state, save: data }, sfx('uiMove'), { type: 'applySettings', settings: next }, { type: 'save', data });
}

// ---- 画面ごとの押下 ----

export function reduceTitle(state: FlowState): FlowResult {
  return result(enterScreen(state, 'modeSelect'), sfx('uiConfirm'));
}

function selectMode(state: FlowState, item: (typeof MODE_ITEMS)[number]): FlowResult {
  switch (item) {
    case 'versus':
    case 'daily':
      return result(enterScreen(state, 'lobby', { mode: item, lobby: emptyLobby() }), sfx('uiConfirm'));
    case 'journey':
      return toJourneyMap(state, journeyMaxNight(state.save), [sfx('uiConfirm')]);
    case 'howto':
    case 'settings':
      return result(enterScreen(state, item, { returnTo: 'modeSelect' }), sfx('uiConfirm'));
  }
}

export function reduceModeSelect(state: FlowState, press: DevicePress): FlowResult {
  // 上下に加えて左右でも選べる (右 = 下、左 = 上)
  const move = verticalDelta(press.button) + horizontalDelta(press.button);
  if (move !== 0) return result({ ...state, cursor: wrapIndex(state.cursor, move, MODE_ITEMS.length) }, sfx('uiMove'));
  if (isSelect(press.button)) return selectMode(state, MODE_ITEMS[clampIndex(state.cursor, MODE_ITEMS.length)] ?? 'versus');
  if (isBack(press)) return toTitle(state, [sfx('uiCancel')]);
  return unchanged(state);
}

/** howto / settings から戻る先 (モード選択のその項目にカーソルを合わせる)。 */
function backToModeSelect(state: FlowState, item: 'howto' | 'settings'): FlowResult {
  return toModeSelect(state, MODE_ITEMS.indexOf(item), [sfx('uiCancel')]);
}

export type HowtoStep = { readonly kind: 'stay' } | { readonly kind: 'page'; readonly page: number } | { readonly kind: 'exit' };

/**
 * あそびかたの 1 押下: 左右でめくる (端で止まる)、決定で次の頁、最後の頁の決定で抜ける、戻るで抜ける。
 * 画面のあそびかたとポーズの「操作を見る」が同じ規則を使う。
 */
export function howtoStep(page: number, press: DevicePress): HowtoStep {
  const current = clampIndex(page, HOWTO_PAGE_COUNT);
  if (isBack(press)) return { kind: 'exit' };
  const dir = horizontalDelta(press.button);
  if (dir !== 0) {
    const next = clampIndex(current + dir, HOWTO_PAGE_COUNT);
    return next === current ? { kind: 'stay' } : { kind: 'page', page: next };
  }
  if (!isSelect(press.button)) return { kind: 'stay' };
  return current >= HOWTO_PAGE_COUNT - 1 ? { kind: 'exit' } : { kind: 'page', page: current + 1 };
}

export function reduceHowto(state: FlowState, press: DevicePress): FlowResult {
  const step = howtoStep(state.howtoPage ?? 0, press);
  if (step.kind === 'exit') return backToModeSelect(state, 'howto');
  return step.kind === 'page' ? result({ ...state, howtoPage: step.page }, sfx('uiMove')) : unchanged(state);
}

export function reduceSettings(state: FlowState, press: DevicePress): FlowResult {
  if (isBack(press)) return backToModeSelect(state, 'settings');
  const move = verticalDelta(press.button);
  if (move !== 0) return result({ ...state, cursor: wrapIndex(state.cursor, move, SETTING_ROWS) }, sfx('uiMove'));
  const dir = horizontalDelta(press.button);
  return dir === 0 ? unchanged(state) : changeSettings(state, state.cursor, dir);
}
