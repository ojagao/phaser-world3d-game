// 格子 (REV9 2-1): 1280 × 720 を基準に、左右の余白 72px、12 列。画面は列の x と行の y をここから取り、
// ラベルの列と値の列を画面全体で同じ x に揃える。純粋 (Phaser を使わない)。
//   const x = colX(1);                       // 2 列目の左端
//   const y = rowY(i, 240, 64);              // i 行目 (top 240、行ピッチ 64)
//   const a = cellAnchor({ col: 6, span: 2, align: 'right' });   // 表の数値列の右端
export const GRID = { viewW: 1280, viewH: 720, margin: 72, cols: 12, gutter: 16 } as const;

/** 1 列の幅 (px)。 */
const COL_W = (GRID.viewW - GRID.margin * 2 - GRID.gutter * (GRID.cols - 1)) / GRID.cols;

/** 画面の位置を固定する (題は左上、操作の案内は下端)。 */
export const SLOT = { titleY: 56, bodyTop: 176, hintY: GRID.viewH - 48, right: GRID.viewW - GRID.margin } as const;

const clampCol = (col: number): number => Math.min(GRID.cols, Math.max(0, Math.round(col)));

/** col 列目 (0 始まり) の左端 x。col = 12 は右の余白の端 + gutter。 */
export function colX(col: number): number {
  return GRID.margin + clampCol(col) * (COL_W + GRID.gutter);
}

/** span 列ぶんの幅 (px)。1〜12 に丸める。 */
export function spanW(span: number): number {
  const n = Math.min(GRID.cols, Math.max(1, Math.round(span)));
  return n * COL_W + (n - 1) * GRID.gutter;
}

/** row 行目の y。 */
export function rowY(row: number, top: number, pitch: number): number {
  return top + row * pitch;
}

export interface Cell { readonly col: number; readonly span: number; readonly align?: 'left' | 'center' | 'right' }

/** セルの文字を置く基準の x と originX。右端は右の余白を超えないよう span を丸める。 */
export function cellAnchor(cell: Cell): { readonly x: number; readonly originX: 0 | 0.5 | 1 } {
  const left = colX(cell.col);
  const w = Math.min(spanW(cell.span), GRID.viewW - GRID.margin - left);
  if (cell.align === 'right') return { x: left + w, originX: 1 };
  if (cell.align === 'center') return { x: left + w / 2, originX: 0.5 };
  return { x: left, originX: 0 };
}
