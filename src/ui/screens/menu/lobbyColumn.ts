// ロビーの上段の 1 列: 頭にプレイヤー色の細い横線 (4px) と提灯の印、名前、状態。その下にその人のキーをキーキャップで
// (移動 4 つを十字に、ダッシュ、爆ぜ)。未参加の列は「ダッシュで参加」と灰のキーキャップ。列の間は余白だけ (枠も帯も無い)。
// 中身は、列の見た目を決める値 (signature) が変わったときだけ作り直す。
import type Phaser from 'phaser';
import type { LobbySlot } from '../../../app/flowTypes';
import type { UiModel } from '../../../contracts/ui';
import { NAMES, UI_TEXT } from '../../../config/text';
import { CONTROL_LABELS } from '../../../config/controls';
import { controlKey, labelWithSlot } from '../../format';
import { COLOR, playerColor, teamColor } from '../../theme';
import {
  colX, makeItem, makeKeyCross, makeKeycap, makeKeycaps, makeLanternIcon, makeNote, setAlphaIf, blink, spanW, textLineHeight, type LabelCell,
} from '../../widgets';
import { deviceKeys, joinKeys } from './deviceKeys';

const M = UI_TEXT.menu.lobby;
export const COLUMN_TOP = 150;
const LINE_H = 4;
const KEY_H = 32;
const KEY_GAP = 6;
const NAME_Y = COLUMN_TOP + 18;
const STATE_Y = COLUMN_TOP + 62;
const KEYS_Y = COLUMN_TOP + 100;
const NOTICE_Y = KEYS_Y + KEY_H * 2 + KEY_GAP + 12;
const KEY_COL_X = 124;

export interface LobbyColumn {
  update(slot: LobbySlot, model: UiModel, teamMode: string): void;
  tick(realTime: number): void;
}

/** 列の線と提灯の色。非 ffa ではチームの色。未参加は灰。 */
export function columnColor(slot: LobbySlot, i: number, teamMode: string): number {
  if (slot.kind === 'empty') return COLOR.ash;
  return teamMode === 'ffa' ? playerColor(i) : teamColor(slot.team);
}

function signature(slot: LobbySlot, model: UiModel, teamMode: string): string {
  const connected = slot.device !== null && model.connected[slot.device];
  return [slot.kind, slot.device, slot.ready, slot.notice, slot.botLevel, slot.botStyle, slot.team, teamMode, connected].join('|');
}

function nameOf(slot: LobbySlot, i: number): string {
  if (slot.kind === 'bot') return labelWithSlot(NAMES.cpu, i as 0 | 1 | 2 | 3);
  return NAMES.player[i] ?? `${i + 1}P`;
}

function stateOf(slot: LobbySlot): string {
  if (slot.kind === 'empty') return M.join;
  if (slot.kind === 'bot') return `${NAMES.botStyle[slot.botStyle]} / ${NAMES.botLevel[slot.botLevel]}`;
  return slot.ready ? M.ready : M.joined;
}

/** その人のキー。ダッシュと爆ぜは 1 行ずつ「キーキャップ + 短い語」。 */
function buildKeys(scene: Phaser.Scene, root: Phaser.GameObjects.Container, device: NonNullable<LobbySlot['device']>): void {
  const keys = deviceKeys(device);
  const x = 0;
  if (keys.move !== null) {
    makeKeyCross(scene, root, x, KEYS_Y, keys.move, { height: KEY_H, gap: KEY_GAP });
  } else {
    makeNote(scene, root, x, KEYS_Y + KEY_H / 2 - 4, M.stick, { color: COLOR.text });
  }
  const rows: readonly [string, string][] = [[keys.dash, M.dash], [keys.burst, M.burst]];
  rows.forEach(([key, label], r) => {
    const cy = KEYS_Y + KEY_H / 2 + r * (KEY_H + KEY_GAP);
    const cap = makeKeycap(scene, root, x + KEY_COL_X, cy, keys.pad ? { pad: key } : key, { height: KEY_H });
    makeNote(scene, root, x + KEY_COL_X + cap.width + 10, cy, label, { originY: 0.5, color: COLOR.text });
  });
}

export function createLobbyColumn(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, i: number): LobbyColumn {
  const root = scene.add.container(colX(i * 3), 0);
  parent.add(root);
  let key = '';
  let notice: LabelCell | null = null;
  let lantern: ReturnType<typeof makeLanternIcon> | null = null;

  function build(slot: LobbySlot, model: UiModel, teamMode: string): void {
    root.removeAll(true);
    notice = null;
    const color = columnColor(slot, i, teamMode);
    const empty = slot.kind === 'empty';
    const w = spanW(3);
    // 頭の細い横線 (プレイヤー色)
    const line = scene.add.graphics();
    line.fillStyle(color, empty ? 0.45 : 1).fillRect(0, COLUMN_TOP, w, LINE_H);
    root.add(line);
    lantern = makeLanternIcon(scene, root, 16, NAME_Y + textLineHeight(28) / 2, { size: 34, color, lit: !empty });
    const name = makeItem(scene, root, 40, NAME_Y, nameOf(slot, i), { size: 28, color: empty ? COLOR.ash : COLOR.text });
    // チーム戦では組の名前も出す (線と提灯の色だけに頼らない)
    if (!empty && teamMode !== 'ffa') makeNote(scene, root, 40 + name.obj.width + 14, NAME_Y + 6, NAMES.team[slot.team === 0 ? 0 : 1], { color: COLOR.ash });
    const ready = slot.kind === 'human' && slot.ready;
    makeNote(scene, root, 0, STATE_Y, stateOf(slot), { maxWidth: w, color: ready ? COLOR.text : COLOR.ash, bold: ready });
    if (slot.kind === 'empty') {
      makeKeycaps(scene, root, 0, KEYS_Y + KEY_H / 2, joinKeys(), { height: KEY_H, tint: COLOR.ash });
      return;
    }
    if (slot.kind !== 'human' || slot.device === null) return;
    if (!model.connected[slot.device]) {
      makeNote(scene, root, 0, KEYS_Y, M.padWait, { maxWidth: w, color: COLOR.text });
      return;
    }
    buildKeys(scene, root, slot.device);
    if (slot.notice === 'arrowsOff') {
      const move = CONTROL_LABELS[controlKey(slot.device)].move;
      notice = makeNote(scene, root, 0, NOTICE_Y, M.noticeMove(move), { maxWidth: w, color: COLOR.shu, bold: true });
    }
  }

  return {
    update(slot, model, teamMode): void {
      const next = signature(slot, model, teamMode);
      if (next === key) return;
      key = next;
      build(slot, model, teamMode);
    },
    tick(realTime: number): void {
      lantern?.update(realTime);
      if (notice !== null) setAlphaIf(notice.obj, 0.7 + 0.3 * blink(realTime, 2));
    },
  };
}
