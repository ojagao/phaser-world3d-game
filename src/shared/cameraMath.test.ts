import { describe, expect, it } from 'vitest';
import { CAMERA } from '../config/feel/camera';
import { VIEW_H, VIEW_W, WORLD_H, WORLD_W } from '../config/world';
import {
  cameraPosition, desiredPlayPose, fitPlayCamera, framingPoints, projectToNdc, textureToScreen,
  type CameraPose, type CameraTarget,
} from './cameraMath';
import { nextFloat, seedRng } from './rng';
import type { Vec3 } from '../sim/types';

const cfg = CAMERA.play;
const DEG = Math.PI / 180;

function poseAt(focus: Vec3, distance: number): CameraPose {
  return { focusX: focus.x, focusY: focus.y, focusZ: focus.z, yaw: 0, pitch: cfg.pitch, distance, fov: cfg.fov };
}

function target(x: number, z: number, vx = 0, vz = 0, y = 2): CameraTarget {
  return { x, y, z, vx, vz };
}

describe('cameraPosition', () => {
  it('yaw 0 ではカメラは注視点の +z 側・上にある', () => {
    const p = cameraPosition({ focusX: 1, focusY: 2, focusZ: 3, yaw: 0, pitch: 58 * DEG, distance: 20, fov: cfg.fov });
    expect(p.x).toBeCloseTo(1, 10);
    expect(p.y).toBeGreaterThan(2);
    expect(p.z).toBeGreaterThan(3);
  });

  it('pitch と distance の関係: 高さ = d sinθ、水平 = d cosθ', () => {
    const pose: CameraPose = { focusX: 0, focusY: 0, focusZ: 0, yaw: 0.7, pitch: 0.9, distance: 30, fov: cfg.fov };
    const p = cameraPosition(pose);
    expect(p.y).toBeCloseTo(30 * Math.sin(0.9), 10);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(30 * Math.cos(0.9), 10);
    expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(30, 10);
    // yaw で +x 側へ回る
    expect(p.x).toBeCloseTo(30 * Math.sin(0.7) * Math.cos(0.9), 10);
  });
});

describe('projectToNdc', () => {
  const pose = poseAt({ x: 3, y: 1, z: -2 }, 35);

  it('注視点は (0, 0)、depth = distance', () => {
    const r = projectToNdc(pose, 16 / 9, { x: 3, y: 1, z: -2 });
    expect(r.x).toBeCloseTo(0, 10);
    expect(r.y).toBeCloseTo(0, 10);
    expect(r.depth).toBeCloseTo(35, 10);
  });

  it('右 (+x) は画面右、上 (+y) は画面上', () => {
    expect(projectToNdc(pose, 16 / 9, { x: 6, y: 1, z: -2 }).x).toBeGreaterThan(0);
    expect(projectToNdc(pose, 16 / 9, { x: 3, y: 4, z: -2 }).y).toBeGreaterThan(0);
    // 奥 (−z) は画面上
    expect(projectToNdc(pose, 16 / 9, { x: 3, y: 1, z: -8 }).y).toBeGreaterThan(0);
  });

  it('画角の縁: 注視点の距離で tan(fov/2) 離れた点が y = 1', () => {
    // 注視点から上方向 (カメラの up) へ distance × tan(fov/2) 動いた点
    const d = 35 * Math.tan(cfg.fov / 2);
    const up = { x: 0, y: Math.cos(cfg.pitch), z: -Math.sin(cfg.pitch) };
    const p = { x: 3 + up.x * d, y: 1 + up.y * d, z: -2 + up.z * d };
    expect(projectToNdc(pose, 16 / 9, p).y).toBeCloseTo(1, 8);
    expect(projectToNdc(pose, 16 / 9, p).x).toBeCloseTo(0, 8);
  });

  it('カメラの後ろは depth ≤ 0', () => {
    const cam = cameraPosition(pose);
    const behind = { x: cam.x, y: cam.y + 5, z: cam.z + 5 };
    expect(projectToNdc(pose, 16 / 9, behind).depth).toBeLessThanOrEqual(0);
    expect(projectToNdc(pose, 16 / 9, cam).depth).toBeCloseTo(0, 8);
  });
});

describe('framingPoints', () => {
  it('1人につき 足元・頭上・先読み の3点', () => {
    const pts = framingPoints([target(1, 2, 0, 0, 3)], cfg);
    expect(pts).toHaveLength(3);
    expect(pts[0]).toEqual({ x: 1, y: 3, z: 2 });
    expect(pts[1]).toEqual({ x: 1, y: 3 + cfg.headRoom, z: 2 });
    expect(pts[2]).toEqual({ x: 1, y: 3, z: 2 });
  });

  it('先読みは速度 × 0.3 秒、最大 2u', () => {
    const slow = framingPoints([target(0, 0, 3, 0)], cfg)[2]!;
    expect(slow.x).toBeCloseTo(0.9, 10);
    const fast = framingPoints([target(0, 0, 30, 40)], cfg)[2]!;
    expect(Math.hypot(fast.x, fast.z)).toBeCloseTo(cfg.leadMax, 10);
    expect(fast.x / fast.z).toBeCloseTo(30 / 40, 10);
  });
});

