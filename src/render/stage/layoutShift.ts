// 画面ごとの島の置き場所 (改訂10)。純粋 (Phaser に依存しない)。
// メニューは左に文字の列を置くので、カメラの注視点を画面の右 (ロビーは右下) へずらして島を寄せる。
// 試合に入るときは LAYOUT_BLEND_SEC かけて今のカメラへ戻す。
import type { StageLayout } from '../../contracts/render';
import type { CameraPose } from '../../shared/cameraMath';
import { clamp01, easeInOutSine, lerp } from '../../shared/math';

/** 元の注視点を画面のどこへ置くか (NDC。右 +、上 +) と、視野を広げる倍率 (画角の tan の半分 × zoom = 島が 1/zoom に縮む)。 */
export interface LayoutOffset { readonly screenX: number; readonly screenY: number; readonly zoom: number }

/** layout が変わってから新しい置き場所へ着くまでの秒数。 */
export const LAYOUT_BLEND_SEC = 0.6;

export const STAGE_LAYOUTS: Readonly<Record<StageLayout, LayoutOffset>> = {
  match: { screenX: 0, screenY: 0, zoom: 1 },
  menu: { screenX: 0.62, screenY: -0.04, zoom: 1.8 },
  lobby: { screenX: 0.82, screenY: -0.64, zoom: 2 },
  verdict: { screenX: 0.74, screenY: -0.02, zoom: 1.5 },
  table: { screenX: 0.79, screenY: -0.02, zoom: 1.9 },
};

export interface LayoutState {
  readonly from: LayoutOffset;
  readonly to: StageLayout;
  /** 行き先が決まってからの秒数。 */
  readonly t: number;
  /** いまの置き場所 (補間後)。 */
  readonly offset: LayoutOffset;
}

export function initialLayout(layout: StageLayout): LayoutState {
  const offset = STAGE_LAYOUTS[layout];
  return { from: offset, to: layout, t: LAYOUT_BLEND_SEC, offset };
}

const mix = (a: LayoutOffset, b: LayoutOffset, k: number): LayoutOffset => ({
  screenX: lerp(a.screenX, b.screenX, k), screenY: lerp(a.screenY, b.screenY, k), zoom: lerp(a.zoom, b.zoom, k),
});

/** 1 フレーム進める。行き先が変わったら、いまの値を始点にして 0 から数え直す (跳ばない)。 */
export function stepLayout(s: LayoutState, target: StageLayout, dt: number): LayoutState {
  const base = target === s.to ? { from: s.from, t: s.t } : { from: s.offset, t: 0 };
  const t = Math.min(base.t + Math.max(dt, 0), LAYOUT_BLEND_SEC);
  const offset = t >= LAYOUT_BLEND_SEC ? STAGE_LAYOUTS[target] : mix(base.from, STAGE_LAYOUTS[target], easeInOutSine(clamp01(t / LAYOUT_BLEND_SEC)));
  return { from: base.from, to: target, t, offset };
}

/**
 * 姿勢に置き場所を掛ける。元の注視点が画面の (screenX, screenY) に来るよう、注視点をカメラの右・上の逆へずらし、視野を zoom 倍に広げる。
 * カメラの距離は変えない: 引くと遠景の岩柱 (周回の外に立つ) の中へ入ってしまうため。ずらす量は、広げたあとの視野の半幅・半高に比例する。
 */
export function applyLayout(pose: CameraPose, off: LayoutOffset, aspect: number): CameraPose {
  if (off.screenX === 0 && off.screenY === 0 && off.zoom === 1) return pose;
  const fov = 2 * Math.atan(Math.tan(pose.fov / 2) * off.zoom);
  const halfH = pose.distance * Math.tan(fov / 2);
  const halfW = halfH * aspect;
  const [cy, sy, cp, sp] = [Math.cos(pose.yaw), Math.sin(pose.yaw), Math.cos(pose.pitch), Math.sin(pose.pitch)];
  // カメラの右 r = (cy, 0, −sy)、上 u = (−sy·sp, cp, −cy·sp)
  const dx = off.screenX * halfW;
  const dy = off.screenY * halfH;
  return {
    ...pose,
    focusX: pose.focusX - cy * dx + sy * sp * dy,
    focusY: pose.focusY - cp * dy,
    focusZ: pose.focusZ + sy * dx + cy * sp * dy,
    fov,
  };
}
