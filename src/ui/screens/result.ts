// 結果: 左寄せの表 (順位 / 印 / 名前 / 内訳 / 得点)、称号 (横罫をはさんで 1 行ずつ)、選択肢 (横 1 列) (REV9 2-3)。
// 勝者の行だけ大きく、朱の「勝」(ひとり旅の突破は「破」) の落款。枠で囲まない。背景は夜明けの島 (描画層) に左のグラデーションを重ねる。
import type Phaser from 'phaser';
import type { DeviceId } from '../../app/flowTypes';
import type { UiModel } from '../../contracts/ui';
import { FLOW_TIMING } from '../../config/flow';
import { UI_TEXT } from '../../config/text';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { resultOptions, textWidthPx, type ResultOptionId } from '../format';
import { COLOR } from '../theme';
import {
  colX, enterItems, makeHintBar, makeHotspot, makeItem, makeMenuBackdrop, makeNavPointer, makeNote, makeRoot, makeRule, makeSelectMark, makeTable, makeTitle, pinToScreen, pointerDevice,
  SELECT, setAlphaIf, setShown, slideX, SLOT, spanW, staggerByTime, staggerEndSec,
  type HintBar, type LabelCell, type SelectMark, type Table, type Title, type View,
} from '../widgets';
import { awardLines, resultNote, resultTableRows, type AwardLine } from './resultRows';
import { TABLE_COLUMNS, TABLE_SEAL_COL, TABLE_SPAN, TABLE_TOP } from './tableText';

const BACKDROP_STRENGTH = 0.85;
/** 題の右端に揃えた 1 行 (スコア発表の「第N夜」と同じ高さ)。 */
const NOTE_Y = SLOT.titleY + 28;
const PITCH_SOLO = 44;
const PITCH_TEAM = 34;
const WIN_PITCH_SOLO = 64;
const WIN_PITCH_TEAM = 46;
/** 組と組のあいだの余白 (行の間を詰めてでも、まとまりを余白で分ける)。 */
const GAP_TEAM = 28;
const OPTION_HIT_PAD = 14;
const AWARD_GAP = 20;
const AWARD_PITCH = 36;
const AWARD_HEAD = 30;
/** 称号は左の 9 列の幅で折り返して並べる (3 列目に置くと島に掛かる。2 行に収まる)。 */
const AWARD_ITEM_GAP = 32;
const WHO_GAP = 14;
const OPTIONS_Y = VIEW_H - 90;
const OPTION_GAP = 64;
const LOCKED_ALPHA = 0.4;
const HINT_KEYS = [['↑', '↓'], ['Enter', { pad: 'A' }]] as const;

const OPTION_TEXT: Readonly<Record<ResultOptionId, string>> = {
  again: UI_TEXT.result.again, nextNight: UI_TEXT.result.nextNight, map: UI_TEXT.result.map, lobby: UI_TEXT.result.lobby, title: UI_TEXT.result.title,
};
const ITEM_PX = 30;

interface OptionCell { readonly label: LabelCell; readonly x: number }

