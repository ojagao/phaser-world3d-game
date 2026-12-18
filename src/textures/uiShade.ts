// 背景のグラデーションのテクスチャ。白で描き、色は tint で決める (濃紺)。
//   ui-fade-h: 256 × 4。左が濃く右が透明 (メニュー用)。ui-corner: 320 × 180 (16:9)。四隅が濃く、中央へ向けて透明 (HUD の四隅用。全面に 1 枚引き伸ばす)。
import type Phaser from 'phaser';
import { makeCanvasTexture, paintPixels } from './uiCanvas';
import { UI_TEX } from './uiKeys';
import { cornerAlpha, menuFadeAlpha } from './uiShadeMath';

export const FADE_H = { w: 256, h: 4 } as const;
/** 隅の影の半径 (テクスチャの px。画面では 4 倍)。 */
export const CORNER = { w: 320, h: 180, radius: 80 } as const;

export function createShadeTextures(scene: Phaser.Scene): void {
  makeCanvasTexture(scene, UI_TEX.fadeH, FADE_H.w, FADE_H.h, (ctx) => paintPixels(ctx, FADE_H.w, FADE_H.h, (x) => [255, 255, 255, Math.round(menuFadeAlpha((x + 0.5) / FADE_H.w) * 255)]));
  makeCanvasTexture(scene, UI_TEX.corner, CORNER.w, CORNER.h, (ctx) => paintPixels(ctx, CORNER.w, CORNER.h, (x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    const d = (cx: number, cy: number): number => Math.hypot(px - cx, py - cy) / CORNER.radius;
    const clear = (1 - cornerAlpha(d(0, 0))) * (1 - cornerAlpha(d(CORNER.w, 0))) * (1 - cornerAlpha(d(0, CORNER.h))) * (1 - cornerAlpha(d(CORNER.w, CORNER.h)));
    return [255, 255, 255, Math.round((1 - clear) * 255)];
  }));
}
