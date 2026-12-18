// タイトル (REV9 2-3): 題字を左に大きく (明朝 2 行)、右肩に落款、下に「はじめる」とキーキャップ。島は右。
// 背景は CPU 戦の実試合。左に向けて濃くなる横のグラデーションだけを重ねる。
import type Phaser from 'phaser';
import { UI_TEXT } from '../../config/text';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { blink, colX, makeItem, makeKeycaps, makeMenuBackdrop, makeNote, makeRoot, makeRule, makeTitle, pinToScreen, setAlphaIf, setShown, SLOT, spanW, type View } from '../widgets';

const T = UI_TEXT.menu.title;
const TITLE_Y = 150;
const RULE_Y = 392;
const START_Y = 440;

export function createTitleScreen(scene: Phaser.Scene): View {
  const root = makeRoot(scene, DEPTH.screens);
  makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);
  makeTitle(scene, root, colX(0), TITLE_Y, T.lines.join('\n'), { size: 72, seal: T.seal });
  makeRule(scene, root, colX(0), RULE_Y, spanW(5));
  const start = scene.add.container(0, 0);
  root.add(start);
  const label = makeItem(scene, start, colX(0), START_Y, T.start, { size: 34 });
  makeKeycaps(scene, start, colX(0) + label.obj.width + 28, START_Y + 21, ['Enter', { pad: 'A' }]);
  const locked = makeNote(scene, root, colX(0), SLOT.hintY, UI_TEXT.title.audioLocked, { originY: 0.5 });
  pinToScreen(root);
  return {
    root,
    update(model): void {
      setAlphaIf(start, 0.55 + 0.45 * blink(model.realTime, 1));
      setShown(locked.obj, model.audioLocked);
    },
  };
}