describe('fitPlayCamera', () => {
  it('points が空なら null', () => {
    expect(fitPlayCamera([], 0.84, 0.62, 1, cfg)).toBeNull();
  });

  it('上側の余白を広げると、縦に並ぶ点ではカメラが遠くなり、上端は marginTop に、下端は −margin に当たる', () => {
    const pts: Vec3[] = [{ x: 0, y: 0, z: -12 }, { x: 0, y: 0, z: 12 }];
    const sym = fitPlayCamera(pts, 0.84, 0.84, 1, cfg)!;
    const top = fitPlayCamera(pts, 0.84, 0.62, 1, cfg)!;
    expect(top.distance).toBeGreaterThan(sym.distance);
    const ys = pts.map((p) => projectToNdc(poseAt(top.focus, top.distance), cfg.aspect, p).y);
    expect(Math.max(...ys)).toBeCloseTo(0.62, 6);
    expect(Math.min(...ys)).toBeCloseTo(-0.84, 6);
  });

  it('ランダムな点の集合 20通りで、全点が内側 margin に入り、1点は縁にある (最小距離)', () => {
    let s = seedRng(2024);
    const rnd = (lo: number, hi: number): number => {
      const [v, n] = nextFloat(s);
      s = n;
      return lo + v * (hi - lo);
    };
    for (let k = 0; k < 20; k++) {
      const count = 2 + Math.floor(rnd(0, 10));
      const pts: Vec3[] = Array.from({ length: count }, () => ({ x: rnd(-20, 20), y: rnd(0, 9), z: rnd(-20, 20) }));
      const margin = k % 2 === 0 ? 0.84 : 0.75;
      const marginTop = k % 2 === 0 ? cfg.marginTopOut : cfg.marginTopIn;
      const fit = fitPlayCamera(pts, margin, marginTop, 1.5, cfg);
      expect(fit).not.toBeNull();
      const pose = poseAt(fit!.focus, fit!.distance);
      const ndc = pts.map((p) => projectToNdc(pose, cfg.aspect, p));
      let maxEdge = 0;
      for (const n of ndc) {
        expect(n.depth).toBeGreaterThan(0);
        expect(Math.abs(n.x)).toBeLessThanOrEqual(margin + 1e-3);
        expect(n.y).toBeLessThanOrEqual(marginTop + 1e-3);
        expect(n.y).toBeGreaterThanOrEqual(-margin - 1e-3);
        maxEdge = Math.max(maxEdge, Math.abs(n.x) / margin, n.y / marginTop, -n.y / margin);
      }
      expect(maxEdge).toBeGreaterThanOrEqual(1 - 0.03);
      expect(fit!.focus.y).toBeCloseTo(1.5, 8);
    }
  });

  it('マージンが大きいほどカメラは近い', () => {
    const pts: Vec3[] = [{ x: -10, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }];
    const near = fitPlayCamera(pts, 0.84, 0.62, 1, cfg)!;
    const far = fitPlayCamera(pts, 0.75, 0.55, 1, cfg)!;
    expect(far.distance).toBeGreaterThan(near.distance);
  });
});

