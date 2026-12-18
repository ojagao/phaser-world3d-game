// モード選択 (REV9 2-3): 左に題、その下に 5 項目の縦の一覧 (項目名の下に補足)。選択中だけ補足が生成り。右は島。
// カーソルは flow.cursor。上下に加えて左右でも選べる。
import type Phaser from 'phaser';
import { NAMES, UI_TEXT } from '../../config/text';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import {
  colX, enterItems, makeHintBar, makeMenuBackdrop, makeMenuList, makeNavPointer, makeRoot, makeTitle, pinToScreen, SLOT, spanW, type MenuItem, type View,
} from '../widgets';
import { HINT_ALL_ARROWS, HINT_BACK, HINT_CONFIRM } from './menu/hints';

const LIST_TOP = 170;

const ITEMS: readonly MenuItem[] = [
  { label: NAMES.mode.versus, note: NAMES.modeDescription.versus },
  { label: NAMES.mode.journey, note: NAMES.modeDescription.journey },
  { label: NAMES.mode.daily, note: NAMES.modeDescription.daily },
  { label: UI_TEXT.modeSelect.howto, note: UI_TEXT.modeSelect.howtoDesc },
  { label: UI_TEXT.modeSelect.settings, note: UI_TEXT.modeSelect.settingsDesc },
];

export function createModeSelectScreen(scene: Phaser.Scene): View {
  const root = makeRoot(scene, DEPTH.screens);
  makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);
  makeTitle(scene, root, colX(0), SLOT.titleY, UI_TEXT.modeSelect.header, { seal: UI_TEXT.menu.modeSelectSeal, size: 56 });
  // マウス: 乗せると選択が移り、クリックで決定 (flow へは上下 / 決定の押下で流す)
  const nav = makeNavPointer({ prev: 'up', next: 'down', device: () => 'kb1' });
  const list = makeMenuList(scene, root, colX(0), LIST_TOP, ITEMS, {
    maxWidth: spanW(6), itemSize: 32, gap: 14, pointer: { onOver: nav.hover, onClick: nav.click },
  });
  makeHintBar(scene, root).setItems([HINT_CONFIRM, HINT_BACK, HINT_ALL_ARROWS]);
  pinToScreen(root);
  let entering = false;
  return {
    root,
    onShow(): void { entering = true; },
    update(model): void {
      nav.sync(model.flow.cursor);
      list.setSelected(model.flow.cursor, entering);
      list.update(model.realTime);
      if (entering) {
        entering = false;
        enterItems(scene, list.itemRoots);   // 項目を 30ms ずつずらして出す
      }
    },
  };
}
