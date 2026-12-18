// カメラの純関数 (A-6、G-6)。Phaser に依存しない。
// render-stage、probe、app-logic が同じ関数を使う (プローブで検証した式がそのまま本番で動く)。
// 角度 (yaw、pitch、fov) はすべてラジアン。
import type { Vec3 } from '../sim/types';
import { clamp } from './math';

export interface CameraPose {
  readonly focusX: number; readonly focusY: number; readonly focusZ: number;
  readonly yaw: number; readonly pitch: number; readonly distance: number; readonly fov: number;
}
export interface CameraTarget { readonly x: number; readonly y: number; readonly z: number; readonly vx: number; readonly vz: number }
/** 値は config/feel/camera.ts の CAMERA.play。角度はラジアン。 */
export interface PlayCameraConfig {
  readonly pitch: number; readonly fov: number; readonly aspect: number;
  readonly minDistance: number; readonly maxDistance: number;      // 20, 64
  readonly marginOut: number; readonly marginIn: number;           // 0.84, 0.75 (下と左右)
  readonly marginTopOut: number; readonly marginTopIn: number;     // 0.62, 0.55 (上。HUD のぶん広く空ける)
  readonly headRoom: number; readonly leadSec: number; readonly leadMax: number; readonly focusLift: number;   // 2.1, 0.3, 2, 0.8
}

interface Basis { readonly r: Vec3; readonly u: Vec3; readonly f: Vec3 }

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

/** カメラの右・上・前。yaw 0 では r = (1,0,0)、u = (0, cosθ, −sinθ)、f = (0, −sinθ, −cosθ)。 */
function basisOf(yaw: number, pitch: number): Basis {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const r: Vec3 = { x: cy, y: 0, z: -sy };
  const f: Vec3 = { x: -sy * cp, y: -sp, z: -cy * cp };
  const u: Vec3 = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  return { r, u, f };
}

export function cameraPosition(pose: CameraPose): Vec3 {
  const cp = Math.cos(pose.pitch);
  return {
    x: pose.focusX + pose.distance * Math.sin(pose.yaw) * cp,
    y: pose.focusY + pose.distance * Math.sin(pose.pitch),
    z: pose.focusZ + pose.distance * Math.cos(pose.yaw) * cp,
  };
}

/** x, y は −1〜1 が画面内 (y は上が +)。depth はカメラ前方への距離で、0 以下はカメラの後ろ (x, y は 0)。 */
export function projectToNdc(
  pose: CameraPose, aspect: number, p: Vec3,
): { readonly x: number; readonly y: number; readonly depth: number } {
  const { r, u, f } = basisOf(pose.yaw, pose.pitch);
  const rel = sub(p, cameraPosition(pose));
  const depth = dot(rel, f);
  if (depth <= 1e-9) return { x: 0, y: 0, depth };
  const t = Math.tan(pose.fov / 2);
  return { x: dot(rel, r) / (depth * t * aspect), y: dot(rel, u) / (depth * t), depth };
}

/** 1人につき 足元・頭上・先読み の3点。 */
export function framingPoints(targets: readonly CameraTarget[], cfg: PlayCameraConfig): readonly Vec3[] {
  return targets.flatMap((t) => {
    const speed = Math.hypot(t.vx, t.vz);
    const lead = speed > 0 ? Math.min(speed * cfg.leadSec, cfg.leadMax) / speed : 0;
    return [
      { x: t.x, y: t.y, z: t.z },
      { x: t.x, y: t.y + cfg.headRoom, z: t.z },
      { x: t.x + t.vx * lead, y: t.y, z: t.z + t.vz * lead },
    ];
  });
}

/**
 * 1軸ぶんの当てはめ。条件 |a_i − c_a| ≤ k (f_i − c_f) をすべての点が満たす最大の c_f。
 * 2点ずつの条件 c_f ≤ (f_i + f_j)/2 − (a_i − a_j)/(2k) の最小値 (i = j を含む) で厳密に求まる。
 */
function maxForward(a: readonly number[], f: readonly number[], k: number): number {
  let best = Infinity;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < a.length; j++) {
      const v = ((f[i] ?? 0) + (f[j] ?? 0)) / 2 - ((a[i] ?? 0) - (a[j] ?? 0)) / (2 * k);
      if (v < best) best = v;
    }
  }
  return best;
}

/** c_f を決めたとき、全点を収める c_a の許容範囲の中央。 */
function centerOffset(a: readonly number[], f: readonly number[], k: number, cf: number): number {
  let lo = -Infinity;
  let hi = Infinity;
  for (let i = 0; i < a.length; i++) {
    const w = k * ((f[i] ?? 0) - cf);
    lo = Math.max(lo, (a[i] ?? 0) - w);
    hi = Math.min(hi, (a[i] ?? 0) + w);
  }
  return (lo + hi) / 2;
}

