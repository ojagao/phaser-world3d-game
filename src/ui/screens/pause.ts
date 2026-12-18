// ポーズ (REV9 2-3): 全面を濃紺 70% で暗くするだけ。箱は出さず、左に題と縦の項目の一覧 (設定と同じ配置)。
// 操作できるのはポーズした人 (自動ポーズのときは誰でも)。選択中は 提灯の印 + 朱 + 右へ寄る。
import type Phaser from 'phaser';
import type { DeviceId } from '../../app/flowTypes';
import type { UiModel } from '../../contracts/ui';
import { NAMES, UI_TEXT } from '../../config/text';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { labelWithSlot } from '../format';
import { COLOR } from '../theme';
import {
  colX, makeDimmer, makeHintBar, makeHotspot, makeItem, makeNavPointer, makeNote, makeRoot, makeSelectMark, makeTitle, pinToScreen, pointerDevice, SELECT, setShown, slideX,
  SLOT, spanW, textLineHeight, type View,
} from '../widgets';
import { createHowtoScreen } from './howto';
import { HINT_BACK, HINT_CONFIRM, HINT_UP_DOWN } from './menu/hints';
import { createSettingsScreen } from './settings';

/** 暗さは仕様どおり濃紺 70% (REV9 2-1)。HUD はポーズ中は隠す (ui/index.ts) ので、題や案内と重ならない。 */
const DIM = 0.7;
const ITEM_TOP = 232;
const ITEM_PITCH = 62;
const ITEM_PX = 34;
type ConfirmKind = 'lobby' | 'title';
const CONFIRM_INDEX: Readonly<Record<ConfirmKind, number>> = { lobby: 3, title: 4 };
const ITEMS = [UI_TEXT.pause.resume, UI_TEXT.pause.howto, UI_TEXT.pause.settings, UI_TEXT.pause.lobby, UI_TEXT.pause.title] as const;

/** デバイスを持つプレイヤーのラベル (bindings の添字 = PlayerId)。見つからなければ null。 */
function labelOfDevice(model: UiModel, device: string | null): string | null {
  if (device === null) return null;
  const id = model.flow.bindings.findIndex((d) => d === device);
  if (id < 0 || id > 3) return null;
  const bot = model.flow.match?.config.participants.find((p) => p.id === id)?.isBot ?? false;
  return labelWithSlot(bot ? NAMES.cpu : (NAMES.player[id] ?? ''), id as 0 | 1 | 2 | 3);
}

/** 「1P のパッドが外れました」。席が分からないときは名前を出さない (「パッド のパッド…」にしない)。 */
function padLostLine(model: UiModel, device: string | null): string {
  const label = labelOfDevice(model, device);
  if (label !== null) return UI_TEXT.pause.padLost(label);
  const n = device !== null && /^pad\d$/.test(device) ? Number(device.slice(3)) + 1 : null;
  return UI_TEXT.pause.padLostBare(n === null ? null : UI_TEXT.pause.padName(n));
}

function noticeText(model: UiModel): string {
  const p = model.flow.pause;
  if (p === null) return '';
  if (p.reason === 'padLost') return `${padLostLine(model, p.lostDevice)}\n${UI_TEXT.pause.padLostHint}`;
  if (p.reason === 'hidden') return UI_TEXT.pause.hidden;
  const owner = labelOfDevice(model, p.owner);
  return owner === null ? UI_TEXT.pause.anyone : UI_TEXT.pause.owner(owner);
}

export function createPauseScreen(scene: Phaser.Scene): View {
  const root = makeRoot(scene, DEPTH.pause);
  // 塗りの alpha は makeDimmer が持つ (ここで setAlpha し直すと 0.7 × 0.7 = 49% になる)
  makeDimmer(scene, root, VIEW_W, VIEW_H, DIM);
  const menu = scene.add.container(0, 0);
  root.add(menu);
  makeTitle(scene, menu, colX(0), SLOT.titleY, UI_TEXT.pause.header, { seal: UI_TEXT.menu.pauseSeal, size: 56 });
  const notice = makeNote(scene, menu, colX(0), 144, '', { color: COLOR.shu, maxWidth: spanW(8) });
  const items = ITEMS.map((text, i) => makeItem(scene, menu, colX(0), ITEM_TOP + i * ITEM_PITCH, text, { size: ITEM_PX }));
  // マウス: 乗せると選択が移り、クリックで決定
  let device: DeviceId = 'kb1';
  const nav = makeNavPointer({ prev: 'up', next: 'down', device: () => device });
  ITEMS.forEach((_, i) => {
    makeHotspot(scene, menu, { x: colX(0) - 40, y: ITEM_TOP + i * ITEM_PITCH - 8, w: spanW(6), h: ITEM_PITCH }, { onOver: () => { nav.hover(i); }, onClick: () => { nav.click(i); } });
  });
  const mark = makeSelectMark(scene, menu);
  const hint = makeHintBar(scene, menu);
  hint.setItems([HINT_CONFIRM, HINT_UP_DOWN]);
  const howto = createHowtoScreen(scene, DEPTH.pause, false, 'pause');
  const settings = createSettingsScreen(scene, DEPTH.pause, false);
  root.add([howto.root, settings.root]);
  pinToScreen(root);
  let shown = -2;
  let placed = false;

  return {
    root,
    update(model: UiModel): void {
      const p = model.flow.pause;
      const view = p?.view ?? 'menu';
      setShown(menu, view === 'menu');
      setShown(howto.root, view === 'howto');
      setShown(settings.root, view === 'settings');
      if (p === null) return;
      device = pointerDevice(model.flow);
      nav.sync(p.cursor);
      if (view === 'settings') settings.render(model.flow.save.settings, p.cursor, model.realTime, device);
      if (view === 'howto') howto.update(model);
      if (view !== 'menu') return;
      notice.set(noticeText(model));
      const confirm = p.confirm;
      if (p.cursor !== shown) {
        items.forEach((it, i) => {
          const on = i === p.cursor;
          slideX(scene, it.obj, colX(0) + (on ? SELECT.shiftPx : 0), !placed);
        });
        mark.moveTo(colX(0), ITEM_TOP + p.cursor * ITEM_PITCH + textLineHeight(ITEM_PX) / 2, !placed);
        shown = p.cursor;
        placed = true;
      }
      mark.update(model.realTime);
      items.forEach((it, i) => {
        const asking = confirm !== null && CONFIRM_INDEX[confirm] === i;
        it.set(asking ? UI_TEXT.pause.confirmLeave : ITEMS[i] ?? '');
        it.setColor(i === p.cursor ? COLOR.shu : COLOR.text);
      });
    },
  };
}
