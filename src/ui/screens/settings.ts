// 設定 (REV9 2-3): 左に題、ラベルの列と値の列を揃えた行。音量は細いバーと数値。選択中の行だけ朱 + 右へ寄る + 提灯の印。
// その場で保存されるので、値は FlowState の save.settings から描くだけ。ポーズの「設定」でも同じ中身を使う (render の引数でカーソルを受ける)。
import type Phaser from 'phaser';
import type { Settings } from '../../app/saveTypes';
import { UI_TEXT } from '../../config/text';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import type { DeviceId } from '../../app/flowTypes';
import {
  colX, enterItems, makeHintBar, makeMenuBackdrop, makeNavPointer, makeNote, makeRoot, makeRule, makeSettingsList, makeTitle, pinToScreen, pointerDevice, sendMenuPress,
  SLOT, spanW, stepButtons, volumeButtons, volumeTarget, type View,
} from '../widgets';
import { HINT_BACK, HINT_LEFT_RIGHT, HINT_UP_DOWN } from './menu/hints';

const T = UI_TEXT.settings;
const ROW_TOP = 190;
const PITCH = 72;
const QUALITY_KEYS = ['auto', 'high', 'mid', 'low'] as const;
const SHAKE_KEYS = ['strong', 'weak', 'off'] as const;
const RUMBLE_KEYS = ['on', 'off'] as const;

export interface SettingsView extends View {
  /** settings と選択中の行を渡して描く。device = マウス操作の押下の持ち主 (ポーズは押した人)。 */
  render(settings: Settings, cursor: number, realTime?: number, device?: DeviceId): void;
}

const volumeText = (v: number): string => String(Math.round(v * 100));

export function createSettingsScreen(scene: Phaser.Scene, depth: number = DEPTH.screens, withBackdrop = true): SettingsView {
  const root = makeRoot(scene, depth);
  if (withBackdrop) makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);
  makeTitle(scene, root, colX(0), SLOT.titleY, T.header, { seal: UI_TEXT.menu.settingsSeal, size: 56 });
  let device: DeviceId = 'kb1';
  let latest: Settings | null = null;
  const nav = makeNavPointer({ prev: 'up', next: 'down', device: () => device });
  const choiceIndex = (s: Settings, row: number): number => (row === 2 ? QUALITY_KEYS.indexOf(s.quality) : row === 3 ? SHAKE_KEYS.indexOf(s.shake) : s.rumble ? 0 : 1);
  const list = makeSettingsList(scene, root, {
    pointer: {
      onRow: nav.hover,
      onOption: (row, option) => {
        nav.hover(row);
        if (latest !== null) for (const b of stepButtons(choiceIndex(latest, row), option, 'left', 'right')) sendMenuPress(device, b);
      },
      onBar: (row, ratio) => {
        nav.hover(row);
        const from = row === 0 ? latest?.bgmVolume : latest?.seVolume;
        if (from !== undefined) for (const b of volumeButtons(from, volumeTarget(ratio))) sendMenuPress(device, b);
      },
    },
    top: ROW_TOP, labelX: colX(0), valueX: colX(4), pitch: PITCH, valueRight: colX(11),
    rows: [
      { label: T.bgm, bar: { ratio: 0, text: '0' } },
      { label: T.se, bar: { ratio: 0, text: '0' } },
      { label: T.quality, options: QUALITY_KEYS.map((k) => T.qualityValues[k]) },
      { label: T.shake, options: SHAKE_KEYS.map((k) => T.shakeValues[k]) },
      { label: T.rumble, options: RUMBLE_KEYS.map((k) => T.rumbleValues[k]) },
    ],
  });
  const ruleY = ROW_TOP + PITCH * 5 + 4;
  makeRule(scene, root, colX(0), ruleY, spanW(8));
  makeNote(scene, root, colX(0), ruleY + 18, UI_TEXT.menu.hint.saved, { maxWidth: spanW(8) });
  makeHintBar(scene, root).setItems([HINT_BACK, HINT_UP_DOWN, { ...HINT_LEFT_RIGHT, label: UI_TEXT.menu.hint.change }]);
  pinToScreen(root);

  let entering = false;

  function render(s: Settings, cursor: number, realTime = 0, owner: DeviceId = 'kb1'): void {
    device = owner;
    latest = s;
    nav.sync(cursor);
    list.row(0).setBar(s.bgmVolume, volumeText(s.bgmVolume));
    list.row(1).setBar(s.seVolume, volumeText(s.seVolume));
    list.row(2).setSelected(QUALITY_KEYS.indexOf(s.quality));
    list.row(3).setSelected(SHAKE_KEYS.indexOf(s.shake));
    list.row(4).setSelected(s.rumble ? 0 : 1);
    list.setFocus(cursor, entering);
    list.update(realTime);
    if (entering) {
      entering = false;
      enterItems(scene, list.rowRoots);   // 行を 30ms ずつずらして出す
    }
  }

  return {
    root, render,
    onShow(): void { entering = true; },
    update: (model): void => render(model.flow.save.settings, model.flow.cursor, model.realTime, pointerDevice(model.flow)),
  };
}
