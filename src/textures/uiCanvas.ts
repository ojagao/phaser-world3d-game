// UI テクスチャを Canvas 2D テクスチャとして登録する小さな補助。既にあれば何もしない。
import type Phaser from 'phaser';
import type { Ctx2D } from './canvasUtil';
import type { Rgba } from './uiPaperMath';

/** 描画関数で key のテクスチャ (w × h) を作る。作ったら true。 */
export function makeCanvasTexture(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: Ctx2D) => void): boolean {
  if (scene.textures.exists(key)) return false;
  const tex = scene.textures.createCanvas(key, w, h);
  if (tex === null) throw new Error(`テクスチャを作れませんでした: ${key}`);
  draw(tex.context);
  tex.refresh();
  return true;
}

/** 画素ごとの RGBA (0〜255) を返す関数で w × h を塗る。 */
export function paintPixels(ctx: Ctx2D, w: number, h: number, fn: (x: number, y: number) => Rgba): void {
  const image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = fn(x, y);
      const i = (y * w + x) * 4;
      image.data[i] = r; image.data[i + 1] = g; image.data[i + 2] = b; image.data[i + 3] = a;
    }
  }
  ctx.putImageData(image, 0, 0);
}
