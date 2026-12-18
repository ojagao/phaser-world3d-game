// アトラス (tex-atlas) のフレーム配置 (C-5)。純粋。決定的な棚詰め。
import { FRAME } from '../config/assets';

export interface AtlasFrameRect { readonly name: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly kind: 'surface' | 'sprite' }

export const ATLAS_SIZE = 1024;
/** 面の模様の縁を塗り伸ばす幅 (px)。 */
export const EXTRUDE_GUTTER = 8;
/** フレーム同士の間隔と外周の余白。塗り伸ばし同士がぶつからないよう、8px の2倍にする。 */
const GAP = EXTRUDE_GUTTER * 2;

interface FrameSpec { readonly name: string; readonly w: number; readonly h: number; readonly kind: 'surface' | 'sprite' }

const spec = (name: string, w: number, h: number, kind: 'surface' | 'sprite' = 'sprite'): FrameSpec => ({ name, w, h, kind });

/** 大きい順 (高さ、幅)。棚詰めの入力。 */
const SPECS: readonly FrameSpec[] = [
  spec(FRAME.washi, 256, 256, 'surface'), spec(FRAME.dRing, 256, 256), spec(FRAME.pole, 32, 256, 'surface'),
  spec(FRAME.dScorch, 128, 128), spec(FRAME.dSplash, 128, 128),
  spec(FRAME.ringSolid, 128, 128), spec(FRAME.ringDash, 128, 128), spec(FRAME.corona, 128, 128),
  spec(FRAME.rock, 128, 128, 'surface'), spec(FRAME.wood, 128, 128, 'surface'),
  spec(FRAME.reedA, 64, 128), spec(FRAME.reedB, 64, 128),
  spec(FRAME.pSoft, 64, 64), spec(FRAME.pSpark, 64, 64), spec(FRAME.pSmoke, 64, 64), spec(FRAME.pStar, 64, 64),
  spec(FRAME.pDrop, 32, 32), spec(FRAME.pEmber, 32, 32), spec(FRAME.dDot, 32, 32), spec(FRAME.white, 32, 32, 'surface'),
];

function pack(specs: readonly FrameSpec[]): readonly AtlasFrameRect[] {
  const out: AtlasFrameRect[] = [];
  let x = GAP;
  let y = GAP;
  let shelfH = 0;
  for (const s of specs) {
    if (x + s.w + GAP > ATLAS_SIZE) { x = GAP; y += shelfH + GAP; shelfH = 0; }
    out.push({ name: s.name, x, y, w: s.w, h: s.h, kind: s.kind });
    x += s.w + GAP;
    shelfH = Math.max(shelfH, s.h);
  }
  return out;
}

const LAYOUT = pack(SPECS);

/** 全フレームの配置。 */
export function atlasLayout(): readonly AtlasFrameRect[] {
  return LAYOUT;
}
