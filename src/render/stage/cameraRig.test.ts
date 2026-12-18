import { describe, expect, it } from 'vitest';
import { CAMERA } from '../../config/feel/camera';
import { projectToNdc, type CameraPose, type CameraTarget } from '../../shared/cameraMath';
import { makeTestRound } from '../../sim/testing';
import { cameraTargets, finishFocusPoint, initialRig, stepRig, type RigInput, type RigState } from './cameraRig';

const DT = 1 / 60;
const t = (x: number, z: number, y = 1, vx = 0, vz = 0): CameraTarget => ({ x, y, z, vx, vz });
const base: Omit<RigInput, 'targets'> = { mode: 'play', modeT: 0, duration: 0, finishFocus: null, dt: DT, forceDistance: null };

function run(state: RigState, input: RigInput, frames: number): RigState {
  let s = state;
  for (let i = 0; i < frames; i++) s = stepRig(s, input);
  return s;
}
const inside = (pose: CameraPose, targets: readonly CameraTarget[], m: number): boolean =>
  targets.every((p) => {
    const feet = projectToNdc(pose, CAMERA.play.aspect, { x: p.x, y: p.y, z: p.z });
    const head = projectToNdc(pose, CAMERA.play.aspect, { x: p.x, y: p.y + CAMERA.play.headRoom, z: p.z });
    return [feet, head].every((n) => n.depth > 0 && Math.abs(n.x) <= m + 1e-6 && Math.abs(n.y) <= m + 1e-6);
  });

describe('stepRig: play', () => {
  it('最初のフレームは目標へそのまま置かれる', () => {
    const targets = [t(-6, -6), t(6, 6)];
    const s = stepRig(initialRig(), { ...base, targets });
    expect(s.pose).not.toBeNull();
    expect(s.mode).toBe('play');
  });

  it('距離が上限に達していなければ、生存者全員が内側 84% に入る', () => {
    const layouts = [
      [t(-6, -6), t(6, -6), t(-6, 6), t(6, 6)],
      [t(0, 24), t(-12, -5), t(0, -5), t(12, -5)],
      [t(-16, -16), t(16, 16)],
      [t(2, 3)],
    ];
    for (const targets of layouts) {
      const s = run(initialRig(), { ...base, targets }, 400);
      const pose = s.pose!;
      expect(pose.distance).toBeLessThanOrEqual(CAMERA.play.maxDistance + 1e-9);
      if (pose.distance < CAMERA.play.maxDistance - 0.01) expect(inside(pose, targets, 0.84 + 1e-3)).toBe(true);
    }
  });

  it('誰かが枠の端にいても、距離が毎フレーム伸び縮みしない', () => {
    const targets = [t(-10, -4), t(11, 3), t(0, 8)];
    let s = run(initialRig(), { ...base, targets }, 300);
    const ds: number[] = [];
    for (let i = 0; i < 120; i++) { s = stepRig(s, { ...base, targets }); ds.push(s.pose!.distance); }
    const range = Math.max(...ds) - Math.min(...ds);
    expect(range).toBeLessThan(0.05);
  });

  it('生存者が減ると、ゆっくり寄る (引くより遅い)', () => {
    const wide = [t(-14, -8), t(14, 8)];
    let s = run(initialRig(), { ...base, targets: wide }, 300);
    const d0 = s.pose!.distance;
    s = run(s, { ...base, targets: [t(0, 0)] }, 30);
    const d1 = s.pose!.distance;
    expect(d1).toBeLessThan(d0);
    expect(d1).toBeGreaterThan(CAMERA.play.minDistance);
    // 逆に広がるときは速い
    let s2 = run(initialRig(), { ...base, targets: [t(0, 0)] }, 300);
    const e0 = s2.pose!.distance;
    s2 = run(s2, { ...base, targets: wide }, 30);
    expect(s2.pose!.distance - e0).toBeGreaterThan(d0 - d1);
  });

  it('生存者が 0 人なら直前の姿勢を保つ', () => {
    const s = run(initialRig(), { ...base, targets: [t(3, 3), t(-5, 2)] }, 120);
    const held = stepRig(s, { ...base, targets: [] });
    expect(held.pose).toEqual(s.pose);
  });

  it('forceDistance があれば距離を固定する', () => {
    const s = run(initialRig(), { ...base, targets: [t(0, 0), t(3, 3)], forceDistance: 40 }, 5);
    expect(s.pose!.distance).toBe(40);
  });
});

describe('stepRig: 他のモード', () => {
  const targets = [t(-6, -6), t(6, 6)];

  it('intro の終わりと、そのあとの play がつながる', () => {
    const play = run(initialRig(), { ...base, targets }, 200).pose!;
    const end = stepRig(initialRig(), { ...base, targets, mode: 'intro', modeT: 2.6, duration: 2.6 }).pose!;
    expect(end.distance).toBeCloseTo(play.distance, 1);
    expect(end.pitch).toBeCloseTo(play.pitch, 9);
    expect(end.yaw).toBeCloseTo(0, 9);
    const next = stepRig(stepRig(initialRig(), { ...base, targets, mode: 'intro', modeT: 2.6, duration: 2.6 }), { ...base, targets }).pose!;
    expect(Math.abs(next.distance - end.distance)).toBeLessThan(1);
  });

  it('scoreboard / dawn / attract は前のモードから 0.8 秒かけてなめらかに移る', () => {
    const playS = run(initialRig(), { ...base, targets }, 120);
    const first = stepRig(playS, { ...base, targets, mode: 'scoreboard', modeT: 0, duration: 0 });
    expect(Math.abs(first.pose!.distance - playS.pose!.distance)).toBeLessThan(1);
    const later = run(first, { ...base, targets, mode: 'scoreboard', modeT: 5, duration: 0 }, 60);
    expect(later.pose!.distance).toBeCloseTo(CAMERA.scoreboard.distance, 6);
  });

  it('finish は勝者の注視点へ寄る', () => {
    const win = { x: 8, y: 4, z: 6 };
    const end = stepRig(run(initialRig(), { ...base, targets }, 60), { ...base, targets, mode: 'finish', modeT: 2.5, duration: 2.5, finishFocus: win }).pose!;
    expect(end.distance).toBeCloseTo(CAMERA.finish.distanceTo, 6);
    expect(end.focusX).toBeCloseTo(8, 9);
  });
});

describe('cameraTargets / finishFocusPoint', () => {
  const curr = makeTestRound({}, { ids: [0, 2] });
  const moved = { ...curr, players: curr.players.map((p) => ({ ...p, x: p.x + 4, vx: 3 })) };

  it('生存者だけを、prev と curr の補間位置で返す', () => {
    const half = cameraTargets({ prev: curr, curr: moved, alpha: 0.5 });
    expect(half).toHaveLength(2);
    expect(half[0]?.x).toBeCloseTo((curr.players[0]?.x ?? 0) + 2, 9);
    expect(half[0]?.vx).toBe(3);
    const dead = { ...moved, players: moved.players.map((p, i) => (i === 0 ? { ...p, alive: false } : p)) };
    expect(cameraTargets({ prev: curr, curr: dead, alpha: 1 })).toHaveLength(1);
  });

  it('PlayerId と配列の添字を取り違えない (ids: [0, 2])', () => {
    const f = finishFocusPoint({ curr, focusIds: [2] });
    const p2 = curr.players.find((p) => p.id === 2)!;
    expect(f?.x).toBe(p2.x);
    expect(f?.y).toBeCloseTo(p2.y + 0.8, 9);
    expect(finishFocusPoint({ curr, focusIds: [1] })).toBeNull();
  });
});
