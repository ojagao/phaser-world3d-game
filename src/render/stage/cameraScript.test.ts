import { describe, expect, it } from 'vitest';
import { CAMERA } from '../../config/feel/camera';
import type { CameraPose } from '../../shared/cameraMath';
import { projectToNdc } from '../../shared/cameraMath';
import { blendPose, scriptedPose, smoothPose } from './cameraScript';

const DEG = Math.PI / 180;
const PLAY: CameraPose = { focusX: 3, focusY: 2, focusZ: -4, yaw: 0, pitch: 58 * DEG, distance: 31, fov: 40 * DEG };
const WINNER = { x: 8, y: 4, z: 6 };

describe('scriptedPose: attract / scoreboard / dawn', () => {
  it.each([
    ['attract', CAMERA.attract.pitch, CAMERA.attract.distance, CAMERA.attract.yawRate],
    ['scoreboard', CAMERA.scoreboard.pitch, CAMERA.scoreboard.distance, CAMERA.scoreboard.yawRate],
    ['dawn', CAMERA.dawn.pitch, CAMERA.dawn.distance, CAMERA.dawn.yawRate],
  ] as const)('%s は俯角・距離が固定で、ヨーが毎秒 yawRate で周回する', (mode, pitch, distance, yawRate) => {
    const a = scriptedPose(mode, 0, 0, PLAY, null);
    const b = scriptedPose(mode, 10, 0, PLAY, null);
    expect(a.pitch).toBeCloseTo(pitch, 9);
    expect(a.distance).toBe(distance);
    expect(a.yaw).toBeCloseTo(0, 9);
    expect(b.yaw).toBeCloseTo(yawRate * 10, 9);
    expect(b.distance).toBe(distance);
  });

  it('24° / 44、30° / 48、18° / 54 (A-6 の表)', () => {
    expect(scriptedPose('attract', 0, 0, PLAY, null).pitch).toBeCloseTo(24 * DEG, 9);
    expect(scriptedPose('attract', 0, 0, PLAY, null).distance).toBe(44);
    expect(scriptedPose('scoreboard', 0, 0, PLAY, null).pitch).toBeCloseTo(30 * DEG, 9);
    expect(scriptedPose('scoreboard', 0, 0, PLAY, null).distance).toBe(48);
    expect(scriptedPose('dawn', 0, 0, PLAY, null).pitch).toBeCloseTo(18 * DEG, 9);
    expect(scriptedPose('dawn', 0, 0, PLAY, null).distance).toBe(54);
  });

  it('注視点は島の中心付近で、focus を渡しても変わらない', () => {
    const a = scriptedPose('attract', 3, 0, PLAY, null);
    expect(Math.hypot(a.focusX, a.focusZ)).toBeLessThan(1);
    expect(scriptedPose('attract', 3, 0, PLAY, WINNER)).toEqual(a);
  });
});

describe('scriptedPose: 周回するモードは島の中心を向く', () => {
  it('attract / scoreboard / dawn はどの時刻でも島の中心が画面の中央 (ずらしは layoutShift の仕事)', () => {
    for (let t = 0; t < 160; t += 7) {
      for (const mode of ['attract', 'scoreboard', 'dawn'] as const) {
        const n = projectToNdc(scriptedPose(mode, t, 0, PLAY, null), 16 / 9, { x: 0, y: 2, z: 0 });
        expect(Math.abs(n.x)).toBeLessThan(1e-9);
      }
    }
  });
});

describe('scriptedPose: play', () => {
  it('playPose をそのまま返す', () => {
    expect(scriptedPose('play', 5, 0, PLAY, null)).toEqual(PLAY);
  });
});

describe('scriptedPose: intro', () => {
  it('始まりは 俯角22° / 距離50 / ヨー+110°', () => {
    const p = scriptedPose('intro', 0, 2.6, PLAY, null);
    expect(p.pitch).toBeCloseTo(22 * DEG, 9);
    expect(p.distance).toBeCloseTo(50, 9);
    expect(p.yaw).toBeCloseTo(110 * DEG, 9);
    expect(p.focusX).toBe(PLAY.focusX);
  });

  it('終わり (t = duration) は playPose に一致', () => {
    const p = scriptedPose('intro', 2.6, 2.6, PLAY, null);
    expect(p.pitch).toBeCloseTo(PLAY.pitch, 9);
    expect(p.distance).toBeCloseTo(PLAY.distance, 9);
    expect(p.yaw).toBeCloseTo(PLAY.yaw, 9);
    expect(p.focusX).toBeCloseTo(PLAY.focusX, 9);
    expect(p.fov).toBe(PLAY.fov);
  });

  it('duration を 0.5 にしても始まりと終わりは同じ値', () => {
    expect(scriptedPose('intro', 0, 0.5, PLAY, null)).toEqual(scriptedPose('intro', 0, 2.6, PLAY, null));
    const end = scriptedPose('intro', 0.5, 0.5, PLAY, null);
    expect(end.distance).toBeCloseTo(PLAY.distance, 9);
    expect(end.yaw).toBeCloseTo(0, 9);
  });

  it('t が duration を超えても終わりの姿勢のまま。duration が 0 以下でも終わりの姿勢', () => {
    expect(scriptedPose('intro', 99, 2.6, PLAY, null).distance).toBeCloseTo(PLAY.distance, 9);
    for (const d of [0, -1]) expect(scriptedPose('intro', 0, d, PLAY, null).distance).toBeCloseTo(PLAY.distance, 9);
  });

  it('途中は単調に近づく (easeInOutCubic)', () => {
    const mid = scriptedPose('intro', 1.3, 2.6, PLAY, null);
    expect(mid.distance).toBeCloseTo((50 + PLAY.distance) / 2, 6);
    expect(mid.yaw).toBeCloseTo(55 * DEG, 6);
  });
});