/**
 * A-6 の当てはめ。全点が NDC の −margin <= x, y かつ x <= margin, y <= marginTop に入る最も近いカメラ (yaw 0)。
 * 距離は clamp 前の値。points が空なら null。
 * 設計書の「二分探索 12回」と同じ解を、2点ずつの条件から解析的に求める (誤差なし)。
 * 縦は上下で余白が違うので、o = (marginTop − margin)/2 だけ u をずらして対称の条件 (半幅 h = (marginTop + margin)/2) に直して解く。
 */
export function fitPlayCamera(
  points: readonly Vec3[], margin: number, marginTop: number, focusY: number, cfg: PlayCameraConfig,
): { readonly focus: Vec3; readonly distance: number } | null {
  if (points.length === 0) return null;
  const { r, u, f } = basisOf(0, cfg.pitch);
  const tanHalf = Math.tan(cfg.fov / 2);
  const kx = margin * tanHalf * cfg.aspect;
  const shift = ((marginTop - margin) / 2) * tanHalf;
  const ky = ((marginTop + margin) / 2) * tanHalf;
  const rs = points.map((p) => dot(p, r));
  const fs = points.map((p) => dot(p, f));
  const us = points.map((p, i) => dot(p, u) - shift * (fs[i] ?? 0));
  const cf = Math.min(maxForward(rs, fs, kx), maxForward(us, fs, ky));
  const cr = centerOffset(rs, fs, kx, cf);
  const cu = centerOffset(us, fs, ky, cf) + shift * cf;
  const cam: Vec3 = {
    x: r.x * cr + u.x * cu + f.x * cf,
    y: r.y * cr + u.y * cu + f.y * cf,
    z: r.z * cr + u.z * cu + f.z * cf,
  };
  // カメラの前方への線が、水平面 y = focusY と交わる点
  const t = (focusY - cam.y) / f.y;
  return { focus: { x: cam.x + f.x * t, y: focusY, z: cam.z + f.z * t }, distance: t };
}

function poseOf(focus: Vec3, distance: number, cfg: PlayCameraConfig): CameraPose {
  return { focusX: focus.x, focusY: focus.y, focusZ: focus.z, yaw: 0, pitch: cfg.pitch, distance, fov: cfg.fov };
}

function allWithin(pose: CameraPose, points: readonly Vec3[], margin: number, marginTop: number, aspect: number): boolean {
  return points.every((p) => {
    const n = projectToNdc(pose, aspect, p);
    return n.depth > 0 && Math.abs(n.x) <= margin + 1e-9 && n.y <= marginTop + 1e-9 && n.y >= -margin - 1e-9;
  });
}

/**
 * ヒステリシス込みの目標姿勢 (A-6)。targets が空なら null (呼び出し側は直前の姿勢を保つ)。
 * 距離: 今の距離が d84 より近ければ d84、d75 より遠ければ d75、その間なら変えない。注視点は m = 0.75 の解。
 * 間なら変えない場合に限り、その距離で全員が内側 marginOut に収まらないとき (注視点の取り方が違うため)
 * は m = 0.84 の解に切り替える (全員が画面内に入ることを優先)。最後に距離を minDistance〜maxDistance に clamp する。
 */
export function desiredPlayPose(
  targets: readonly CameraTarget[], currentDistance: number, cfg: PlayCameraConfig,
): CameraPose | null {
  if (targets.length === 0) return null;
  const points = framingPoints(targets, cfg);
  const focusY = targets.reduce((sum, t) => sum + t.y, 0) / targets.length + cfg.focusLift;
  const out = fitPlayCamera(points, cfg.marginOut, cfg.marginTopOut, focusY, cfg);
  const inn = fitPlayCamera(points, cfg.marginIn, cfg.marginTopIn, focusY, cfg);
  if (out === null || inn === null) return null;
  const clampD = (d: number): number => clamp(d, cfg.minDistance, cfg.maxDistance);
  if (currentDistance < out.distance) return poseOf(out.focus, clampD(out.distance), cfg);
  if (currentDistance > inn.distance) return poseOf(inn.focus, clampD(inn.distance), cfg);
  const held = poseOf(inn.focus, clampD(currentDistance), cfg);
  if (allWithin(held, points, cfg.marginOut, cfg.marginTopOut, cfg.aspect)) return held;
  return poseOf(out.focus, clampD(out.distance), cfg);
}

/** G-6 の換算: World3D のテクスチャ内のピクセルをゲーム画面 (1280×720) の座標へ。worldX/Y は World3D の位置 (揺れ込み)。 */
export function textureToScreen(
  px: number, py: number, worldX: number, worldY: number,
  displayW: number, displayH: number, texW: number, texH: number,
): { readonly x: number; readonly y: number } {
  return {
    x: worldX - displayW / 2 + px * (displayW / texW),
    y: worldY - displayH / 2 + py * (displayH / texH),
  };
}
