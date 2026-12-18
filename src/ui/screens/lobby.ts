// ロビー (REV9 2-3): 上段は 4 列 (頭にプレイヤー色の細い横線と提灯の印、名前、状態、その人のキー)。横罫 1 本をはさんで、
// 下段は設定 5 行をラベル列と値列で揃える。値は選択肢を横に並べ、選ばれているものだけ生成り。注意書きは該当する行の右端に朱の小さい字。
// 列は flow.lobby.slots だけを描く。CPU の枠もチームの色も slots にある。
import type Phaser from 'phaser';
import type { DeviceId } from '../../app/flowTypes';
import type { UiModel } from '../../contracts/ui';
import { UI_TEXT } from '../../config/text';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { countHumans } from '../format';
import { COLOR } from '../theme';
import {
  colX, makeDimmer, makeHintBar, makeItem, makeMenuBackdrop, makeNavPointer, makeNote, makeRoot, makeRule, makeSettingsList, makeTitle, pinToScreen, pointerDevice, sendMenuPress,
  setShown, SLOT, spanW, stepButtons,
  type LabelCell, type SettingsList, type View,
} from '../widgets';
import { HINT_BACK, HINT_LEFT_RIGHT, HINT_UP_DOWN } from './menu/hints';
import { createLobbyColumn, type LobbyColumn } from './menu/lobbyColumn';
import { lobbyRows, type LobbyRowSpec } from './menu/lobbyRows';

const LOBBY_DIM = 0.42;
const RULE_Y = 400;
const ROW_TOP = 416;
const ROW_PITCH = 42;
const H = UI_TEXT.menu.hint;
const EMPTY_INPUT = { options: { teamMode: 'ffa', botCount: 3, botLevel: 'normal', goal: 10, island: 'random' }, humans: 0, botSlots: 3 } as const;

/** マウスの出し先。設定行は先頭の参加者の押下だけを受けるので、押下の持ち主は pointerDevice が決める。 */
interface LobbyPointer {
  readonly onRow: (row: number) => void;
  readonly onOption: (row: number, option: number) => void;
}

function makeList(scene: Phaser.Scene, root: Phaser.GameObjects.Container, daily: boolean, pointer: LobbyPointer): SettingsList {
  const specs = lobbyRows({ ...EMPTY_INPUT, daily });
  return makeSettingsList(scene, root, {
    pointer: { onRow: pointer.onRow, onOption: pointer.onOption, onBar: pointer.onRow },
    top: ROW_TOP, labelX: colX(0), valueX: colX(3), pitch: ROW_PITCH, valueRight: colX(11), selected: -1,
    rows: specs.map((s) => ({ label: s.label, options: s.options, selected: s.selected })),
  });
}

function paintList(list: SettingsList, specs: readonly LobbyRowSpec[], cursor: number, realTime: number): void {
  specs.forEach((s, r) => {
    const row = list.row(r);
    row.setOptions(s.options);
    row.setSelected(s.selected);
    row.setNote(s.note);
    row.setDisabledOptions(s.disabled);
    row.setEnabled(s.enabled);
  });
  list.setFocus(cursor);
  list.update(realTime);
}

export function createLobbyScreen(scene: Phaser.Scene): View {
  const root = makeRoot(scene, DEPTH.screens);
  // 4 列が画面いっぱいに並ぶので、右の列 (島の上) も読めるよう、全面にも薄く濃紺を重ねる
  makeDimmer(scene, root, VIEW_W, VIEW_H, LOBBY_DIM);
  makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);
  const title = makeTitle(scene, root, colX(0), SLOT.titleY - 8, UI_TEXT.lobby.header, { seal: UI_TEXT.menu.lobby.seal, size: 56 });
  const topRight: LabelCell = makeItem(scene, root, SLOT.right, SLOT.titleY + 12, '', { originX: 1, size: 32 });
  const locked = makeNote(scene, root, SLOT.right, SLOT.titleY + 56, UI_TEXT.title.audioLocked, { originX: 1 });
  const columns: readonly LobbyColumn[] = [0, 1, 2, 3].map((i) => createLobbyColumn(scene, root, i));
  makeRule(scene, root, colX(0), RULE_Y, spanW(12));
  let device: DeviceId = 'kb1';
  let latest: readonly LobbyRowSpec[] = lobbyRows({ ...EMPTY_INPUT, daily: false });
  const nav = makeNavPointer({ prev: 'up', next: 'down', device: () => device });
  const pointer: LobbyPointer = {
    onRow: nav.hover,
    onOption: (row, option) => {
      nav.hover(row);
      for (const b of stepButtons(latest[row]?.selected ?? option, option, 'left', 'right')) sendMenuPress(device, b);
    },
  };
  const lists = { versus: makeList(scene, root, false, pointer), daily: makeList(scene, root, true, pointer) };
  const bottomNote = makeNote(scene, root, SLOT.right, SLOT.hintY, '', { originX: 1, originY: 0.5 });
  makeHintBar(scene, root).setItems([{ ...HINT_UP_DOWN, label: H.row }, { ...HINT_LEFT_RIGHT, label: H.changeLeader }, HINT_BACK]);
  pinToScreen(root);

  return {
    root,
    update(model: UiModel): void {
      const lobby = model.flow.lobby;
      const o = lobby.options;
      const daily = model.flow.mode === 'daily';
      const humans = countHumans(lobby.slots);
      title.set(daily ? UI_TEXT.lobby.dailyHeader : UI_TEXT.lobby.header);
      lobby.slots.forEach((slot, i) => { columns[i]?.update(slot, model, o.teamMode); columns[i]?.tick(model.realTime); });
      setShown(lists.versus.root, !daily);
      setShown(lists.daily.root, daily);
      const botSlots = lobby.slots.filter((s) => s.kind === 'bot').length;
      const specs = lobbyRows({ options: o, humans, botSlots, daily });
      latest = specs;
      device = pointerDevice(model.flow);
      nav.sync(lobby.cursor);
      paintList(daily ? lists.daily : lists.versus, specs, lobby.cursor, model.realTime);
      // 右上: カウントダウン (朱) がなければ今日のベスト
      const c = lobby.countdown;
      const todaysBest = daily && model.flow.save.dailyBest?.dateKey === model.flow.dateKey ? model.flow.save.dailyBest : null;
      topRight.set(c !== null ? UI_TEXT.menu.lobby.countdown(Math.max(1, Math.ceil(c))) : todaysBest === null ? '' : UI_TEXT.result.best(todaysBest.score));
      topRight.setColor(c !== null ? COLOR.shu : COLOR.text);
      setShown(locked.obj, model.audioLocked);
      const anyPad = (['pad0', 'pad1', 'pad2', 'pad3'] as const).some((d) => model.connected[d]);
      bottomNote.set(anyPad ? UI_TEXT.lobby.kbHint : UI_TEXT.lobby.padHint);
    },
  };
}
