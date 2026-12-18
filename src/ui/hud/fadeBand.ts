// 縁をぼかした帯 (開始 / 決着の見出しの地)。上下が透明へ消える縦グラデーション。sideFade > 0 なら左右の端も横方向に消える。
import type Phaser from 'phaser';
import { COLOR } from '../theme';

export const FADE_BAND_ALPHA = 0.5;

/** g の原点を帯の左上として、幅 w・高さ h の帯を描く (g.clear() してから)。 */
export function drawFadeBand(g: Phaser.GameObjects.Graphics, x: number, w: number, h: number, sideFade = 0, alpha = FADE_BAND_ALPHA): void {
  g.clear();
  const c = COLOR.stroke;
  const half = h / 2;
  const edge = Math.min(sideFade, w / 2);
  const x1 = x + edge;
  const x2 = x + w - edge;
  // 中央: 上半分 0 → alpha、下半分 alpha → 0
  g.fillGradientStyle(c, c, c, c, 0, 0, alpha, alpha).fillRect(x1, 0, x2 - x1, half);
  g.fillGradientStyle(c, c, c, c, alpha, alpha, 0, 0).fillRect(x1, half, x2 - x1, half);
  if (edge <= 0) return;
  // 左右の端: 外側 (画面の端側) が alpha 0、内側は中央と同じ縦のグラデーション。(tl, tr, bl, br) の順
  g.fillGradientStyle(c, c, c, c, 0, 0, 0, alpha).fillRect(x, 0, edge, half);          // 左上: 左端 0、右下 = 中央の継ぎ目
  g.fillGradientStyle(c, c, c, c, 0, alpha, 0, 0).fillRect(x, half, edge, half);       // 左下
  g.fillGradientStyle(c, c, c, c, 0, 0, alpha, 0).fillRect(x2, 0, edge, half);         // 右上
  g.fillGradientStyle(c, c, c, c, alpha, 0, 0, 0).fillRect(x2, half, edge, half);      // 右下
}
