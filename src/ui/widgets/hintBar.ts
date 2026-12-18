// 操作の案内: 画面の下端、左の余白 (72px) から、キーキャップ + 短い語を横に並べる。画面をまたいで同じ位置。枠も帯も無い。
//   const bar = makeHintBar(scene, root);
//   bar.setItems([
//     { keys: ['Q'], label: '決定' },
//     { keys: ['E'], label: '戻る' },
//     { keys: ['↑', '↓'], label: '選ぶ' },
//   ]);                                  // 中身が変わらなければ何もしない
// 読みやすさは背景 (makeMenuBackdrop の下の濃さ) と文字の縁取りで確保する。
import type Phaser from 'phaser';
import { COLOR } from '../theme';
import { textWidthPx } from '../format';
import { GRID, SLOT } from './grid';
import { makeNote } from './label';
import { makeKeycaps, type KeySpec } from './keycaps';
import { tierSize } from './typeScale';

export interface HintItem {
  readonly keys: readonly KeySpec[];
  readonly label: string;
  /** キーの間に出す文字 ('+' = 同時押し)。 */
  readonly join?: string;
}

export interface HintBar {
  readonly root: Phaser.GameObjects.Container;
  setItems(items: readonly HintItem[]): void;
}

const KEY_H = 36;
const ITEM_GAP = 44;
const LABEL_GAP = 12;

export function makeHintBar(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number = GRID.margin, centerY: number = SLOT.hintY): HintBar {
  const root = scene.add.container(0, 0);
  parent.add(root);
  let key = '';
  const px = tierSize('note');

  function build(items: readonly HintItem[]): void {
    root.removeAll(true);
    let cx = x;
    for (const it of items) {
      const k = makeKeycaps(scene, root, cx, centerY, it.keys, { height: KEY_H, join: it.join });
      makeNote(scene, root, cx + k.width + LABEL_GAP, centerY, it.label, { originY: 0.5, color: COLOR.text });
      cx += k.width + LABEL_GAP + Math.ceil(textWidthPx(it.label, px) * 1.04) + ITEM_GAP;
    }
  }

  return {
    root,
    setItems(items: readonly HintItem[]): void {
      const next = JSON.stringify(items);
      if (next === key) return;
      key = next;
      build(items);
    },
  };
}
