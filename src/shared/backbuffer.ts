// キャンバスのバックバッファ倍率 (論理座標は 1280×720 のまま、解像度だけ上げる)。純関数。
import { VIEW_H, VIEW_W } from '../config/world';

export const BACKBUFFER_MIN = 1;
export const BACKBUFFER_MAX = 2;
const STEP = 0.25;

/** 表示の物理ピクセルに合わせた倍率。fixed なら 1。0.25 刻みで切り上げ、1〜2 に収める。 */
export function backbufferScale(viewportW: number, viewportH: number, dpr: number, fixed: boolean): number {
  if (fixed) return BACKBUFFER_MIN;
  const raw = Math.min(viewportW / VIEW_W, viewportH / VIEW_H) * dpr;
  if (!Number.isFinite(raw) || raw <= 0) return BACKBUFFER_MIN;
  const stepped = Math.ceil(raw / STEP - 1e-9) * STEP;
  return Math.min(BACKBUFFER_MAX, Math.max(BACKBUFFER_MIN, stepped));
}
