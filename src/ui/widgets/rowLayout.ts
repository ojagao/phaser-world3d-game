// 行の配置の計算 (純粋)。項目の一覧 (補足は項目名の下) と、表の行 (勝者の行だけ広い)。
// 余白で区切る: 関係のある行間は 8〜12px、まとまりの間は 40〜56px (REV9 2-1)。
import { MOTION } from './motionMath';

/** 選択の表現 (1 種類): 左に提灯の印 + 文字が朱 + 右へ 16px、120ms。 */
export const SELECT = { shiftPx: 16, ms: MOTION.cursorMs, markSize: 36 } as const;

/** 1 行の文字の高さ (px)。Text の行の高さの見積もり。 */
export function textLineHeight(px: number): number {
  return Math.ceil(px * 1.3);
}

export interface MenuListOptions {
  readonly itemPx: number;
  readonly notePx: number;
  /** 項目と項目の間の余白 (px)。 */
  readonly gap: number;
  /** 項目名と補足の間 (px)。 */
  readonly noteGap: number;
}

/** 項目ごとの y (上端、先頭が 0)。hasNote[i] が true なら項目名の下に補足を置く。 */
export function menuListLayout(hasNote: readonly boolean[], o: MenuListOptions): { readonly itemYs: readonly number[]; readonly noteYs: readonly (number | null)[]; readonly total: number } {
  let y = 0;
  const itemYs: number[] = [];
  const noteYs: (number | null)[] = [];
  hasNote.forEach((note, i) => {
    if (i > 0) y += o.gap;
    itemYs.push(y);
    y += textLineHeight(o.itemPx);
    if (note) {
      y += o.noteGap;
      noteYs.push(y);
      y += textLineHeight(o.notePx);
    } else {
      noteYs.push(null);
    }
  });
  return { itemYs, noteYs, total: y };
}

/** gap = 組と組のあいだの余白の行 (文字は無い。gapPitch の高さだけ取る)。 */
export type RowEmphasis = 'normal' | 'win' | 'dim' | 'gap';

/** 表の行の y (先頭が 0)。win の行は winPitch、gap の行は gapPitch (既定は pitch)、ほかは pitch の高さを取る。 */
export function tableRowYs(rows: readonly RowEmphasis[], pitch: number, winPitch: number, gapPitch: number = pitch): { readonly ys: readonly number[]; readonly total: number } {
  let y = 0;
  const ys = rows.map((r) => { const at = y; y += r === 'win' ? winPitch : r === 'gap' ? gapPitch : pitch; return at; });
  return { ys, total: y };
}