describe('desiredPlayPose', () => {
  it('targets が空なら null', () => {
    expect(desiredPlayPose([], 30, cfg)).toBeNull();
  });

  it('1人なら距離 20 (下限)、yaw 0、pitch と fov は設定どおり', () => {
    const pose = desiredPlayPose([target(0, 0)], 40, cfg)!;
    expect(pose.distance).toBeCloseTo(20, 10);
    expect(pose.yaw).toBe(0);
    expect(pose.pitch).toBeCloseTo(58 * DEG, 10);
    expect(pose.fov).toBeCloseTo(40 * DEG, 10);
  });

  it('広がるほど遠く、上限 64', () => {
    const dist = (half: number): number => desiredPlayPose([target(-half, 0), target(half, 0)], 64, cfg)!.distance;
    const d = [4, 12, 20, 28].map(dist);
    for (let i = 1; i < d.length; i++) expect(d[i]!).toBeGreaterThanOrEqual(d[i - 1]!);
    expect(d[3]!).toBeGreaterThan(20);
    expect(dist(200)).toBeCloseTo(64, 10);
  });

  const lopsided = [target(0, 24), target(-3, -5), target(0, -5), target(3, -5)];

  function ndcOf(pose: CameraPose, targets: readonly CameraTarget[]): { readonly x: number; readonly y: number }[] {
    return framingPoints(targets, cfg).map((p) => projectToNdc(pose, cfg.aspect, p));
  }

  it('z = +24 に1人、z = −5 に3人でも、全員が内側 (下と左右 84%、上 62%) に入る (今の距離が近い / 遠い / 中間)', () => {
    const pts = framingPoints(lopsided, cfg);
    const d84 = fitPlayCamera(pts, cfg.marginOut, cfg.marginTopOut, 2.8, cfg)!.distance;
    const d75 = fitPlayCamera(pts, cfg.marginIn, cfg.marginTopIn, 2.8, cfg)!.distance;
    expect(d75).toBeGreaterThan(d84);
    for (const current of [20, (d84 + d75) / 2, 64]) {
      const pose = desiredPlayPose(lopsided, current, cfg)!;
      for (const n of ndcOf(pose, lopsided)) {
        expect(Math.abs(n.x)).toBeLessThanOrEqual(cfg.marginOut + 1e-3);
        expect(n.y).toBeLessThanOrEqual(cfg.marginTopOut + 1e-3);
        expect(n.y).toBeGreaterThanOrEqual(-cfg.marginOut - 1e-3);
      }
    }
  });

  it('ヒステリシス: d84〜d75 の間なら変えない。遠ければ d75、近ければ d84', () => {
    const pts = framingPoints(lopsided, cfg);
    const focusY = lopsided.reduce((a, t) => a + t.y, 0) / lopsided.length + cfg.focusLift;
    const d84 = fitPlayCamera(pts, cfg.marginOut, cfg.marginTopOut, focusY, cfg)!.distance;
    const d75 = fitPlayCamera(pts, cfg.marginIn, cfg.marginTopIn, focusY, cfg)!.distance;
    const mid = (d84 + d75) / 2;
    expect(desiredPlayPose(lopsided, mid, cfg)!.distance).toBeCloseTo(mid, 6);
    expect(desiredPlayPose(lopsided, d75 + 5, cfg)!.distance).toBeCloseTo(d75, 6);
    expect(desiredPlayPose(lopsided, d84 - 3, cfg)!.distance).toBeCloseTo(d84, 6);
  });

  it('先読みは最大 2u (速度が大きくても枠の計算に使う先読みは 2u まで)', () => {
    const fast = framingPoints([target(0, 0, 100, 0)], cfg)[2]!;
    expect(fast.x).toBeCloseTo(2, 10);
  });
});

describe('textureToScreen', () => {
  const cases: readonly [string, number][] = [['1.0', 1], ['1.5', 1.5], ['0.75', 0.75]];

  it.each(cases)('描画倍率 %s: 中心とコーナー', (_label, scale) => {
    const texW = WORLD_W * scale;
    const texH = WORLD_H * scale;
    const worldX = VIEW_W / 2;
    const worldY = VIEW_H / 2;
    const c = textureToScreen(texW / 2, texH / 2, worldX, worldY, WORLD_W, WORLD_H, texW, texH);
    expect(c.x).toBeCloseTo(640, 8);
    expect(c.y).toBeCloseTo(360, 8);
    const tl = textureToScreen(0, 0, worldX, worldY, WORLD_W, WORLD_H, texW, texH);
    expect(tl.x).toBeCloseTo(640 - WORLD_W / 2, 8);
    expect(tl.y).toBeCloseTo(360 - WORLD_H / 2, 8);
    const br = textureToScreen(texW, texH, worldX, worldY, WORLD_W, WORLD_H, texW, texH);
    expect(br.x).toBeCloseTo(640 + WORLD_W / 2, 8);
    expect(br.y).toBeCloseTo(360 + WORLD_H / 2, 8);
  });

  it.each(cases)('描画倍率 %s: 揺れのずれ (World3D の位置が動く) が加わる', (_label, scale) => {
    const texW = WORLD_W * scale;
    const texH = WORLD_H * scale;
    const px = 200 * scale;
    const py = 100 * scale;
    const still = textureToScreen(px, py, 640, 360, WORLD_W, WORLD_H, texW, texH);
    const shaken = textureToScreen(px, py, 640 + 7, 360 - 4, WORLD_W, WORLD_H, texW, texH);
    expect(shaken.x - still.x).toBeCloseTo(7, 8);
    expect(shaken.y - still.y).toBeCloseTo(-4, 8);
    // 表示上のピクセル 200, 100 (倍率に依らず同じ位置)
    expect(still.x).toBeCloseTo(640 - WORLD_W / 2 + 200, 8);
    expect(still.y).toBeCloseTo(360 - WORLD_H / 2 + 100, 8);
  });
});
