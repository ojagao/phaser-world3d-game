// アトラスの面の模様 (不透明。縁は atlas.ts が塗り伸ばす)。白基調のものは tint で色を決める。
import { FRAME } from '../config/assets';
import { TIDE } from '../config/tuning';
import { hash2 } from '../shared/rng';
import { clamp01, smoothstep } from '../shared/math';
import { fillPixels, type FrameDrawer } from './canvasUtil';
import { tileableNoise2D, valueNoise2D } from './noise2d';

const WASHI_BASE = [244, 239, 226] as const;
const ROCK_BASE = [172, 170, 162] as const;
const WOOD_BASE = [178, 126, 80] as const;
const POLE_BASE = [222, 206, 170] as const;
const POLE_BAND = [196, 62, 44] as const;
const POLE_BAND_TOP = [138, 30, 28] as const;
/** 「潮位の帯」の太さ (px)。最上段は太くする。 */
const BAND_HEIGHT = 8;
const BAND_HEIGHT_TOP = 12;

const scale = (c: readonly [number, number, number], k: number): readonly [number, number, number] => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];

/** 和紙: 横方向に 256px 周期の繊維と、横の骨 (32px ごとの淡い筋)、まばらな繊維のしみ。lathe の継ぎ目が見えないよう左右がつながる。 */
const washi: FrameDrawer = (ctx, rect) => {
  fillPixels(ctx, rect, (x, y) => {
    const long = tileableNoise2D(3, x / 16, y / 2, rect.w / 16);
    const short = tileableNoise2D(4, x / 8, y / 1.5, rect.w / 8);
    const rib = Math.exp(-(((y % 32) - 1) ** 2) / 3);
    const fleck = hash2(9, x, y) < 0.012 ? 0.08 : 0;
    return scale(WASHI_BASE, 1 - 0.07 * long - 0.045 * short - 0.05 * rib - fleck);
  });
};

/** 岩: 2段のノイズと、細い暗いひび。 */
const rock: FrameDrawer = (ctx, rect) => {
  fillPixels(ctx, rect, (x, y) => {
    const n = valueNoise2D(31, x / 18, y / 18) * 0.6 + valueNoise2D(32, x / 6, y / 6) * 0.4;
    const crack = 1 - smoothstep(0.0, 0.02, Math.abs(valueNoise2D(33, x / 22, y / 22) - 0.5));
    return scale(ROCK_BASE, 0.8 + 0.3 * n - 0.14 * crack);
  });
};

/** 木目: 横方向の年輪。 */
const wood: FrameDrawer = (ctx, rect) => {
  fillPixels(ctx, rect, (x, y) => {
    const warp = valueNoise2D(41, x / 40, y / 10) * 4;
    const ring = 0.5 + 0.5 * Math.sin((y / rect.h) * Math.PI * 2 * 9 + warp);
    const fine = valueNoise2D(42, x / 3, y / 1.2);
    return scale(WOOD_BASE, 0.82 + 0.14 * ring + 0.06 * fine);
  });
};

/** 潮位の段 (TIDE.levels) の高さに帯が入った柱。画像の上端が最も高い位置。 */
function poleBandAt(y: number, h: number): readonly [number, number, number] | null {
  const levels = TIDE.levels;
  for (let i = 0; i < levels.length; i++) {
    const top = i === levels.length - 1;
    const bandH = top ? BAND_HEIGHT_TOP : BAND_HEIGHT;
    const center = (1 - (levels[i] ?? 0)) * h;
    if (Math.abs(y - center) < bandH / 2) return top ? POLE_BAND_TOP : POLE_BAND;
  }
  return null;
}

const pole: FrameDrawer = (ctx, rect) => {
  fillPixels(ctx, rect, (x, y) => {
    const band = poleBandAt(y, rect.h);
    const grain = valueNoise2D(51, x / 2, y / 24);
    const shade = 0.9 + 0.1 * grain - 0.12 * (1 - clamp01(1 - Math.abs(x - rect.w / 2) / (rect.w / 2)));
    return scale(band ?? POLE_BASE, shade);
  });
};

const white: FrameDrawer = (ctx, rect) => {
  fillPixels(ctx, rect, () => [255, 255, 255]);
};

export const surfaceDrawers: Readonly<Record<string, FrameDrawer>> = {
  [FRAME.washi]: washi,
  [FRAME.rock]: rock,
  [FRAME.wood]: wood,
  [FRAME.pole]: pole,
  [FRAME.white]: white,
};