describe('scriptedPose: finish', () => {
  it('始まりは playPose。終わりは 俯角38° / 距離14 / ヨー+25° で勝者へ', () => {
    const start = scriptedPose('finish', 0, 2.5, PLAY, WINNER);
    expect(start.pitch).toBeCloseTo(PLAY.pitch, 9);
    expect(start.distance).toBeCloseTo(PLAY.distance, 9);
    expect(start.focusX).toBeCloseTo(PLAY.focusX, 9);
    const end = scriptedPose('finish', 2.5, 2.5, PLAY, WINNER);
    expect(end.pitch).toBeCloseTo(38 * DEG, 9);
    expect(end.distance).toBeCloseTo(14, 9);
    expect(end.yaw).toBeCloseTo(25 * DEG, 9);
    expect([end.focusX, end.focusY, end.focusZ]).toEqual([WINNER.x, WINNER.y, WINNER.z]);
  });

  it('勝者がいなければ注視点は動かさずに寄る', () => {
    const end = scriptedPose('finish', 2.5, 2.5, PLAY, null);
    expect(end.focusX).toBe(PLAY.focusX);
    expect(end.distance).toBeCloseTo(14, 9);
  });

  it('duration 0.5 でも始まりと終わりは同じ値。duration 0 以下は終わりの姿勢', () => {
    expect(scriptedPose('finish', 0, 0.5, PLAY, WINNER)).toEqual(scriptedPose('finish', 0, 2.5, PLAY, WINNER));
    expect(scriptedPose('finish', 0.5, 0.5, PLAY, WINNER)).toEqual(scriptedPose('finish', 2.5, 2.5, PLAY, WINNER));
    expect(scriptedPose('finish', 0, 0, PLAY, WINNER).distance).toBeCloseTo(14, 9);
  });
});

describe('smoothPose', () => {
  const near: CameraPose = { ...PLAY, distance: 30 };
  it('遠ざかる (引く) 方が近づく (寄る) より速い', () => {
    const out = smoothPose(near, { ...near, distance: 40 }, 0.1);
    const inn = smoothPose(near, { ...near, distance: 20 }, 0.1);
    expect(out.distance - 30).toBeGreaterThan(30 - inn.distance);
    expect(out.distance - 30).toBeCloseTo(10 * (1 - Math.exp(-8 * 0.1)), 9);
    expect(30 - inn.distance).toBeCloseTo(10 * (1 - Math.exp(-1.2 * 0.1)), 9);
  });

  it('注視点は rate 6 で追従し、角度と fov は目標へ即座に', () => {
    const out = smoothPose(near, { ...near, focusX: 13, yaw: 0.3, fov: 0.5 }, 0.1);
    expect(out.focusX - near.focusX).toBeCloseTo(10 * (1 - Math.exp(-6 * 0.1)), 9);
    expect(out.yaw).toBe(0.3);
    expect(out.fov).toBe(0.5);
  });

  it('dt 0 では動かない。目標に等しければ変わらない', () => {
    expect(smoothPose(near, { ...near, distance: 50 }, 0)).toEqual(near);
    expect(smoothPose(near, near, 0.5)).toEqual(near);
  });
});

describe('blendPose', () => {
  it('k = 0 で a、k = 1 で b。ヨーは短い回りで補間', () => {
    const a: CameraPose = { ...PLAY, yaw: 3.0 };
    const b: CameraPose = { ...PLAY, yaw: -3.0, distance: 50 };
    expect(blendPose(a, b, 0)).toEqual(a);
    const end = blendPose(a, b, 1);
    expect(end.distance).toBe(50);
    expect(Math.cos(end.yaw)).toBeCloseTo(Math.cos(-3.0), 9);
    const mid = blendPose(a, b, 0.5);
    expect(Math.abs(Math.abs(mid.yaw) - Math.PI)).toBeLessThan(0.3);
  });
});
