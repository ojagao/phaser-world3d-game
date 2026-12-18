// あそびかた 4〜5 枚目の図 (2 つの倒し方 / 脱落後)。座標は画面の px。
import type Phaser from 'phaser';
import { PLAYER_COLORS } from '../../../config/palette';
import { UI_TEXT } from '../../../config/text';
import { COLOR } from '../../theme';
import { colX, makeFlameBar, makeItem, makeKeycaps, makeLanternIcon, makeWave, type Meter } from '../../widgets';
import { ART, arrow, tag, type G, type Parent } from './howtoArt';
import type { PageRuntime } from './howtoPages';

const A = UI_TEXT.menu.howto.art;

/** 4 枚目: 押し出し (水へ) と 吹き消し (火力 0 で消灯)。 */
export function buildKillPage(scene: Phaser.Scene, root: Parent): PageRuntime {
  const g: G = scene.add.graphics();
  root.add(g);
  const left = colX(0);
  makeItem(scene, root, left, 250, A.push, { size: 28, color: COLOR.shu });
  makeLanternIcon(scene, root, left + 24, 340, { size: 46, color: PLAYER_COLORS[0] });
  arrow(g, left + 56, 340, left + 140, 340);
  const sea = makeWave(scene, root, left + 160, 334, 150, { color: ART.water, height: 28 });
  makeLanternIcon(scene, root, left + 235, 346, { size: 40, color: PLAYER_COLORS[1], lit: false });
  tag(scene, root, left, 392, A.pushNote);
  const rx = colX(5);
  makeItem(scene, root, rx, 250, A.snuff, { size: 28, color: COLOR.shu });
  const full: Meter = makeFlameBar(scene, root, rx, 326, 240);
  const empty: Meter = makeFlameBar(scene, root, rx, 372, 240);
  arrow(g, rx + 130, 346, rx + 130, 368, COLOR.shu, 2);
  arrow(g, rx + 252, 380, rx + 284, 380, COLOR.shu, 2);
  makeLanternIcon(scene, root, rx + 312, 380, { size: 42, color: PLAYER_COLORS[1], lit: false });
  tag(scene, root, rx, 412, A.snuffNote);
  return { update(t: number): void { full.set(75, t); empty.set(0, t); sea.update(t); } };
}

/** 5 枚目: ヒトダマ (消灯した人) が突風で水際の相手を押す。ダッシュ + 爆ぜの長押しで早送り。 */
export function buildGhostPage(scene: Phaser.Scene, root: Parent): PageRuntime {
  const g: G = scene.add.graphics();
  root.add(g);
  const left = colX(0);
  const ghost = makeLanternIcon(scene, root, left + 30, 330, { size: 50, color: COLOR.ghost, lit: false });
  ghost.obj.setAlpha(0.9);
  tag(scene, root, left, 366, A.ghost);
  arrow(g, left + 70, 330, left + 160, 330, COLOR.ghost);
  makeLanternIcon(scene, root, left + 200, 330, { size: 46, color: PLAYER_COLORS[1] });
  arrow(g, left + 232, 330, left + 300, 330, COLOR.shu);
  const sea = makeWave(scene, root, left + 320, 322, 150, { color: ART.water, height: 28 });
  makeKeycaps(scene, root, left + 72, 272, ['Q', 'E'], { height: 36 });
  tag(scene, root, left + 170, 258, A.gust);
  const keyY = 440;
  makeKeycaps(scene, root, left, keyY, ['Q', 'E'], { height: 40, join: '+' });
  makeItem(scene, root, left + 170, keyY - 18, `${A.hold}  →  ${A.skip}`, { size: 28 });
  return { update(t: number): void { sea.update(t); } };
}
