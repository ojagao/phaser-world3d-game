// カメラの状態遷移 (A-6)。純粋 (Phaser に依存しない)。play は desiredPlayPose + smoothPose、他は scriptedPose。
import type { CameraMode, RenderFrame } from '../../contracts/render';
import { CAMERA } from '../../config/feel/camera';
import { desiredPlayPose, type CameraPose, type CameraTarget } from '../../shared/cameraMath';
import { clamp01, easeInOutSine, lerp } from '../../shared/math';
import type { Vec3 } from '../../sim/types';
import { blendPose, ORBIT_FOCUS, scriptedPose, smoothPose } from './cameraScript';

export interface RigState {
  /** 直近に出力した姿勢。null = まだ無い。 */
  readonly pose: CameraPose | null;
  /** play の距離 (desiredPlayPose の「今の距離」)。 */
  readonly playDistance: number;
  readonly mode: CameraMode | null;
  /** モード切り替えのなめらかな移行 (attract / scoreboard / dawn だけ)。 */
  readonly blendFrom: CameraPose | null;
  readonly blendT: number;
}

export interface RigInput {
  readonly mode: CameraMode;
  readonly modeT: number;
  readonly duration: number;
  readonly targets: readonly CameraTarget[];
  /** finish で寄る相手 (null なら寄らない)。 */
  readonly finishFocus: Vec3 | null;
  readonly dt: number;
  /** デバッグ用: play の距離を固定する。 */
  readonly forceDistance: number | null;
}

/** 前のモードからなめらかに移る秒数。intro と finish は台本の始点が決まっているので使わない。 */
export const MODE_BLEND_SEC = 0.8;
const BLENDED_MODES: readonly CameraMode[] = ['attract', 'scoreboard', 'dawn'];
const DEFAULT_DISTANCE = 40;

export function initialRig(): RigState {
  return { pose: null, playDistance: DEFAULT_DISTANCE, mode: null, blendFrom: null, blendT: 0 };
}

function fallbackPlay(s: RigState): CameraPose {
  return s.pose ?? {
    focusX: ORBIT_FOCUS.x, focusY: ORBIT_FOCUS.y, focusZ: ORBIT_FOCUS.z,
    yaw: 0, pitch: CAMERA.play.pitch, distance: DEFAULT_DISTANCE, fov: CAMERA.play.fov,
  };
}

function playTarget(s: RigState, i: RigInput): CameraPose {
  const desired = desiredPlayPose(i.targets, s.playDistance, CAMERA.play);
  const target = desired ?? (s.mode === 'play' ? fallbackPlay(s) : { ...fallbackPlay(s), yaw: 0, pitch: CAMERA.play.pitch, fov: CAMERA.play.fov });
  return i.forceDistance === null ? target : { ...target, distance: i.forceDistance };
}

function stepPlay(s: RigState, i: RigInput, target: CameraPose): RigState {
  const current = s.pose ?? target;
  const next = smoothPose(current, target, i.dt);
  const pose = i.forceDistance === null ? next : { ...next, distance: i.forceDistance };
  return { pose, playDistance: pose.distance, mode: 'play', blendFrom: null, blendT: 0 };
}

function stepScripted(s: RigState, i: RigInput, target: CameraPose): RigState {
  const scripted = scriptedPose(i.mode, i.modeT, i.duration, target, i.finishFocus);
  const changed = s.mode !== i.mode;
  const blends = BLENDED_MODES.includes(i.mode);
  const from = changed && blends ? s.pose : s.blendFrom;
  const blendT = changed ? 0 : s.blendT + i.dt;
  const k = blendT / MODE_BLEND_SEC;
  const active = blends && from !== null && k < 1;
  const pose = active ? blendPose(from, scripted, easeInOutSine(clamp01(k))) : scripted;
  return { pose, playDistance: target.distance, mode: i.mode, blendFrom: active ? from : null, blendT: active ? blendT : 0 };
}

/** 1フレーム進める。出力の姿勢は戻り値の pose。 */
export function stepRig(s: RigState, i: RigInput): RigState {
  const target = playTarget(s, i);
  return i.mode === 'play' ? stepPlay(s, i, target) : stepScripted(s, i, target);
}

/** 生存者の補間後の位置と速度 (play の枠に入れる対象)。 */
export function cameraTargets(frame: Pick<RenderFrame, 'prev' | 'curr' | 'alpha'>): readonly CameraTarget[] {
  const a = clamp01(frame.alpha);
  return frame.curr.players.filter((p) => p.alive).map((p) => {
    const q = frame.prev.players.find((o) => o.id === p.id) ?? p;
    return { x: lerp(q.x, p.x, a), y: lerp(q.y, p.y, a), z: lerp(q.z, p.z, a), vx: p.vx, vz: p.vz };
  });
}

/** finish で寄る相手 (focusIds の平均位置。足元の 0.8u 上)。いなければ null。 */
export function finishFocusPoint(frame: Pick<RenderFrame, 'curr' | 'focusIds'>): Vec3 | null {
  const ps = frame.curr.players.filter((p) => frame.focusIds.includes(p.id));
  if (ps.length === 0) return null;
  const n = ps.length;
  return {
    x: ps.reduce((s, p) => s + p.x, 0) / n,
    y: ps.reduce((s, p) => s + p.y, 0) / n + CAMERA.play.focusLift,
    z: ps.reduce((s, p) => s + p.z, 0) / n,
  };
}
