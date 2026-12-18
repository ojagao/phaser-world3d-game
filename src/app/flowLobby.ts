// ロビー (A-4、A-5-2、A-9)。参加、準備、設定、CPU 枠とチームの同期、開始。純粋関数。
import { FLOW_TIMING } from '../config/flow';
import { DEFAULT_MODS } from '../config/tuning';
import { planTeams } from '../sim/match';
import type { BotLevel, BotStyle, GameMode, IslandKind, MatchConfig, ParticipantSpec, PlayerId, TeamMode } from '../sim/types';
import { dailyMatchConfig } from './daily';
import {
  MODE_ITEMS, clampIndex, horizontalDelta, isBack, isKeyboard, isSelect, result, seedOf, sfx, toModeSelect, unchanged, verticalDelta, wrapIndex,
} from './flowMenus';
import { startMatch } from './flowMatch';
import type { DeviceId, DevicePress, FlowEffect, FlowResult, FlowState, LobbyOptions, LobbySlot, LobbyState } from './flowTypes';

const SEATS: readonly PlayerId[] = [0, 1, 2, 3];
/** CPU の性格は枠ごとに 突撃 → 待ち伏せ → 漁夫 の順。 */
const BOT_STYLES: readonly BotStyle[] = ['rusher', 'camper', 'opportunist'];
const TEAM_MODES: readonly TeamMode[] = ['ffa', 'humansVsCpu', 'pairs'];
const BOT_LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard'];
const GOALS: readonly LobbyOptions['goal'][] = [5, 10, 15];
const ISLANDS: readonly LobbyOptions['island'][] = ['random', 'twin', 'crescent', 'atoll'];
const BOT_COUNTS: readonly LobbyOptions['botCount'][] = [0, 1, 2, 3];
const MAX_COOP_HUMANS = 2;

/** 設定の行。 */
export type Row = 'team' | 'bots' | 'level' | 'goal' | 'island';
const ROWS: readonly Row[] = ['team', 'bots', 'level', 'goal', 'island'];

const EMPTY_SLOT: LobbySlot = { kind: 'empty', device: null, ready: false, botLevel: 'normal', botStyle: 'rusher', team: 0, notice: null };

// ---- 取り出し ----

const humanSlots = (lobby: LobbyState): readonly LobbySlot[] => lobby.slots.filter((s) => s.kind === 'human');
const slotIndexOf = (lobby: LobbyState, device: DeviceId): number => lobby.slots.findIndex((s) => s.kind === 'human' && s.device === device);
const keyboardCount = (lobby: LobbyState): number => humanSlots(lobby).filter((s) => s.device !== null && isKeyboard(s.device)).length;

function replaceSlot(lobby: LobbyState, index: number, slot: LobbySlot): LobbyState {
  return { ...lobby, slots: lobby.slots.map((s, i) => (i === index ? slot : s)) };
}

/** 全員準備OK、かつ合計2体以上 (人間 + CPU)。 */
function canStart(lobby: LobbyState): boolean {
  const humans = humanSlots(lobby);
  const total = lobby.slots.filter((s) => s.kind !== 'empty').length;
  return humans.length >= 1 && humans.every((s) => s.ready) && total >= 2;
}

// ---- 同期 (CPU の枠、チーム、協力の解除、カウントダウン) ----

/** 参加・退出・設定変更のたびに呼ぶ。slots が表示の唯一の元。restart のとき、カウントダウンを最初からにする。 */
export function syncLobby(lobby: LobbyState, restart = false): LobbyState {
  const humanIds = lobby.slots.flatMap((s, i) => (s.kind === 'human' ? [SEATS[i] as PlayerId] : []));
  const coopBroken = lobby.options.teamMode === 'humansVsCpu' && humanIds.length > MAX_COOP_HUMANS;
  const teamMode: TeamMode = coopBroken ? 'ffa' : lobby.options.teamMode;
  const plan = humanIds.length === 0 ? null : planTeams(teamMode, humanIds, lobby.options.botCount);
  const teamOf = new Map((plan?.seats ?? []).map((seat) => [seat.id, seat.team]));
  const botIds = (plan?.seats ?? []).filter((seat) => seat.isBot).map((seat) => seat.id);
  const arrowsTaken = lobby.slots.some((s) => s.kind === 'human' && s.device === ARROW_DEVICE);
  const slots = lobby.slots.map((slot, i): LobbySlot => {
    const id = SEATS[i] as PlayerId;
    // 矢印を取った人 (kb4) が抜けたら、知らせも消す
    if (slot.kind === 'human') return { ...slot, team: teamOf.get(id) ?? slot.team, notice: arrowsTaken ? slot.notice : null };
    if (!botIds.includes(id)) return EMPTY_SLOT;
    const style = BOT_STYLES[botIds.indexOf(id) % BOT_STYLES.length] ?? 'rusher';
    return { kind: 'bot', device: null, ready: true, botLevel: lobby.options.botLevel, botStyle: style, team: teamOf.get(id) ?? 0, notice: null };
  });
  // options.botCount は希望値。チーム戦を経由しても、人が抜けても書き換えない (teamMode だけ同期する)
  const synced: LobbyState = { ...lobby, slots, options: { ...lobby.options, teamMode } };
  const countdown = canStart(synced) ? (restart ? FLOW_TIMING.lobbyCountdown : lobby.countdown ?? FLOW_TIMING.lobbyCountdown) : null;
  return { ...synced, countdown };
}

