// ポーズ (A-10)。playing 中の pause、パッドの切断、タブの非表示で開く。純粋関数。
import {
  SETTING_ROWS, changeSettings, clampIndex, endSessionEffects, horizontalDelta, howtoStep, humanDevices, isBack, isKeyboard, isSelect, leaveMatchEffects,
  result, sfx, toJourneyMap, toLobbyFromMatch, toTitle, unchanged, verticalDelta, wrapIndex,
} from './flowMenus';
import type { DeviceId, DevicePress, FlowResult, FlowState, PauseState } from './flowTypes';

/** ポーズメニューの項目 (A-10)。 */
export const PAUSE_ITEMS = ['resume', 'howto', 'settings', 'lobby', 'title'] as const;
type PauseItem = (typeof PAUSE_ITEMS)[number];

const MENU_VIEW_BASE: Pick<PauseState, 'cursor' | 'view' | 'confirm'> = { cursor: 0, view: 'menu', confirm: null };

function open(state: FlowState, pause: PauseState): FlowResult {
  return result({ ...state, pause }, sfx('pause'));
}

const canOpen = (state: FlowState): boolean => state.screen === 'playing' && state.pause === null && state.match !== null;

/** playing 中の pause 押下。押した人 (device) が owner になる。 */
export function openUserPause(state: FlowState, device: DeviceId): FlowResult {
  // 参加していないデバイス (Esc / P の kb1 など) が開いたポーズは「誰でも」操作できる (表示と一致させる)
  const owner = humanDevices(state).includes(device) ? device : null;
  return canOpen(state) ? open(state, { owner, reason: 'user', ...MENU_VIEW_BASE, lostDevice: null }) : unchanged(state);
}

/** 人間のデバイスが切れたら自動でポーズ (誰でも操作できる)。 */
export function onDeviceLost(state: FlowState, device: DeviceId): FlowResult {
  // ポーズした人のパッドが切れたら、誰でも操作できる切断ポーズにする (誰も解除できなくなるのを防ぐ)
  if (state.pause !== null && state.pause.owner === device) {
    return result({ ...state, pause: { ...state.pause, owner: null, reason: 'padLost', lostDevice: device, view: 'menu', confirm: null } });
  }
  if (!canOpen(state) || !humanDevices(state).includes(device)) return unchanged(state);
  return open(state, { owner: null, reason: 'padLost', ...MENU_VIEW_BASE, lostDevice: device });
}

export function onVisibility(state: FlowState, hidden: boolean): FlowResult {
  if (!hidden || !canOpen(state)) return unchanged(state);
  return open(state, { owner: null, reason: 'hidden', ...MENU_VIEW_BASE, lostDevice: null });
}

const closePause = (state: FlowState): FlowResult => result({ ...state, pause: null }, sfx('uiConfirm'));

/** 確認の状態を解いた pause (カーソル移動・戻る・下位画面で使う)。 */
const unconfirmed = (pause: PauseState, patch: Partial<PauseState> = {}): PauseState => ({ ...pause, ...patch, confirm: null });

function withPause(state: FlowState, pause: PauseState, ...effects: ReturnType<typeof sfx>[]): FlowResult {
  return result({ ...state, pause }, ...effects);
}

function leave(state: FlowState, item: 'lobby' | 'title'): FlowResult {
  const cleared: FlowState = { ...state, pause: null };
  if (item === 'title') return toTitle(cleared, [...endSessionEffects(false), sfx('uiConfirm')]);
  if (state.mode === 'journey') return toJourneyMap(cleared, state.journey?.night ?? 1, [...leaveMatchEffects(false), sfx('uiConfirm')]);
  return toLobbyFromMatch(cleared, [...leaveMatchEffects(false), sfx('uiConfirm')]);
}

function selectItem(state: FlowState, pause: PauseState, item: PauseItem): FlowResult {
  switch (item) {
    case 'resume': return closePause(state);
    case 'howto': return withPause(state, unconfirmed(pause, { view: 'howto', howtoPage: 0 }), sfx('uiConfirm'));
    case 'settings': return withPause(state, unconfirmed(pause, { view: 'settings', cursor: 0 }), sfx('uiConfirm'));
    // 「もどる」は2回の決定で確定する (試合が消えるので)
    case 'lobby':
    case 'title': return pause.confirm === item ? leave(state, item) : withPause(state, { ...pause, confirm: item }, sfx('uiMove'));
  }
}

