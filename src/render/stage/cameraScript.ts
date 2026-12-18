// カメラの台本 (A-6)。純粋。角度はラジアン。
import type { CameraMode } from '../../contracts/render';
import { CAMERA } from '../../config/feel/camera';
import type { CameraPose } from '../../shared/cameraMath';
import { clamp01, easeInOutCubic, expSmooth, lerp, wrapAngle } from '../../shared/math';
import type { Vec3 } from '../../sim/types';

/** 周回するモードの注視点 (島の中心の少し上)。 */
export const ORBIT_FOCUS: Vec3 = { x: 0, y: 2, z: 0 };

/** t / duration (0〜1)。duration が 0 以下なら終わり (1)。 */
function progress(t: number, duration: number): number {
  return duration > 0 ? clamp01(t / duration) : 1;
}

/** 島の中心を回る姿勢。画面のどこへ置くかは layoutShift が決める (周回の姿勢そのものは中心を向く)。 */
function orbit(cfg: { readonly pitch: number; readonly distance: number; readonly yawRate: number }, t: number, fov: number): CameraPose {
  const yaw = cfg.yawRate * t;
  return {
    focusX: ORBIT_FOCUS.x, focusY: ORBIT_FOCUS.y, focusZ: ORBIT_FOCUS.z,
    yaw, pitch: cfg.pitch, distance: cfg.distance, fov,
  };
}

function intro(t: number, duration: number, play: CameraPose): CameraPose {
  const e = easeInOutCubic(progress(t, duration));
  const c = CAMERA.intro;
  return {
    ...play,
    yaw: lerp(c.yawFrom, play.yaw, e),
    pitch: lerp(c.pitchFrom, play.pitch, e),
    distance: lerp(c.distanceFrom, play.distance, e),
  };
}

function finish(t: number, duration: number, play: CameraPose, focus: Vec3 | null): CameraPose {
  const e = easeInOutCubic(progress(t, duration));
  const c = CAMERA.finish;
  const f = focus ?? { x: play.focusX, y: play.focusY, z: play.focusZ };
  return {
    focusX: lerp(play.focusX, f.x, e), focusY: lerp(play.focusY, f.y, e), focusZ: lerp(play.focusZ, f.z, e),
    yaw: lerp(play.yaw, c.yawTo, e),
    pitch: lerp(play.pitch, c.pitchTo, e),
    distance: lerp(play.distance, c.distanceTo, e),
    fov: play.fov,
  };
}

/**
 * attract / intro / finish / scoreboard / dawn の姿勢 (A-6 の表)。play は playPose をそのまま返す。
 * intro と finish は t / duration で進める (duration が 0 以下なら終わりの姿勢)。周回するモードは t 秒目のヨー。
 * playPose = 試合中の目標の姿勢 (intro の終わりと finish の始まりになる)。focus = finish で寄る相手 (null なら動かない)。
 */
export function scriptedPose(mode: CameraMode, t: number, duration: number, playPose: CameraPose, focus: Vec3 | null): CameraPose {
  switch (mode) {
    case 'attract': return orbit(CAMERA.attract, t, playPose.fov);
    case 'intro': return intro(t, duration, playPose);
    case 'play': return playPose;
    case 'finish': return finish(t, duration, playPose, focus);
    case 'scoreboard': return orbit(CAMERA.scoreboard, t, playPose.fov);
    case 'dawn': return orbit(CAMERA.dawn, t, playPose.fov);
  }
}

/**
 * play の追従 (A-6)。注視点 rate 6、距離は遠ざかる (引く) とき rate 8、近づく (寄る) とき rate 1.2。
 * 角度と fov は目標へ即座に (play では固定値)。
 */
export function smoothPose(current: CameraPose, desired: CameraPose, dt: number): CameraPose {
  const rates = CAMERA.playRates;
  const kFocus = expSmooth(rates.focus, dt);
  const kDist = expSmooth(desired.distance > current.distance ? rates.pullIn : rates.pushOut, dt);
  return {
    focusX: lerp(current.focusX, desired.focusX, kFocus),
    focusY: lerp(current.focusY, desired.focusY, kFocus),
    focusZ: lerp(current.focusZ, desired.focusZ, kFocus),
    yaw: desired.yaw,
    pitch: desired.pitch,
    distance: lerp(current.distance, desired.distance, kDist),
    fov: desired.fov,
  };
}

/** a から b へ k (0〜1) だけ。ヨーは短い回りで補間する。 */
export function blendPose(a: CameraPose, b: CameraPose, k: number): CameraPose {
  const t = clamp01(k);
  return {
    focusX: lerp(a.focusX, b.focusX, t), focusY: lerp(a.focusY, b.focusY, t), focusZ: lerp(a.focusZ, b.focusZ, t),
    yaw: t >= 1 ? b.yaw : a.yaw + wrapAngle(b.yaw - a.yaw) * t,
    pitch: lerp(a.pitch, b.pitch, t),
    distance: lerp(a.distance, b.distance, t),
    fov: lerp(a.fov, b.fov, t),
  };
}
