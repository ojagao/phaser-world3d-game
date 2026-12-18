// 提灯の印 (灯り / 消灯)。本体は無彩色で描き、色は tint (掛け算) で決める。選択の印とプレイヤーの印に使う。
import type Phaser from 'phaser';
import { css, softDisc, type Ctx2D } from './canvasUtil';
import { makeCanvasTexture } from './uiCanvas';
import { UI_TEX } from './uiKeys';

export const LANTERN_ICON = { w: 64, h: 64 } as const;

function ribbedBody(ctx: Ctx2D, cx: number, top: number, bottom: number, halfW: number, lit: boolean, ribs: number): void {
  const midY = (top + bottom) / 2;
  const h = bottom - top;
  const path = (): void => {
    ctx.beginPath();
    ctx.moveTo(cx - halfW * 0.62, top);
    ctx.bezierCurveTo(cx - halfW * 1.05, top + h * 0.12, cx - halfW * 1.12, midY, cx - halfW * 1.0, midY + h * 0.18);
    ctx.bezierCurveTo(cx - halfW * 0.92, bottom - h * 0.06, cx - halfW * 0.7, bottom, cx - halfW * 0.6, bottom);
    ctx.lineTo(cx + halfW * 0.6, bottom);
    ctx.bezierCurveTo(cx + halfW * 0.7, bottom, cx + halfW * 0.92, bottom - h * 0.06, cx + halfW * 1.0, midY + h * 0.18);
    ctx.bezierCurveTo(cx + halfW * 1.12, midY, cx + halfW * 1.05, top + h * 0.12, cx + halfW * 0.62, top);
    ctx.closePath();
  };
  const g = ctx.createRadialGradient(cx, midY, halfW * 0.1, cx, midY, halfW * 1.15);
  if (lit) { g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#f4f4f4'); g.addColorStop(1, '#bdbdbd'); }
  else { g.addColorStop(0, '#b4b4b4'); g.addColorStop(0.6, '#a2a2a2'); g.addColorStop(1, '#707070'); }
  path();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  path();
  ctx.clip();
  // 骨 (横の細い線)。胴の丸みに沿って弧にする
  ctx.strokeStyle = css(0x20161a, lit ? 0.42 : 0.5);
  ctx.lineWidth = Math.max(1, halfW * 0.035);
  for (let i = 0; i <= ribs; i++) {
    const y = top + ((i + 0.5) / (ribs + 1)) * h;
    const bow = Math.sin(((y - top) / h) * Math.PI) * halfW * 0.08;
    ctx.beginPath();
    ctx.moveTo(cx - halfW * 1.2, y);
    ctx.quadraticCurveTo(cx, y + bow + halfW * 0.06, cx + halfW * 1.2, y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = css(0x20161a, 0.7);
  ctx.lineWidth = Math.max(1, halfW * 0.04);
  path();
  ctx.stroke();
}

function cap(ctx: Ctx2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = '#16121a';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(h / 2, 4));
  ctx.fill();
  ctx.fillStyle = css(0xc8a24a, 0.9);
  ctx.fillRect(x + 1.5, y + h * 0.45, w - 3, Math.max(1, h * 0.12));
}

function drawIcon(ctx: Ctx2D, lit: boolean): void {
  const cx = LANTERN_ICON.w / 2;
  if (lit) softDisc(ctx, cx, 36, 31, 0.75, 0xffffff, 0.3);
  ctx.strokeStyle = '#16121a';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(cx, 4); ctx.lineTo(cx, 12); ctx.stroke();
  cap(ctx, cx - 9, 11, 18, 5);
  ribbedBody(ctx, cx, 16, 52, 14, lit, 4);
  cap(ctx, cx - 9, 51, 18, 5);
  ctx.strokeStyle = '#16121a';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(cx, 56); ctx.lineTo(cx, 61); ctx.stroke();
}

export function createLanternTextures(scene: Phaser.Scene): void {
  makeCanvasTexture(scene, UI_TEX.lanternOn, LANTERN_ICON.w, LANTERN_ICON.h, (ctx) => drawIcon(ctx, true));
  makeCanvasTexture(scene, UI_TEX.lanternOff, LANTERN_ICON.w, LANTERN_ICON.h, (ctx) => drawIcon(ctx, false));
}
