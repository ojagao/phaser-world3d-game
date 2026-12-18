// Canvas 2D の小さな補助。DOM の型だけを使い、Phaser は import しない。
import { hash2 } from '../shared/rng';
import type { AtlasFrameRect } from './atlasLayout';

export type Ctx2D = CanvasRenderingContext2D;
/** フレーム1枚を描く関数。rect の内側だけに描く (外へはみ出した分は atlas.ts がクリップする)。 */
export type FrameDrawer = (ctx: Ctx2D, rect: AtlasFrameRect) => void;

export function css(hex: number, alpha = 1): string {
  return `rgba(${(hex >> 16) & 255}, ${(hex >> 8) & 255}, ${hex & 255}, ${alpha})`;
}

/** 種から決まる乱数列 (0 以上 1 未満)。描画の間だけ使う局所的な状態。 */
export function seededRandom(seed: number): () => number {
  let n = 0;
  return () => hash2(seed, n++, 7);
}

/** 白い放射状の光。中心 alpha = center、半径 r で 0。 */
export function softDisc(ctx: Ctx2D, cx: number, cy: number, r: number, center = 1, color = 0xffffff, hardness = 0.35): void {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, css(color, center));
  g.addColorStop(hardness, css(color, center * 0.55));
  g.addColorStop(1, css(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
}

/** 横長 (または縦長) に潰した光。光条の描画に使う。 */
export function softStreak(ctx: Ctx2D, cx: number, cy: number, rx: number, ry: number, angle: number, color = 0xffffff, alpha = 1): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, css(color, alpha));
  g.addColorStop(0.4, css(color, alpha * 0.4));
  g.addColorStop(1, css(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

/** rect の全画素を fn(局所 x, 局所 y) の RGB (0〜255) で塗る。alpha は255。 */
export function fillPixels(ctx: Ctx2D, rect: AtlasFrameRect, fn: (x: number, y: number) => readonly [number, number, number]): void {
  const image = ctx.createImageData(rect.w, rect.h);
  for (let y = 0; y < rect.h; y++) {
    for (let x = 0; x < rect.w; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * rect.w + x) * 4;
      image.data[i] = r; image.data[i + 1] = g; image.data[i + 2] = b; image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, rect.x, rect.y);
}

export function rgbOf(hex: number): readonly [number, number, number] {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}
