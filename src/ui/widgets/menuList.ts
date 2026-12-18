// 縦の項目の一覧 (モード選択など)。項目名 (34px) の下に補足 (20px の灰)。項目の間は余白だけで区切る。
// 選択中: 提灯の印 + 項目名が朱 + 16px 右へ寄る + 補足が生成りになる。
//   const list = makeMenuList(scene, root, colX(0), 200, [{ label: 'ひとり旅', note: '6 つの夜を渡る' }, ...], { selected: 0 });
//   list.setSelected(2);          // 120ms で動く
//   list.update(model.realTime);  // 提灯の明滅
//   list.size();                  // { w, h }
import type Phaser from 'phaser';
import { COLOR } from '../theme';
import { makeItem, makeNote, type LabelCell } from './label';
import { makeHotspot } from './pointer';
import { SELECT, menuListLayout, textLineHeight } from './rowLayout';
import { makeSelectMark, slideX, type SelectMark } from './selectMark';
import { tierSize } from './typeScale';

export interface MenuItem { readonly label: string; readonly note?: string }

export interface MenuListOptions {
  readonly selected?: number;
  readonly itemSize?: number;
  /** 項目の間の余白 (px)。既定 20。 */
  readonly gap?: number;
  readonly maxWidth?: number;
  /** マウス: 項目に乗せた / クリックした (項目の添字)。 */
  readonly pointer?: { readonly onOver: (index: number) => void; readonly onClick: (index: number) => void };
}

export interface MenuList {
  readonly root: Phaser.GameObjects.Container;
  readonly mark: SelectMark;
  /** 項目名と補足の文字。 */
  readonly parts: readonly Phaser.GameObjects.Text[];
  /** 項目ごとの入れ物 (出入りの動きで 1 項目ずつずらすとき。選択の寄りは文字だけが動くので重ならない)。 */
  readonly itemRoots: readonly Phaser.GameObjects.Container[];
  setSelected(index: number, instant?: boolean): void;
  update(realTime: number): void;
  size(): { readonly w: number; readonly h: number };
}

export function makeMenuList(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, items: readonly MenuItem[], opts: MenuListOptions = {}): MenuList {
  const root = scene.add.container(x, y);
  parent.add(root);
  const itemPx = tierSize('item', opts.itemSize ?? 34);
  const notePx = tierSize('note');
  const layout = menuListLayout(items.map((i) => i.note !== undefined && i.note !== ''), { itemPx, notePx, gap: opts.gap ?? 20, noteGap: 2 });
  const hosts = items.map(() => { const host = scene.add.container(0, 0); root.add(host); return host; });
  const cells = items.map((it, i) => {
    const host = hosts[i] as Phaser.GameObjects.Container;
    const label = makeItem(scene, host, 0, layout.itemYs[i] ?? 0, it.label, { size: itemPx, maxWidth: opts.maxWidth });
    const noteY = layout.noteYs[i];
    const note: LabelCell | null = noteY === null || noteY === undefined || it.note === undefined ? null : makeNote(scene, host, 0, noteY, it.note, { size: notePx, maxWidth: opts.maxWidth });
    return { label, note };
  });
  const gap = opts.gap ?? 20;
  const hitW = (opts.maxWidth ?? 420) + SELECT.shiftPx + 40;
  const pointer = opts.pointer;
  if (pointer !== undefined) {
    // 項目と項目の間の余白も隣の項目の当たり判定に含める (隙間で選択が途切れない)
    items.forEach((_, i) => {
      const top = i === 0 ? 0 : (layout.itemYs[i] ?? 0) - gap / 2;
      const bottom = i === items.length - 1 ? layout.total : (layout.itemYs[i + 1] ?? 0) - gap / 2;
      makeHotspot(scene, root, { x: -40, y: top, w: hitW, h: bottom - top }, { onOver: () => { pointer.onOver(i); }, onClick: () => { pointer.onClick(i); } });
    });
  }
  const mark = makeSelectMark(scene, root);
  let current = -1;

  function setSelected(index: number, instant = false): void {
    if (index === current && !instant) return;
    current = index;
    cells.forEach((c, i) => {
      const on = i === index;
      c.label.setColor(on ? COLOR.shu : COLOR.text);
      c.note?.setColor(on ? COLOR.text : COLOR.ash);
      slideX(scene, c.label.obj, on ? SELECT.shiftPx : 0, instant);
    });
    const cy = (layout.itemYs[index] ?? 0) + textLineHeight(itemPx) / 2;
    mark.moveTo(0, cy, instant);
  }
  setSelected(opts.selected ?? 0, true);

  return {
    root, mark, setSelected, itemRoots: hosts,
    parts: cells.flatMap((c) => (c.note === null ? [c.label.obj] : [c.label.obj, c.note.obj])),
    update: (t) => { mark.update(t); },
    size: () => ({ w: opts.maxWidth ?? 0, h: layout.total }),
  };
}
