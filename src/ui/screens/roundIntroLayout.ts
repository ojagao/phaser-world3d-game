// カウントダウン中のラウンド名 1 行の置き場所 (phaser を import しない)。
// 既定は下中央。下中央にキャラがいるときは、空いている左下か右下へ逃がす。
import type { HeadTag } from '../../contracts/ui';

export const COMPACT_CENTER_X = 640;
/** 左下・右下に置くときの中心 x。 */
export const COMPACT_SIDE_X = { left: 250, right: 1030 } as const;
/** 下中央の幅 (この範囲に入るキャラがいたら横へ逃がす)。 */
const CENTER_HALF_W = 330;
/** 左右に置いたときの文字の幅 (これを超えたら折り返す)。 */
export const COMPACT_SIDE_MAX_W = 460;
/** 下の帯の上端 (これより下にいるキャラが重なる対象)。頭上タグの y はキャラの頭の少し上なので、足元までの余白を足す。 */
const BAND_TOP_Y = 650;
const FOOT_BELOW_TAG = 110;

export interface CompactPlacement { readonly x: number; readonly maxW: number }

const inBand = (t: HeadTag): boolean => t.onScreen && t.y + FOOT_BELOW_TAG > BAND_TOP_Y;
const nearX = (t: HeadTag, cx: number, half: number): boolean => Math.abs(t.x - cx) < half;

/** 画面の中のキャラ (タグの位置) を見て、ラウンド名の中心 x と最大幅を決める。 */
export function placeCompact(tags: readonly HeadTag[], centerMaxW: number): CompactPlacement {
  const low = tags.filter(inBand);
  if (!low.some((t) => nearX(t, COMPACT_CENTER_X, CENTER_HALF_W))) return { x: COMPACT_CENTER_X, maxW: centerMaxW };
  const half = COMPACT_SIDE_MAX_W / 2 + 40;
  const crowd = (cx: number): number => low.filter((t) => nearX(t, cx, half)).length;
  const side = crowd(COMPACT_SIDE_X.left) <= crowd(COMPACT_SIDE_X.right) ? COMPACT_SIDE_X.left : COMPACT_SIDE_X.right;
  return { x: side, maxW: COMPACT_SIDE_MAX_W };
}
