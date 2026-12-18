// tex-water: タイル可能な波紋ノイズ (C-5)。白寄りの明るい画像で、色は tint (水の色) で決める。
import type Phaser from 'phaser';
import { TEX } from '../config/assets';
import { clamp01, smoothstep } from '../shared/math';
import { tileableNoise2D } from './noise2d';

export const WATER_SIZE = 512;
const BASE_LUMINANCE = 150;
const LUMINANCE_RANGE = 105;

/** 1 周あたりの格子数 (タイル 1 枚 = 16u)。粗い層は 2u 角、細かい層は 45° 回した格子。 */
const WATER_COARSE_CELLS = 8;
const WATER_FINE_CELLS = 11;

export const WATER_PREVIEW_SIZE = 512;
const PREVIEW_COARSE_CELLS = 30;
const PREVIEW_FINE_CELLS = 42;
const PREVIEW_FULL_RADIUS = 0.36;
const PREVIEW_EDGE_RADIUS = 0.5;

const ridge = (n: number): number => 1 - Math.abs(2 * n - 1);

const TAU = Math.PI * 2;
/** 歪みの振幅 (画素。S = 512 のとき)。周期が S に一致するので端はつながったまま。 */
const WARP_U_Y = 10;
const WARP_U_X = 6;
const WARP_V_X = 10;

/**
 * 直角の筋を消すための模様。座標を周期のまま歪め、細かい層は 45° 回した格子で引く。
 * coarseCells / fineCells = 1 周 (S 画素) あたりの格子数 (どちらも整数)。端 (左右・上下) がつながる。0〜1。
 */
function waterField(x: number, y: number, size: number, coarseCells: number, fineCells: number): number {
  const k = size / WATER_SIZE;
  const u = x + WARP_U_Y * k * Math.sin((TAU * y) / size) + WARP_U_X * k * Math.sin((TAU * 2 * x) / size + 1.3);
  const v = y + WARP_V_X * k * Math.sin((TAU * x) / size + 0.7);
  const coarse = ridge(tileableNoise2D(11, (u / size) * coarseCells, (v / size) * coarseCells, coarseCells, coarseCells));
  // 回転した座標 a = u+v、b = u−v (を fineCells/size 倍)。u か v が 1 周 (size) すると a、b とも fineCells 進むので周期が合う。
  const f = fineCells / size;
  const fine = ridge(tileableNoise2D(23, (u + v) * f, (u - v) * f, fineCells, fineCells));
  return coarse * 0.6 + fine * 0.4;
}

/** 水面テクスチャ 1 画素の輝度 (0〜255 の実数)。 */
const luminanceOf = (c: number): number => BASE_LUMINANCE + LUMINANCE_RANGE * Math.pow(c, 1.5);

/** RGBA、WATER_SIZE²。左右 (と上下) の端がつながる。純粋。 */
export function paintWater(): Uint8ClampedArray {
  const out = new Uint8ClampedArray(WATER_SIZE * WATER_SIZE * 4);
  for (let y = 0; y < WATER_SIZE; y++) {
    for (let x = 0; x < WATER_SIZE; x++) {
      const lum = Math.round(luminanceOf(waterField(x, y, WATER_SIZE, WATER_COARSE_CELLS, WATER_FINE_CELLS)));
      const i = (y * WATER_SIZE + x) * 4;
      out[i] = lum; out[i + 1] = lum; out[i + 2] = lum; out[i + 3] = 255;
    }
  }
  return out;
}

export function createWaterTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(TEX.water)) return;
  const tex = scene.textures.createCanvas(TEX.water, WATER_SIZE, WATER_SIZE);
  if (tex === null) throw new Error(`テクスチャを作れませんでした: ${TEX.water}`);
  tex.context.putImageData(new ImageData(paintWater() as ImageDataArray, WATER_SIZE, WATER_SIZE), 0, 0);
  tex.refresh();
}

/**
 * 予告の水面 (ADD 合成) 用。輝度は paintWater と同じ式で、縁は黒 (何も足さない) へ落ちる。
 * 板 1 枚 = 60u。中心からの距離 r/size が 0.36 まで 1、0.5 で 0。
 */
export function paintWaterPreview(): Uint8ClampedArray {
  const size = WATER_PREVIEW_SIZE;
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const lum = luminanceOf(waterField(x, y, size, PREVIEW_COARSE_CELLS, PREVIEW_FINE_CELLS));
      const r = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5);
      const radial = 1 - smoothstep(PREVIEW_FULL_RADIUS, PREVIEW_EDGE_RADIUS, r);
      const v = Math.round(lum * clamp01(radial));
      const i = (y * size + x) * 4;
      out[i] = v; out[i + 1] = v; out[i + 2] = v; out[i + 3] = 255;
    }
  }
  return out;
}

export function createWaterPreviewTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(TEX.waterPreview)) return;
  const size = WATER_PREVIEW_SIZE;
  const tex = scene.textures.createCanvas(TEX.waterPreview, size, size);
  if (tex === null) throw new Error(`テクスチャを作れませんでした: ${TEX.waterPreview}`);
  tex.context.putImageData(new ImageData(paintWaterPreview() as ImageDataArray, size, size), 0, 0);
  tex.refresh();
}
