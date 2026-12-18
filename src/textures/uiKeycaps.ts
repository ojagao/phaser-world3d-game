// キーキャップ (角形 / 丸)。実物のキーを表す絵 (形を持ってよい例外)。NineSlice 用。暗い背景の上に置くので明るい面だけ。
import type Phaser from 'phaser';
import { css, type Ctx2D } from './canvasUtil';
import { makeCanvasTexture } from './uiCanvas';
import { UI_TEX } from './uiKeys';

export const KEYCAP_SIZE = 48;
const THICK = 5;

interface CapColors { readonly face: readonly [number, number]; readonly rim: number; readonly side: number; readonly gloss: number; readonly shade: number }
const LIGHT: CapColors = { face: [0xfbf4e2, 0xe6dbbf], rim: 0xb9ab88, side: 0x8f8064, gloss: 0xffffff, shade: 0x000000 };

function rr(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawCap(ctx: Ctx2D, c: CapColors, round: boolean): void {
  const S = KEYCAP_SIZE;
  const r = round ? (S - THICK) / 2 : 9;
  // 床に落ちる影
  ctx.fillStyle = css(c.shade, 0.28);
  rr(ctx, 1, 3, S - 2, S - 3, r + 1);
  ctx.fill();
  // 側面 (厚み)
  ctx.fillStyle = css(c.side, 1);
  rr(ctx, 1, 1 + THICK - 1, S - 2, S - THICK - 1, r);
  ctx.fill();
  // 天面の縁
  ctx.fillStyle = css(c.rim, 1);
  rr(ctx, 1, 1, S - 2, S - THICK - 1, r);
  ctx.fill();
  // 天面 (わずかに凹んだ面)
  const g = ctx.createLinearGradient(0, 3, 0, S - THICK - 3);
  g.addColorStop(0, css(c.face[0], 1));
  g.addColorStop(1, css(c.face[1], 1));
  ctx.fillStyle = g;
  rr(ctx, 4, 4, S - 8, S - THICK - 8, Math.max(3, r - 3));
  ctx.fill();
  // 上辺のつや
  ctx.strokeStyle = css(c.gloss, 0.55);
  ctx.lineWidth = 1.2;
  rr(ctx, 4.6, 4.6, S - 9.2, S - THICK - 9.2, Math.max(3, r - 3.5));
  ctx.stroke();
}

export function createKeycapTextures(scene: Phaser.Scene): void {
  const S = KEYCAP_SIZE;
  makeCanvasTexture(scene, UI_TEX.keycap, S, S, (ctx) => drawCap(ctx, LIGHT, false));
  makeCanvasTexture(scene, UI_TEX.keycapRound, S, S, (ctx) => drawCap(ctx, LIGHT, true));
}
