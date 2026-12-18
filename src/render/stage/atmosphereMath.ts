// 大気の純粋な計算 (C-4、C-7)。Phaser に依存しない。
import { ATMOSPHERE, DAWN, FOG_NIGHT, NIGHT } from '../../config/palette';
import { clamp01, lerp } from '../../shared/math';

/** 水面の中心をカメラ前方へ置く距離 (C-7)。 */
export const WATER_FORWARD = 250;

/**
 * フォグの near / far (C-4)。d = カメラから注視点までの距離。
 * 通常: near = max(45, d + 12)、far = near + 80。濃霧: near = d − 10、far = d + 28。
 * dense01 は 0 (通常) 〜 1 (濃霧) で、間は線形に混ぜる。
 */
export function fogRange(cameraDistance: number, dense01: number): { readonly near: number; readonly far: number } {
  const n = ATMOSPHERE.normal;
  const nearN = Math.max(n.nearMin, cameraDistance + n.nearOffset);
  const farN = nearN + n.range;
  const nearF = cameraDistance + ATMOSPHERE.fog.nearOffset;
  const farF = nearF + ATMOSPHERE.fog.range;
  const t = clamp01(Number.isFinite(dense01) ? dense01 : 0);
  return { near: lerp(nearN, nearF, t), far: lerp(farN, farF, t) };
}

/**
 * 水面の中心 (C-7)。前方向の水平成分を正規化して 250u 先。
 * 水平成分が 0 に近い (真下を向く) ときは −z 方向を前とみなす。
 */
export function waterCenter(camX: number, camZ: number, forwardX: number, forwardZ: number): { readonly x: number; readonly z: number } {
  const len = Math.hypot(forwardX, forwardZ);
  const ok = Number.isFinite(len) && len > 1e-6;
  const hx = ok ? forwardX / len : 0;
  const hz = ok ? forwardZ / len : -1;
  return { x: camX + hx * WATER_FORWARD, z: camZ + hz * WATER_FORWARD };
}

/** 0xRRGGBB の線形補間。 */
export function lerpColor(a: number, b: number, t: number): number {
  const k = clamp01(t);
  const ch = (shift: number): number => Math.round(lerp((a >> shift) & 0xff, (b >> shift) & 0xff, k));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export interface AtmosphereLook {
  readonly ambient: number;
  /** フォグと背景の色 (= そのときの空の地平線の色)。 */
  readonly fog: number;
  readonly dirX: number; readonly dirY: number; readonly dirZ: number;
  readonly dirColor: number;
  readonly dirIntensity: number;
}

/**
 * 夜 (通常 → 濃霧) と夜明けの組み合わせから、環境光・フォグ色・平行光を求める (C-3、C-4)。
 * dense01: 0 = 通常の夜、1 = 濃霧の夜。dawn01: 0 = 夜、1 = 夜明け (3秒の補間は呼び出し側が dawn01 で進める)。
 */
export function atmosphereLook(dense01: number, dawn01: number): AtmosphereLook {
  const d = clamp01(dense01);
  const w = clamp01(dawn01);
  const ambient = lerpColor(lerpColor(NIGHT.ambient, FOG_NIGHT.ambient, d), DAWN.ambient, w);
  const fog = lerpColor(lerpColor(NIGHT.fog, FOG_NIGHT.fog, d), DAWN.fog, w);
  const moonIntensity = lerp(NIGHT.moonIntensity, FOG_NIGHT.moonIntensity, d);
  return {
    ambient,
    fog,
    dirX: lerp(NIGHT.moonDir.x, DAWN.sunDir.x, w),
    dirY: lerp(NIGHT.moonDir.y, DAWN.sunDir.y, w),
    dirZ: lerp(NIGHT.moonDir.z, DAWN.sunDir.z, w),
    dirColor: lerpColor(NIGHT.moonColor, DAWN.sun, w),
    dirIntensity: lerp(moonIntensity, DAWN.sunIntensity, w),
  };
}