function reduceMenu(state: FlowState, pause: PauseState, press: DevicePress): FlowResult {
  const move = verticalDelta(press.button);
  if (move !== 0) {
    const cursor = clampIndex(pause.cursor + move, PAUSE_ITEMS.length);   // 端で止める (上を押して一番下の「もどる」へ行かない)
    return cursor === pause.cursor ? unchanged(state) : withPause(state, unconfirmed(pause, { cursor }), sfx('uiMove'));
  }
  if (isSelect(press.button)) return selectItem(state, pause, PAUSE_ITEMS[clampIndex(pause.cursor, PAUSE_ITEMS.length)] ?? 'resume');
  if (press.button === 'pause' || isBack(press)) return closePause(state);
  return unchanged(state);
}

/** サブ画面から戻る。カーソルはメニューのその項目に合わせる。 */
function backToMenu(state: FlowState, pause: PauseState, item: PauseItem): FlowResult {
  return withPause(state, unconfirmed(pause, { view: 'menu', cursor: PAUSE_ITEMS.indexOf(item) }), sfx('uiCancel'));
}

function reduceSettings(state: FlowState, pause: PauseState, press: DevicePress): FlowResult {
  if (press.button === 'pause' || isBack(press)) return backToMenu(state, pause, 'settings');
  const move = verticalDelta(press.button);
  if (move !== 0) return withPause(state, { ...pause, cursor: wrapIndex(pause.cursor, move, SETTING_ROWS) }, sfx('uiMove'));
  const dir = horizontalDelta(press.button);
  return dir === 0 ? unchanged(state) : changeSettings(state, pause.cursor, dir);
}

/** 「操作を見る」: 左右でめくり、決定で次の頁、最後の頁の決定か戻る (パッドの Start も) でメニューへ。 */
function reduceHowtoView(state: FlowState, pause: PauseState, press: DevicePress): FlowResult {
  const step = press.button === 'pause' ? ({ kind: 'exit' } as const) : howtoStep(pause.howtoPage ?? 0, press);
  if (step.kind === 'exit') return backToMenu(state, pause, 'howto');
  return step.kind === 'page' ? withPause(state, { ...pause, howtoPage: step.page }, sfx('uiMove')) : unchanged(state);
}

/** パッドが外れた人が戻ってきて (同じ index) 何か押したら復帰。 */
function isReconnect(pause: PauseState, press: DevicePress): boolean {
  return pause.reason === 'padLost' && pause.lostDevice === press.device && pause.view === 'menu'
    && (isSelect(press.button) || press.button === 'pause');
}

/** つなぎ直したパッドの index が変わったとき、bindings (とロビーの枠) の lostDevice の席をそのパッドへ付け替えて再開する。 */
function reseatPad(state: FlowState, pause: PauseState, press: DevicePress): FlowResult | null {
  const lost = pause.lostDevice;
  const isNewPad = !isKeyboard(press.device) && !state.bindings.includes(press.device);
  if (pause.reason !== 'padLost' || lost === null || pause.view !== 'menu' || !isNewPad) return null;
  if (!(isSelect(press.button) || press.button === 'pause') || !state.bindings.includes(lost)) return null;
  const swap = (d: DeviceId | null): DeviceId | null => (d === lost ? press.device : d);
  const slots = state.lobby.slots.map((slot) => (slot.device === lost ? { ...slot, device: press.device } : slot));
  return closePause({ ...state, bindings: state.bindings.map(swap), lobby: { ...state.lobby, slots } });
}

/** ポーズ中の押下。操作できるのは owner (自動ポーズなら誰でも)。 */
export function reducePausePress(state: FlowState, press: DevicePress): FlowResult {
  const { pause } = state;
  if (pause === null) return unchanged(state);
  if (isReconnect(pause, press)) return closePause(state);
  const reseated = reseatPad(state, pause, press);
  if (reseated !== null) return reseated;
  if (pause.owner !== null && pause.owner !== press.device) return unchanged(state);
  switch (pause.view) {
    case 'menu': return reduceMenu(state, pause, press);
    case 'howto': return reduceHowtoView(state, pause, press);
    case 'settings': return reduceSettings(state, pause, press);
  }
}
