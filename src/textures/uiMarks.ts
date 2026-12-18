// 筆の横罫、朱の落款の素地、波 (潮ゲージ)、炎と火種の小アイコン。色は tint で決める (白で描く)。
import type Phaser from 'phaser';
import { css, softDisc, type Ctx2D } from './canvasUtil';
import { makeCanvasTexture, paintPixels } from './uiCanvas';
import { UI_TEX } from './uiKeys';
import { brushAlpha, sealAlpha } from './uiPaperMath';

export const BRUSH = { w: 256, h: 20 } as const;
export const SEAL_SIZE = 64;
export const WAVE = { w: 96, h: 28 } as const;
export const FLAME_ICON = { w: 32, h: 40 } as const;
export const EMBER_ICON = 24;

function waveY(x: number, phase: number, amp: number, mid: number): number {
  return mid + Math.sin((x / WAVE.w) * Math.PI * 4 + phase) * amp;
}

function drawWave(ctx: Ctx2D): void {
  // 奥の波 (薄い) と手前の波。96 px で 2 周期なので左右がつながる。
  for (const layer of [{ phase: 1.2, amp: 3, mid: 11, a: 0.38 }, { phase: 0, amp: 3.6, mid: 14, a: 0.9 }]) {
    ctx.beginPath();
    ctx.moveTo(0, WAVE.h);
    for (let x = 0; x <= WAVE.w; x += 2) ctx.lineTo(x, waveY(x, layer.phase, layer.amp, layer.mid));
    ctx.lineTo(WAVE.w, WAVE.h);
    ctx.closePath();
    ctx.fillStyle = css(0xffffff, layer.a * 0.7);
    ctx.fill();
    ctx.strokeStyle = css(0xffffff, Math.min(1, layer.a + 0.1));
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= WAVE.w; x += 2) { const y = waveY(x, layer.phase, layer.amp, layer.mid); if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
  }
}

function drawFlame(ctx: Ctx2D): void {
  const cx = FLAME_ICON.w / 2;
  softDisc(ctx, cx, 26, 15, 0.35, 0xffffff, 0.3);
  const body = (s: number, y0: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, y0);
    ctx.bezierCurveTo(cx + 3 * s, y0 + 9 * s, cx + 12 * s, y0 + 14 * s, cx + 11 * s, y0 + 25 * s);
    ctx.bezierCurveTo(cx + 10 * s, y0 + 33 * s, cx + 4 * s, y0 + 36 * s, cx, y0 + 36 * s);
    ctx.bezierCurveTo(cx - 4 * s, y0 + 36 * s, cx - 10 * s, y0 + 33 * s, cx - 11 * s, y0 + 25 * s);
    ctx.bezierCurveTo(cx - 12 * s, y0 + 17 * s, cx - 4 * s, y0 + 14 * s, cx - 3 * s, y0 + 7 * s);
    ctx.bezierCurveTo(cx - 2 * s, y0 + 4 * s, cx - 1 * s, y0 + 2 * s, cx, y0);
    ctx.fill();
  };
  body(1, 2, '#e6e6e6');
  body(0.55, 14, '#ffffff');
}

export function createMarkTextures(scene: Phaser.Scene): void {
  makeCanvasTexture(scene, UI_TEX.brush, BRUSH.w, BRUSH.h, (ctx) => paintPixels(ctx, BRUSH.w, BRUSH.h, (x, y) => [255, 255, 255, Math.round(brushAlpha(17, x, y, BRUSH.w, BRUSH.h) * 255)]));
  makeCanvasTexture(scene, UI_TEX.seal, SEAL_SIZE, SEAL_SIZE, (ctx) => paintPixels(ctx, SEAL_SIZE, SEAL_SIZE, (x, y) => [255, 255, 255, Math.round(sealAlpha(29, x, y, SEAL_SIZE) * 255)]));
  makeCanvasTexture(scene, UI_TEX.wave, WAVE.w, WAVE.h, drawWave);
  makeCanvasTexture(scene, UI_TEX.flame, FLAME_ICON.w, FLAME_ICON.h, drawFlame);
  makeCanvasTexture(scene, UI_TEX.ember, EMBER_ICON, EMBER_ICON, (ctx) => {
    softDisc(ctx, EMBER_ICON / 2, EMBER_ICON / 2, EMBER_ICON / 2, 0.8, 0xffffff, 0.3);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(EMBER_ICON / 2, EMBER_ICON / 2, 4.5, 0, Math.PI * 2); ctx.fill();
  });
}
