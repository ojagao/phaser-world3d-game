// 旅の地図 (REV9 2-3): 6 つの夜を横の道 (細い線と節) で並べる。選択中の節に提灯。選んだ夜の相手、島、気まぐれ、星の条件は
// ラベルの列と値の列で下に並べる。選べるのはクリアした夜とその次の夜。選んだ夜は flow.cursor (0 始まり、0 = 第1夜)。
import type Phaser from 'phaser';
import type { DeviceId } from '../../app/flowTypes';
import { JOURNEY_NIGHTS } from '../../config/journey';
import { NAMES, UI_TEXT } from '../../config/text';
import { TIDE } from '../../config/tuning';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { journeyNightState, type JourneyNightState } from '../format';
import { COLOR } from '../theme';
import {
  colX, makeHintBar, makeHotspot, makeItem, makeMenuBackdrop, makeNavPointer, makeNote, makeRoot, makeSelectMark, makeTitle, pinToScreen, pointerDevice, SLOT, spanW, textLineHeight,
  type LabelCell, type View,
} from '../widgets';
import { HINT_BACK, HINT_CONFIRM, HINT_LEFT_RIGHT } from './menu/hints';

const J = UI_TEXT.menu.journey;
const ROAD_Y = 196;
const ROAD_INSET = 44;
const DETAIL_TOP = 300;
const ROW_TOP = 354;
const ROW_PITCH = 38;
const WHIM_NOTE_H = 28;
const VALUE_COL = 2;

const nodeX = (i: number): number => {
  const left = colX(0) + ROAD_INSET;
  const right = colX(0) + spanW(7) - ROAD_INSET;
  return left + ((right - left) * i) / (JOURNEY_NIGHTS.length - 1);
};

interface Node { readonly night: LabelCell; readonly stars: LabelCell }

function drawRoad(scene: Phaser.Scene, root: Phaser.GameObjects.Container): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  root.add(g);
  return g;
}

function paintRoad(g: Phaser.GameObjects.Graphics, states: readonly JourneyNightState[]): void {
  g.clear();
  g.lineStyle(2, COLOR.ash, 0.55).lineBetween(nodeX(0), ROAD_Y, nodeX(JOURNEY_NIGHTS.length - 1), ROAD_Y);
  states.forEach((st, i) => {
    const x = nodeX(i);
    if (st === 'locked') g.lineStyle(2, COLOR.ash, 0.7).strokeCircle(x, ROAD_Y, 7);
    else g.fillStyle(st === 'cleared' ? COLOR.text : COLOR.ash, 1).fillCircle(x, ROAD_Y, 7);
  });
}

