// 地形に沿う輪 (リボン)。分割の各点で地面の高さを取り、隣り合う点を結ぶ細い板を並べる。
// World3D のジオメトリは作ったあと書き換えられないので、板 1 枚のジオメトリを共有し、板ごとに位置・向き・長さを毎フレーム置き直す。
import { FRAME, TEX } from '../../config/assets';
import type { Mesh, World } from './worldTypes';

export const RIBBON_SIDES = 24;
const SEGMENT_GEO = 'ringRibbonSegment';

/** (x, z) の地面高 (水面より下なら水面)。 */
export type GroundAt = (x: number, z: number) => number;

export interface RibbonSegment {
  readonly x: number; readonly y: number; readonly z: number;
  /** 板の長さ (弦)。 */
  readonly length: number;
  /** 向きは z 軸 → x 軸 → y 軸の順 (Mesh3D)。x 軸 (板の長さ方向) を接線へ向ける。 */
  readonly rotY: number; readonly rotZ: number;
}

/** 中心 (cx, cz)・半径 radius の円を sides 分割し、各点の地面高 + lift を結ぶ板の配置を返す。 */
export function ribbonSegments(cx: number, cz: number, radius: number, groundAt: GroundAt, lift: number, sides = RIBBON_SIDES): readonly RibbonSegment[] {
  const pts = Array.from({ length: sides + 1 }, (_, i) => {
    const a = ((i % sides) / sides) * Math.PI * 2;
    const x = cx + Math.cos(a) * radius;
    const z = cz + Math.sin(a) * radius;
    return { x, z, y: groundAt(x, z) + lift };
  });
  return pts.slice(0, sides).map((p, i) => {
    const q = pts[i + 1] ?? p;
    const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z;
    const horiz = Math.hypot(dx, dz);
    return {
      x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2,
      length: Math.hypot(horiz, dy),
      rotY: Math.atan2(-dz, dx), rotZ: Math.atan2(dy, horiz),
    };
  });
}

function ensureSegmentGeometry(world: World): void {
  if (world.getGeometry(SEGMENT_GEO) !== null) return;
  const v = [-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5];
  const uv = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]; // 白いコマの中央 1 点だけ引く
  world.createGeometry(SEGMENT_GEO, v, uv, [0, 2, 1, 0, 3, 2], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
}

export interface Ribbon {
  place(cx: number, cz: number, radius: number, width: number, groundAt: GroundAt, lift: number): void;
  setTint(color: number): void;
  setAlpha(alpha: number): void;
  setVisible(visible: boolean): void;
}

export function createRibbon(world: World, glow: number | null): Ribbon {
  ensureSegmentGeometry(world);
  const segs: Mesh[] = Array.from({ length: RIBBON_SIDES }, () => {
    const m = world.addMesh(0, 0, 0, SEGMENT_GEO, TEX.atlas, FRAME.white)
      .setBlendMode('ADD').setLighting(false).setDoubleSided().setCastShadow(false).setVisible(false);
    return glow === null ? m : m.setGlow(glow);
  });
  return {
    place(cx, cz, radius, width, groundAt, lift) {
      ribbonSegments(cx, cz, radius, groundAt, lift).forEach((s, i) => {
        segs[i]?.setPosition(s.x, s.y, s.z).setRotation(0, s.rotY, s.rotZ).setScale(s.length, 1, width);
      });
    },
    setTint(color) { for (const m of segs) m.setTint(color); },
    setAlpha(alpha) { for (const m of segs) m.setAlpha(alpha); },
    setVisible(visible) { for (const m of segs) m.setVisible(visible); },
  };
}
