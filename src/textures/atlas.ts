// tex-atlas (1024²): 全フレームを Canvas 2D で描き、面の模様の縁を塗り伸ばして、フレームを登録する (C-5)。
import type Phaser from 'phaser';
import { TEX } from '../config/assets';
import { decalDrawers } from './atlasDecals';
import { ATLAS_SIZE, atlasLayout, EXTRUDE_GUTTER, type AtlasFrameRect } from './atlasLayout';
import { particleDrawers } from './atlasParticles';
import { surfaceDrawers } from './atlasSurfaces';
import type { Ctx2D, FrameDrawer } from './canvasUtil';
import { extrudeEdges } from './pixelOps';

const DRAWERS: Readonly<Record<string, FrameDrawer>> = { ...particleDrawers, ...decalDrawers, ...surfaceDrawers };

/** フレームの外へ描いた分が隣へ漏れないよう、rect でクリップして描く。 */
function drawFrame(ctx: Ctx2D, rect: AtlasFrameRect): void {
  const draw = DRAWERS[rect.name];
  if (draw === undefined) throw new Error(`アトラスのフレームの描画関数がありません: ${rect.name}`);
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  draw(ctx, rect);
  ctx.restore();
}

/** 面の模様のフレームの周囲を、端の画素で塗り伸ばす (E-4 の例外4)。 */
function extrudeSurfaces(ctx: Ctx2D, frames: readonly AtlasFrameRect[]): void {
  const image = ctx.getImageData(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  for (const rect of frames) if (rect.kind === 'surface') extrudeEdges(image.data, ATLAS_SIZE, ATLAS_SIZE, rect, EXTRUDE_GUTTER);
  ctx.putImageData(image, 0, 0);
}

export function createAtlasTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(TEX.atlas)) return;
  const tex = scene.textures.createCanvas(TEX.atlas, ATLAS_SIZE, ATLAS_SIZE);
  if (tex === null) throw new Error(`テクスチャを作れませんでした: ${TEX.atlas}`);
  const frames = atlasLayout();
  for (const rect of frames) drawFrame(tex.context, rect);
  extrudeSurfaces(tex.context, frames);
  for (const rect of frames) tex.add(rect.name, 0, rect.x, rect.y, rect.w, rect.h);
  tex.refresh();
}
