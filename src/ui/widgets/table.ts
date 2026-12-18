// 左寄せの表 (決着 / スコア発表 / 結果)。列は格子の列に揃え、行の間は余白だけ。見出しの下に横罫を 1 本。
// 勝者の行だけ文字が大きく、朱の「勝」の落款。セルは文字 / 提灯の印 (プレイヤー色) / 落款。
//   const table = makeTable(scene, root, { top: 200, columns: [
//     { title: '順位', col: 0, span: 1 },
//     { title: '印', col: 1, span: 1 },
//     { title: '名前', col: 2, span: 3 },
//     { title: '内訳', col: 5, span: 4 },
//     { title: '得点', col: 9, span: 3, align: 'right' },
//   ], sealCol: 4 });                       // 落款は格子の 4 列目 (名前と内訳のあいだ)。空の列は要らない
//   table.set([
//     { cells: ['1', { lantern: PLAYER_COLORS[1] }, 'ふたり目', '1位 +3 / 撃破 +2', '5'], emphasis: 'win', seal: { char: '勝' } },
//     { cells: [], emphasis: 'gap' },         // 組と組のあいだの余白
//     { cells: ['2', { lantern: PLAYER_COLORS[0] }, 'ひとり目', '2位 +1', '1'] },
//   ]);
//   table.size();   // 表の高さ
import type Phaser from 'phaser';
import { COLOR } from '../theme';
import { cellAnchor, colX, spanW, SLOT, type Cell } from './grid';
import { makeLanternIcon } from './lanterns';
import { makeItem, makeNote } from './label';
import { makeRule } from './rule';
import { makeSeal } from './seal';
import { tableRowYs, textLineHeight, type RowEmphasis } from './rowLayout';
import { tierSize } from './typeScale';

export interface TableColumn extends Cell { readonly title: string }
export type TableCell = string | { readonly lantern: number };
export interface TableRow {
  readonly cells: readonly TableCell[];
  readonly emphasis?: RowEmphasis;
  /** 落款の文字 (勝者の行)。置く列は TableOptions.sealCol。 */
  readonly seal?: { readonly char: string };
  /** 文字の色 (プレイヤー色など)。既定は 生成り (dim は灰)。 */
  readonly color?: number;
}

export interface TableOptions {
  readonly top: number;
  readonly columns: readonly TableColumn[];
  /** 通常の行の高さ (px)。既定 52。 */
  readonly pitch?: number;
  readonly winPitch?: number;
  /** gap の行 (組と組のあいだ) の高さ。既定は pitch。 */
  readonly gapPitch?: number;
  /** 見出しの下の横罫の幅 (px)。既定は列の右端まで (表の幅に収まる。画面の右の余白まで伸ばさない)。 */
  readonly ruleWidth?: number;
  /** 落款を置く格子の列 (0 始まり)。既定は 4 (名前と内訳のあいだ)。 */
  readonly sealCol?: number;
}

export interface Table {
  readonly root: Phaser.GameObjects.Container;
  set(rows: readonly TableRow[]): void;
  /** set した行ごとの入れ物 (出入りの動きで 1 行ずつずらすとき)。 */
  rowRoots(): readonly Phaser.GameObjects.Container[];
  size(): { readonly w: number; readonly h: number };
}

const HEAD_GAP = 16;
const SEAL_COL_DEFAULT = 4;

/** 表の幅: 左の列の左端から、いちばん右の列の右端まで。 */
export function tableWidth(columns: readonly TableColumn[]): number {
  const left = colX(0);
  const right = Math.max(left, ...columns.map((c) => colX(c.col) + spanW(c.span)));
  return Math.min(SLOT.right, right) - left;
}

export function makeTable(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, opts: TableOptions): Table {
  const root = scene.add.container(0, 0);
  parent.add(root);
  const pitch = opts.pitch ?? 52;
  const winPitch = opts.winPitch ?? 76;
  const gapPitch = opts.gapPitch ?? pitch;
  const notePx = tierSize('note');
  opts.columns.forEach((c) => {
    const a = cellAnchor(c);
    makeNote(scene, root, a.x, opts.top, c.title, { originX: a.originX });
  });
  const ruleY = opts.top + textLineHeight(notePx) + 6;
  makeRule(scene, root, colX(0), ruleY, opts.ruleWidth ?? tableWidth(opts.columns));
  const bodyTop = ruleY + HEAD_GAP;
  const rowsRoot = scene.add.container(0, bodyTop);
  root.add(rowsRoot);
  let total = 0;
  let rowHosts: Phaser.GameObjects.Container[] = [];

  return {
    root,
    set(rows: readonly TableRow[]): void {
      rowsRoot.removeAll(true);
      const lay = tableRowYs(rows.map((r) => r.emphasis ?? 'normal'), pitch, winPitch, gapPitch);
      total = lay.total;
      rowHosts = rows.map(() => { const host = scene.add.container(0, 0); rowsRoot.add(host); return host; });
      rows.forEach((r, ri) => {
        const host = rowHosts[ri] as Phaser.GameObjects.Container;
        const win = r.emphasis === 'win';
        const px = tierSize('item', win ? 34 : 28);
        const y = lay.ys[ri] ?? 0;
        const cy = y + (win ? winPitch : pitch) / 2;
        const color = r.color ?? (r.emphasis === 'dim' ? COLOR.ash : COLOR.text);
        r.cells.forEach((cell, ci) => {
          const col = opts.columns[ci];
          if (col === undefined) return;
          const a = cellAnchor(col);
          if (typeof cell === 'string') makeItem(scene, host, a.x, cy, cell, { size: px, color, originX: a.originX, originY: 0.5 });
          else makeLanternIcon(scene, host, a.x + (win ? 22 : 18), cy, { size: win ? 44 : 36, color: cell.lantern });
        });
        if (r.seal !== undefined) makeSeal(scene, host, colX(opts.sealCol ?? SEAL_COL_DEFAULT) + 22, cy, r.seal.char, { size: 48, rotation: -0.05 });
      });
    },
    rowRoots: () => rowHosts,
    size: () => ({ w: SLOT.right - cellAnchor({ col: 0, span: 1 }).x, h: bodyTop - opts.top + total }),
  };
}