// ---- 試合の設定を作る ----

function participantsOf(lobby: LobbyState): readonly ParticipantSpec[] {
  return lobby.slots.flatMap((slot, i): ParticipantSpec[] => {
    if (slot.kind === 'empty') return [];
    return [{ id: SEATS[i] as PlayerId, team: slot.team, isBot: slot.kind === 'bot', botLevel: slot.botLevel, botStyle: slot.botStyle, mods: DEFAULT_MODS }];
  });
}

/** ロビーから MatchConfig と bindings (添字 = PlayerId。人間の操作デバイス) を作る。 */
export function buildMatchConfig(
  lobby: LobbyState, mode: GameMode, dateKey: string, seed: number,
): { readonly config: MatchConfig; readonly bindings: readonly (DeviceId | null)[] } {
  const participants = participantsOf(lobby);
  const bindings = lobby.slots.map((s) => (s.kind === 'human' ? s.device : null));
  const { options } = lobby;
  if (mode === 'daily') return { config: dailyMatchConfig(dateKey, participants, options.teamMode), bindings };
  const config: MatchConfig = {
    mode: 'versus', teamMode: options.teamMode, goal: options.goal, fixedRounds: null, participants,
    islandChoice: options.island as IslandKind | 'random', baseSeed: seed, presets: null, whimOverride: null, rubberBand: true,
  };
  return { config, bindings };
}

function startFromLobby(state: FlowState): FlowResult {
  const { config, bindings } = buildMatchConfig(state.lobby, state.mode ?? 'versus', state.dateKey, seedOf(state));
  return startMatch(state, config, bindings, null);
}

// ---- 参加 / 準備 / 退出 ----

/**
 * 矢印キーは、キーボードが 1 台のあいだだけ「どの人の移動」にもなる (ソロ別名。flow.soloKeyboardOf)。
 * 矢印を専用の割り当てにしている 4 人目のキーボード (kb4) が参加すると、いま矢印で動かしている 1 台目の人は矢印が使えなくなる。
 * そのときだけ知らせる (TFGH や IJKL の 2 台目が来ても、矢印を取る人はいないので知らせない)。
 */
const ARROW_DEVICE: DeviceId = 'kb4';

function arrowsOffFor(lobby: LobbyState, joining: DeviceId): LobbyState {
  if (joining !== ARROW_DEVICE || keyboardCount(lobby) !== 1) return lobby;
  const index = lobby.slots.findIndex((s) => s.kind === 'human' && s.device !== null && isKeyboard(s.device));
  const slot = lobby.slots[index];
  return slot === undefined ? lobby : replaceSlot(lobby, index, { ...slot, ready: false, notice: 'arrowsOff' });
}

function join(state: FlowState, device: DeviceId): FlowResult {
  const index = state.lobby.slots.findIndex((s) => s.kind !== 'human');
  if (index < 0) return unchanged(state);
  const noticed = arrowsOffFor(state.lobby, device);
  const slot: LobbySlot = { ...EMPTY_SLOT, kind: 'human', device };
  return result({ ...state, lobby: syncLobby(replaceSlot(noticed, index, slot), true) }, sfx('join'));
}

function setReady(state: FlowState, index: number): FlowResult {
  const slot = state.lobby.slots[index];
  if (slot === undefined || slot.ready) return unchanged(state);
  const lobby = syncLobby(replaceSlot(state.lobby, index, { ...slot, ready: true, notice: null }), true);
  return result({ ...state, lobby }, sfx('ready'));
}

function stepBack(state: FlowState, index: number): FlowResult {
  const slot = state.lobby.slots[index];
  if (slot === undefined) return unchanged(state);
  const next = slot.ready ? { ...slot, ready: false } : EMPTY_SLOT;
  return result({ ...state, lobby: syncLobby(replaceSlot(state.lobby, index, next), true) }, sfx('uiCancel'));
}

/** ロビーでパッドなどが切れたら、その人の枠を空にしてカウントダウンをやり直す。 */
export function onLobbyDeviceLost(state: FlowState, device: DeviceId): FlowResult {
  const index = slotIndexOf(state.lobby, device);
  if (index < 0) return unchanged(state);
  return result({ ...state, lobby: syncLobby(replaceSlot(state.lobby, index, EMPTY_SLOT), true) }, sfx('uiCancel'));
}

// ---- 設定 ----

/** 設定の行が変えられるか (ui の灰表示と同じ規則を使う)。 */
export function lobbyRowEnabled(row: Row, teamMode: TeamMode, mode: GameMode | null): boolean {
  if (row === 'bots') return teamMode === 'ffa';
  if (row === 'goal' || row === 'island') return mode !== 'daily';
  return true;
}