export function createResultScreen(scene: Phaser.Scene): View {
  const root = makeRoot(scene, DEPTH.screens);
  makeMenuBackdrop(scene, root, VIEW_W, VIEW_H, { strength: BACKDROP_STRENGTH });
  const title: Title = makeTitle(scene, root, colX(0), SLOT.titleY - 8, UI_TEXT.result.header, { seal: '結' });
  const noteSmall: LabelCell = makeNote(scene, root, SLOT.right, NOTE_Y, '', { originX: 1, align: 'right', maxWidth: spanW(8) });
  const noteStrong: LabelCell = makeItem(scene, root, SLOT.right, NOTE_Y - 5, '', { size: ITEM_PX, color: COLOR.shu, originX: 1, align: 'right' });
  const tableHost = scene.add.container(0, 0);
  // 称号と選択肢は、入れ物ごと出入りの動きで出す (中身は作り直されるので、入れ物に動きを付ける)
  const awardsEnter = scene.add.container(0, 0);
  const optionsEnter = scene.add.container(0, 0);
  const awardsHost = scene.add.container(0, 0);
  const optionsHost = scene.add.container(0, 0);
  awardsEnter.add(awardsHost);
  optionsEnter.add(optionsHost);
  root.add([tableHost, awardsEnter, optionsEnter]);
  let device: DeviceId = 'kb1';
  const nav = makeNavPointer({ prev: 'left', next: 'right', device: () => device });
  const mark: SelectMark = makeSelectMark(scene, root);
  const hint: HintBar = makeHintBar(scene, root);
  hint.setItems([{ keys: HINT_KEYS[0], label: UI_TEXT.menu.hint.pick }, { keys: HINT_KEYS[1], label: UI_TEXT.menu.hint.confirm }]);
  pinToScreen(root);
  let table: Table | null = null;
  let tableKey = '';
  let awardKey = '';
  let optionKey = '';
  let options: OptionCell[] = [];
  let cursorShown = -1;

  function buildAwards(lines: readonly AwardLine[], top: number): void {
    awardsHost.removeAll(true);
    makeRule(scene, awardsHost, colX(0), top, spanW(TABLE_SPAN));
    const head = top + AWARD_GAP;
    makeNote(scene, awardsHost, colX(0), head, UI_TEXT.result.awardsHeader);
    if (lines.length === 0) { makeNote(scene, awardsHost, colX(2), head, UI_TEXT.result.noAwards); return; }
    const maxX = colX(0) + spanW(TABLE_SPAN);
    let x = colX(0);
    let row = 0;
    const rowY = (r: number): number => head + AWARD_HEAD + r * AWARD_PITCH;
    lines.forEach((l) => {
      const title = makeItem(scene, awardsHost, x, rowY(row), l.title, { size: 28 });
      const who = makeItem(scene, awardsHost, x + title.obj.width + WHO_GAP, rowY(row), l.who, { size: 28, color: l.color });
      if (x > colX(0) && who.obj.x + who.obj.width > maxX) {
        // 入りきらなければ次の行の頭へ (置いてしまった文字を動かす)
        row += 1;
        x = colX(0);
        title.obj.setPosition(x, rowY(row));
        who.obj.setPosition(x + title.obj.width + WHO_GAP, rowY(row));
      }
      x = who.obj.x + who.obj.width + AWARD_ITEM_GAP;
    });
  }

  function buildOptions(ids: readonly ResultOptionId[]): void {
    optionsHost.removeAll(true);
    let x = colX(0) + SELECT.shiftPx + 20;
    options = ids.map((id) => {
      const label = makeItem(scene, optionsHost, x, OPTIONS_Y, OPTION_TEXT[id], { size: ITEM_PX, originY: 0.5 });
      const cell = { label, x };
      const i = ids.indexOf(id);
      const w = Math.ceil(textWidthPx(OPTION_TEXT[id], ITEM_PX) * 1.04);
      // マウス: 乗せると選択が移り、クリックで決定
      makeHotspot(scene, optionsHost, { x: x - OPTION_HIT_PAD - SELECT.shiftPx, y: OPTIONS_Y - 24, w: w + OPTION_HIT_PAD * 2 + SELECT.shiftPx, h: 48 }, {
        onOver: () => { nav.hover(i); }, onClick: () => { nav.click(i); },
      });
      x += Math.ceil(textWidthPx(OPTION_TEXT[id], ITEM_PX) * 1.04) + OPTION_GAP + SELECT.shiftPx;
      return cell;
    });
    cursorShown = -1;
  }

  return {
    root,
    onShow(): void {
      // 表の行は update が時間で出す。称号と選択肢は表のあとに続けて出す
      enterItems(scene, [awardsEnter, optionsEnter], { delayMs: 240 });
    },
    update(model: UiModel): void {
      const flow = model.flow;
      device = pointerDevice(flow);
      nav.sync(flow.cursor);
      const match = flow.match;
      const parts = match?.config.participants ?? [];
      const journey = flow.journey;
      const journeyRun = flow.mode === 'journey' && journey !== null ? journey : null;
      title.set(journeyRun === null ? UI_TEXT.result.header : journeyRun.cleared ? UI_TEXT.result.journeyCleared(journeyRun.night) : UI_TEXT.result.journeyFailed(journeyRun.night));
      const note = resultNote(flow, journeyRun);
      setShown(noteSmall.obj, note.text !== '' && !note.strong);
      setShown(noteStrong.obj, note.strong);
      (note.strong ? noteStrong : noteSmall).set(note.text);
      // 表 (チーム戦は行が増えるので行間を詰める)
      const teamed = match !== null && match.config.teamMode !== 'ffa';
      const rows = resultTableRows(match, parts, journeyRun);
      const key = JSON.stringify([rows, teamed]);
      if (key !== tableKey) {
        tableKey = key;
        table?.root.destroy();
        table = makeTable(scene, tableHost, {
          top: TABLE_TOP, columns: TABLE_COLUMNS, pitch: teamed ? PITCH_TEAM : PITCH_SOLO, winPitch: teamed ? WIN_PITCH_TEAM : WIN_PITCH_SOLO, gapPitch: GAP_TEAM, sealCol: TABLE_SEAL_COL,
        });
        table.set(rows);
        awardKey = '';
      }
      // 行を 30ms ずつずらして出す (画面に入ってからの時間で決まる)
      const rowRoots = table?.rowRoots() ?? [];
      if (flow.screenT < staggerEndSec(rowRoots.length) + 0.05) staggerByTime(rowRoots, flow.screenT);
      // 称号 (表のすぐ下。横罫をはさむ)
      const lines = awardLines(flow.awards, parts);
      const awardTop = TABLE_TOP + (table?.size().h ?? 0) + 18;
      const nextAwardKey = JSON.stringify([lines, awardTop]);
      if (nextAwardKey !== awardKey) { awardKey = nextAwardKey; buildAwards(lines, awardTop); }
      // 選択肢
      const ids = resultOptions(flow.mode, journey);
      const nextOptionKey = ids.join(',');
      if (nextOptionKey !== optionKey) { optionKey = nextOptionKey; buildOptions(ids); }
      const locked = flow.screenT < FLOW_TIMING.resultInputLock;
      options.forEach((o, i) => {
        const on = i === flow.cursor;
        o.label.setColor(on ? COLOR.shu : COLOR.text);
        if (on !== (i === cursorShown)) slideX(scene, o.label.obj, on ? o.x + SELECT.shiftPx : o.x, cursorShown === -1);
      });
      const at = options[flow.cursor];
      if (at !== undefined && cursorShown !== flow.cursor) mark.moveTo(at.x, OPTIONS_Y, cursorShown === -1);
      cursorShown = flow.cursor;
      mark.setVisible(at !== undefined);
      mark.update(model.realTime);
      setAlphaIf(optionsHost, locked ? LOCKED_ALPHA : 1);   // 出入りの動き (optionsEnter) とは別の入れ物なので重ならない
      setAlphaIf(mark.obj, locked ? LOCKED_ALPHA : mark.obj.alpha);
    },
  };
}
