import { describe, expect, it } from 'vitest';
import { CAMERA } from '../../config/feel/camera';
import { cameraPosition, projectToNdc, type CameraPose } from '../../shared/cameraMath';
import { scriptedPose } from './cameraScript';
import { applyLayout, STAGE_LAYOUTS } from './layoutShift';
import type { StageLayout } from '../../contracts/render';
import { PILLAR_BASE_Y, PILLAR_COUNT, PILLAR_HEIGHT, PILLAR_SCALE_XZ, PILLAR_SCALE_Y, pillarPlacements } from './pillarLayout';

/** 柱の底の半径 = lathe の最大 1.2 × scale (props.ts の PILLAR_POINTS 先頭)。 */
const BASE_RADIUS = 1.2 * PILLAR_SCALE_XZ;
const PLAY: CameraPose = { focusX: 0, focusY: 2, focusZ: 0, yaw: 0, pitch: 58 * Math.PI / 180, distance: 31, fov: 40 * Math.PI / 180 };
/** 周回する 3 モードが実際に使う、画面ごとの置き場所。attract はタイトル、メニュー (menu) とロビー (lobby) の背景。 */
const ORBITS: readonly (readonly ['attract' | 'scoreboard' | 'dawn', StageLayout])[] = [
  ['attract', 'menu'], ['attract', 'lobby'], ['scoreboard', 'table'], ['dawn', 'table'],
];
const ASPECT = 16 / 9;
const orbitPose = (mode: 'attract' | 'scoreboard' | 'dawn', layout: StageLayout, deg: number): CameraPose =>
  applyLayout(scriptedPose(mode, (deg * Math.PI / 180) / CAMERA[mode].yawRate, 0, PLAY, null), STAGE_LAYOUTS[layout], ASPECT);

/** 周回する 3 モードの全周 (1° 刻み) でのカメラの水平半径の最大 (置き場所のずらしを含む)。 */
function orbitReachOf(): number {
  let reach = 0;
  for (const [mode, layout] of ORBITS) {
    for (let deg = 0; deg < 360; deg++) {
      const c = cameraPosition(orbitPose(mode, layout, deg));
      reach = Math.max(reach, Math.hypot(c.x, c.z));
    }
  }
  return Math.max(reach, CAMERA.intro.distanceFrom * Math.cos(CAMERA.intro.pitchFrom));
}
const orbitReach = orbitReachOf();

describe('pillarPlacements', () => {
  it('軌道の最大水平半径は約 72 (結果画面の置き場所で注視点を右へずらすぶん)', () => {
    expect(orbitReach).toBeGreaterThan(70);
    expect(orbitReach).toBeLessThan(75);
  });
  it('seed 1〜200 の全柱が、軌道から 5u 以上外に立つ', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const list = pillarPlacements(seed);
      expect(list).toHaveLength(PILLAR_COUNT);
      for (const p of list) {
        expect(Math.hypot(p.x, p.z) - orbitReach - BASE_RADIUS * p.scale).toBeGreaterThanOrEqual(5);
        expect(p.scale).toBeGreaterThanOrEqual(4);
        expect(p.scale).toBeLessThanOrEqual(4.6);
      }
    }
  });
  it('決定的', () => {
    expect(pillarPlacements(31)).toEqual(pillarPlacements(31));
  });
  it('周回 (menu / lobby / table の置き場所を含む) の全方位 (5° 刻み) で、根元が画面内なら頂上も画面内', () => {
    const aspect = 16 / 9;
    const inside = (n: { x: number; y: number; depth: number }): boolean => n.depth > 0 && Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1;
    let seen = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const p of pillarPlacements(seed)) {
        const top = { x: p.x, y: PILLAR_BASE_Y + PILLAR_HEIGHT * p.scale * PILLAR_SCALE_Y, z: p.z };
        for (const [mode, layout] of ORBITS) {
          for (let deg = 0; deg < 360; deg += 5) {
            const pose = orbitPose(mode, layout, deg);
            const base = projectToNdc(pose, aspect, { x: p.x, y: PILLAR_BASE_Y, z: p.z });
            if (!inside(base)) continue;
            seen++;
            const t = projectToNdc(pose, aspect, top);
            // 横は柱の中心線が縁をまたぐだけなので見ない。頂上が画面の上の外へ出ないことを見る。
            expect(t.depth).toBeGreaterThan(0);
            expect(t.y).toBeLessThanOrEqual(1);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('頂上は 9〜10.8u', () => {
    for (let seed = 1; seed <= 200; seed++) {
      for (const p of pillarPlacements(seed)) {
        const top = PILLAR_BASE_Y + PILLAR_HEIGHT * p.scale * PILLAR_SCALE_Y;
        expect(top).toBeGreaterThanOrEqual(9);
        expect(top).toBeLessThanOrEqual(10.8);
      }
    }
  });
});
