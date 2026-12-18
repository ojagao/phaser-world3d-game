// 決着 / スコア発表 / 結果の表の列 (REV9 2-3)。列は格子の列に揃え、3 画面で同じ x にする。文言は config/text (UI_TEXT.table)。
import { UI_TEXT } from '../../config/text';
import type { TableColumn } from '../widgets';

export const TABLE_TEXT = UI_TEXT.table;

/** 順位 | 印 | 名前 | 内訳 | 得点。表は左の 9 列までに収める (右の 3 列は島。layoutShift.ts の table)。落款は格子の 4 列目 (名前と内訳のあいだ。空の列は持たない)。 */
export const TABLE_COLUMNS: readonly TableColumn[] = [
  { title: TABLE_TEXT.rank, col: 0, span: 1 },
  { title: '', col: 1, span: 1 },
  { title: TABLE_TEXT.name, col: 2, span: 3 },
  { title: TABLE_TEXT.gains, col: 5, span: 3 },
  { title: TABLE_TEXT.score, col: 8, span: 1, align: 'right' },
];
export const TABLE_SEAL_COL = 4;
export const TABLE_TOP = 168;
/** 表 (と称号の横罫) の幅の列数。 */
export const TABLE_SPAN = 9;

/** 決着の表は舞台 (花火) をなるべく隠さないよう、左の 9 列までに収める。横罫もこの幅で止まる (table.ts の tableWidth)。 */
export const ROUND_END_COLUMNS: readonly TableColumn[] = [
  { title: TABLE_TEXT.rank, col: 0, span: 1 },
  { title: '', col: 1, span: 1 },
  { title: TABLE_TEXT.name, col: 2, span: 2 },
  { title: TABLE_TEXT.gains, col: 5, span: 3 },
  { title: TABLE_TEXT.roundPoints, col: 8, span: 1, align: 'right' },
];