export function createJourneyMapScreen(scene: Phaser.Scene): View {
  const root = makeRoot(scene, DEPTH.screens);
  makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);
  makeTitle(scene, root, colX(0), SLOT.titleY, UI_TEXT.journeyMap.header, { seal: J.seal, size: 56 });
  const lives = makeItem(scene, root, SLOT.right, SLOT.titleY + 20, '', { originX: 1, size: 28 });
  const road = drawRoad(scene, root);
  const nodes: Node[] = JOURNEY_NIGHTS.map((n, i) => ({
    night: makeItem(scene, root, nodeX(i), ROAD_Y + 20, UI_TEXT.journeyMap.night(n.night), { originX: 0.5, size: 28 }),
    stars: makeNote(scene, root, nodeX(i), ROAD_Y + 58, '', { originX: 0.5 }),
  }));
  // マウス: 節に乗せると夜の選択が移り、クリックで出発。まだ行けない夜は反応しない
  let device: DeviceId = 'kb1';
  let lockedNights: readonly boolean[] = JOURNEY_NIGHTS.map(() => false);
  const nav = makeNavPointer({ prev: 'left', next: 'right', device: () => device });
  JOURNEY_NIGHTS.forEach((_, i) => {
    makeHotspot(scene, root, { x: nodeX(i) - 44, y: ROAD_Y - 44, w: 88, h: 128 }, {
      onOver: () => { if (!lockedNights[i]) nav.hover(i); },
      onClick: () => { if (!lockedNights[i]) nav.click(i); },
    });
  });
  const mark = makeSelectMark(scene, root);
  const heading = makeItem(scene, root, colX(0), DETAIL_TOP, '', { size: 34, maxWidth: spanW(8) });
  const status = makeNote(scene, root, colX(0), DETAIL_TOP + 44, '', { maxWidth: spanW(8) });
  const rowLabels = [J.rowOpponent, J.rowIsland, J.rowWhim, J.rowTide, J.rowWin, J.rowStar];
  const labelCells = rowLabels.map((t) => makeNote(scene, root, colX(0), 0, t, { color: COLOR.ash }));
  const valueCells = rowLabels.map(() => makeItem(scene, root, colX(VALUE_COL), 0, '', { size: 28, maxWidth: spanW(8) }));
  const whimNote = makeNote(scene, root, colX(VALUE_COL), 0, '', { maxWidth: spanW(8) });
  makeHintBar(scene, root).setItems([HINT_CONFIRM, HINT_BACK, HINT_LEFT_RIGHT]);
  pinToScreen(root);
  let placed = false;
  let paint = '';

  return {
    root,
    update(model): void {
      const save = model.flow.save;
      const sel = Math.min(Math.max(model.flow.cursor, 0), JOURNEY_NIGHTS.length - 1);
      const states = JOURNEY_NIGHTS.map((n) => journeyNightState(n.night, save.journeyBestNight));
      lockedNights = states.map((st) => st === 'locked');
      device = pointerDevice(model.flow);
      nav.sync(sel);
      const key = `${states.join(',')}|${sel}|${save.journeyStars.join('')}|${model.flow.journey?.lives ?? 3}`;
      mark.update(model.realTime);
      if (key === paint) return;
      paint = key;
      paintRoad(road, states);
      nodes.forEach((node, i) => {
        const st = states[i] ?? 'locked';
        const dim = st === 'locked';
        node.night.setColor(i === sel ? COLOR.shu : dim ? COLOR.ash : COLOR.text);
        node.stars.set(dim ? '' : UI_TEXT.journeyMap.stars(save.journeyStars[i] ?? 0));
        node.stars.setColor(COLOR.text);
      });
      mark.moveTo(nodeX(sel) + 6, ROAD_Y - 34, !placed);
      placed = true;
      lives.set(`${UI_TEXT.journeyMap.lives}  ${UI_TEXT.journeyMap.livesValue(model.flow.journey?.lives ?? 3)}`);
      const night = JOURNEY_NIGHTS[sel];
      if (night === undefined) return;
      const locked = states[sel] === 'locked';
      heading.set(`${UI_TEXT.journeyMap.night(night.night)}  ${night.name}`);
      heading.setColor(locked ? COLOR.ash : COLOR.text);
      status.set(locked ? J.locked : states[sel] === 'cleared' ? UI_TEXT.journeyMap.cleared : '');
      status.setColor(COLOR.ash);
      const values = [
        `${J.bots(night.bots.length)}`,
        NAMES.island[night.islandKind],
        NAMES.whim[night.whim],
        J.tide(night.tideInterval, night.tideInterval < TIDE.interval),
        night.winRank === 1 ? UI_TEXT.journeyMap.win1 : UI_TEXT.journeyMap.win2,
        UI_TEXT.journeyMap.starRule.replace(/^星: /, ''),
      ];
      const desc = night.whim === 'none' ? '' : NAMES.whimDescription[night.whim];
      let y = ROW_TOP;
      values.forEach((v, i) => {
        labelCells[i]?.obj.setY(y + (textLineHeight(28) - textLineHeight(22)) / 2);
        const cell = valueCells[i];
        cell?.set(v);
        cell?.obj.setY(y);
        cell?.setColor(locked ? COLOR.ash : COLOR.text);
        y += ROW_PITCH;
        if (i === 2) {
          whimNote.set(desc);
          whimNote.obj.setY(y - 6);
          if (desc !== '') y += WHIM_NOTE_H;
        }
      });
    },
  };
}