const rowEnabled = (state: FlowState, row: Row): boolean => lobbyRowEnabled(row, state.lobby.options.teamMode, state.mode);

function nextRow(state: FlowState, from: number, dir: number): number {
  for (let step = 1; step <= ROWS.length; step++) {
    const index = wrapIndex(from, dir * step, ROWS.length);
    if (rowEnabled(state, ROWS[index] as Row)) return index;
  }
  return from;
}

function pick<T>(list: readonly T[], value: T, dir: number): T {
  return list[clampIndex(list.indexOf(value) + dir, list.length)] ?? value;
}

/** CPU の数: 実際に入っている数を起点に 1 つ増減し、[max(0, 2 − 人数), 4 − 人数] に収める。端では options をそのまま返す。 */
function changeBots(lobby: LobbyState, dir: number): LobbyOptions {
  const o = lobby.options;
  const humans = humanSlots(lobby).length;
  const actual = lobby.slots.filter((s) => s.kind === 'bot').length;
  const min = Math.max(0, 2 - humans);
  const max = Math.min(BOT_COUNTS.length - 1, 4 - humans);
  const next = Math.min(max, Math.max(min, actual + dir));
  return next === actual ? o : { ...o, botCount: next as LobbyOptions['botCount'] };
}

function changeOption(state: FlowState, row: Row, dir: number): LobbyOptions {
  const o = state.lobby.options;
  switch (row) {
    case 'team': {
      const allowed = TEAM_MODES.filter((m) => m !== 'humansVsCpu' || humanSlots(state.lobby).length <= MAX_COOP_HUMANS);
      return { ...o, teamMode: pick(allowed, o.teamMode, dir) };
    }
    case 'bots': return changeBots(state.lobby, dir);
    case 'level': return { ...o, botLevel: pick(BOT_LEVELS, o.botLevel, dir) };
    case 'goal': return { ...o, goal: pick(GOALS, o.goal, dir) };
    case 'island': return { ...o, island: pick(ISLANDS, o.island, dir) };
  }
}

/** 先頭の人間だけが設定を変える。 */
function reduceSettingsPress(state: FlowState, press: DevicePress): FlowResult {
  const vertical = verticalDelta(press.button);
  if (vertical !== 0) return result({ ...state, lobby: { ...state.lobby, cursor: nextRow(state, state.lobby.cursor, vertical) } }, sfx('uiMove'));
  const dir = horizontalDelta(press.button);
  const row = ROWS[state.lobby.cursor];
  if (dir === 0 || row === undefined || !rowEnabled(state, row)) return unchanged(state);
  const options = changeOption(state, row, dir);
  if (options === state.lobby.options) return unchanged(state);
  const lobby = syncLobby({ ...state.lobby, options }, true);
  const changed = lobby.options.teamMode !== state.lobby.options.teamMode || options.botCount !== state.lobby.options.botCount
    || options.botLevel !== state.lobby.options.botLevel || options.goal !== state.lobby.options.goal || options.island !== state.lobby.options.island;
  return changed ? result({ ...state, lobby }, sfx('uiMove')) : unchanged(state);
}

// ---- 押下 ----

export function reduceLobbyPress(state: FlowState, press: DevicePress): FlowResult {
  const { lobby } = state;
  const index = slotIndexOf(lobby, press.device);
  const modeCursor = MODE_ITEMS.indexOf(state.mode === 'daily' ? 'daily' : 'versus');
  if (press.button === 'pause') {
    if (!isKeyboard(press.device)) return unchanged(state);
    // Esc / P は kb1 の pause。参加中ならその枠の取り消し、他の人が参加中なら何もしない、誰もいなければモード選択へ
    if (index >= 0) return stepBack(state, index);
    return humanSlots(lobby).length === 0 ? toModeSelect(state, modeCursor, [sfx('uiCancel')]) : unchanged(state);
  }
  if (isSelect(press.button)) return index >= 0 ? setReady(state, index) : join(state, press.device);
  if (isBack(press)) {
    if (index >= 0) return stepBack(state, index);
    return humanSlots(lobby).length === 0 ? toModeSelect(state, modeCursor, [sfx('uiCancel')]) : unchanged(state);
  }
  const first = humanSlots(lobby)[0];
  return first !== undefined && first.device === press.device ? reduceSettingsPress(state, press) : unchanged(state);
}

/** カウントダウンを進める。0 になったら試合を始める。 */
export function tickLobby(state: FlowState, dt: number): FlowResult {
  const ticked: FlowState = { ...state, screenT: state.screenT + dt };
  const { countdown } = ticked.lobby;
  if (countdown === null) return result(ticked);
  const left = countdown - dt;
  if (left <= 1e-9) {
    return startFromLobby({ ...ticked, lobby: { ...ticked.lobby, countdown: null } });
  }
  const effects: FlowEffect[] = Math.ceil(left - 1e-9) < Math.ceil(countdown - 1e-9) ? [sfx('countdown')] : [];
  return result({ ...ticked, lobby: { ...ticked.lobby, countdown: left } }, ...effects);
}
