// tex-vignette (512×288): 2D の周辺減光。白で描く (中心が透明、四隅が alpha 0.45)。色は setTint で決める (C-5)。
import type Phaser from 'phaser';
import { TEX } from '../config/assets';
import { css } from './canvasUtil';

export const VIGNETTE_W = 512;
export const VIGNETTE_H = 288;
const CORNER_ALPHA = 0.45;

export function createVignetteTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(TEX.vignette)) return;
  const tex = scene.textures.createCanvas(TEX.vignette, VIGNETTE_W, VIGNETTE_H);
  if (tex === null) throw new Error(`テクスチャを作れませんでした: ${TEX.vignette}`);
  const ctx = tex.context;
  const radius = Math.hypot(VIGNETTE_W / 2, VIGNETTE_H / 2);
  const g = ctx.createRadialGradient(VIGNETTE_W / 2, VIGNETTE_H / 2, radius * 0.45, VIGNETTE_W / 2, VIGNETTE_H / 2, radius);
  g.addColorStop(0, css(0xffffff, 0));
  g.addColorStop(0.45, css(0xffffff, CORNER_ALPHA * 0.12));
  g.addColorStop(0.8, css(0xffffff, CORNER_ALPHA * 0.5));
  g.addColorStop(1, css(0xffffff, CORNER_ALPHA));
  ctx.clearRect(0, 0, VIGNETTE_W, VIGNETTE_H);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIGNETTE_W, VIGNETTE_H);
  tex.refresh();
}
