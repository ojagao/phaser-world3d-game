import { describe, expect, it } from 'vitest';
import { projectToNdc, type CameraPose } from '../../shared/cameraMath';
import { applyLayout, initialLayout, LAYOUT_BLEND_SEC, STAGE_LAYOUTS, stepLayout, type LayoutOffset } from './layoutShift';

const ASPECT = 16 / 9;
const DEG = Math.PI / 180;
const POSE: CameraPose = { focusX: 3, focusY: 2, focusZ: -4, yaw: 0.7, pitch: 24 * DEG, distance: 44, fov: 40 * DEG };
const run = (s: ReturnType<typeof initialLayout>, target: Parameters<typeof stepLayout>[1], sec: number) => {
  let cur = s;
  for (let i = 0; i < Math.round(sec * 60); i++) cur = stepLayout(cur, target, 1 / 60);
  return cur;
};

describe('applyLayout', () => {
  it('ずれなし (match) は姿勢を変えない', () => {
    expect(applyLayout(POSE, STAGE_LAYOUTS.match, ASPECT)).toEqual(POSE);
  });

  it('元の注視点が画面の (screenX, screenY) に来る (引いても同じ)', () => {
    const off: LayoutOffset = { screenX: 0.58, screenY: -0.4, zoom: 1.4 };
    const moved = applyLayout(POSE, off, ASPECT);
    const n = projectToNdc(moved, ASPECT, { x: POSE.focusX, y: POSE.focusY, z: POSE.focusZ });
    expect(n.x).toBeCloseTo(0.58, 6);
    expect(n.y).toBeCloseTo(-0.4, 6);
    expect(moved.distance).toBe(POSE.distance);
    expect(Math.tan(moved.fov / 2)).toBeCloseTo(Math.tan(POSE.fov / 2) * 1.4, 9);
  });

  it('入力の姿勢を書き換えない', () => {
    const copy = { ...POSE };
    applyLayout(POSE, STAGE_LAYOUTS.menu, ASPECT);
    expect(POSE).toEqual(copy);
  });
});

describe('STAGE_LAYOUTS: 文字の列を避ける', () => {
  it('menu は島の中心を画面の右 5/12 の中ほどより右へ置く (右 5/12 の左端は NDC 0.167)', () => {
    expect(STAGE_LAYOUTS.menu.screenX).toBeGreaterThan(0.45);
    expect(STAGE_LAYOUTS.menu.zoom).toBeGreaterThan(1);
  });
  it('lobby は menu より下へ、奥へ引く', () => {
    expect(STAGE_LAYOUTS.lobby.screenY).toBeLessThan(-0.3);
    expect(STAGE_LAYOUTS.lobby.zoom).toBeGreaterThan(STAGE_LAYOUTS.menu.zoom);
  });
  it('verdict と table は右へ寄せ、広く引く (表は左 9 列 = 右の 3 列は NDC 0.5 より右)', () => {
    for (const k of ['verdict', 'table'] as const) {
      expect(STAGE_LAYOUTS[k].screenX).toBeGreaterThan(0.7);
      expect(STAGE_LAYOUTS[k].zoom).toBeGreaterThan(1.3);
    }
  });
});

describe('stepLayout', () => {
  it('最初の layout は補間せず、そのまま置く', () => {
    const s = initialLayout('menu');
    expect(s.offset).toEqual(STAGE_LAYOUTS.menu);
    expect(run(s, 'menu', 1).offset).toEqual(STAGE_LAYOUTS.menu);
  });

  it('layout が変わったら LAYOUT_BLEND_SEC (0.6 秒) で新しい値へ着く', () => {
    const s = run(initialLayout('lobby'), 'match', LAYOUT_BLEND_SEC / 2);
    expect(s.offset.zoom).toBeGreaterThan(1.2);
    expect(s.offset.zoom).toBeLessThan(STAGE_LAYOUTS.lobby.zoom);
    const done = run(initialLayout('lobby'), 'match', LAYOUT_BLEND_SEC + 0.05);
    expect(done.offset).toEqual(STAGE_LAYOUTS.match);
  });

  it('途中経過は単調で、はみ出さない', () => {
    let s = initialLayout('lobby');
    let prev = s.offset.zoom;
    for (let i = 0; i < 60; i++) {
      s = stepLayout(s, 'match', 1 / 60);
      expect(s.offset.zoom).toBeLessThanOrEqual(prev + 1e-12);
      expect(s.offset.zoom).toBeGreaterThanOrEqual(1);
      prev = s.offset.zoom;
    }
  });

  it('途中で行き先が変わっても今の値から滑らかにつなぐ (跳ばない)', () => {
    const mid = run(initialLayout('menu'), 'lobby', 0.3);
    const next = stepLayout(mid, 'match', 1 / 60);
    expect(Math.abs(next.offset.zoom - mid.offset.zoom)).toBeLessThan(0.05);
    expect(Math.abs(next.offset.screenX - mid.offset.screenX)).toBeLessThan(0.05);
  });

  it('dt が 0 (ポーズ) なら動かない', () => {
    const s = run(initialLayout('menu'), 'match', 0.2);
    expect(stepLayout(s, 'match', 0).offset).toEqual(s.offset);
  });
});
