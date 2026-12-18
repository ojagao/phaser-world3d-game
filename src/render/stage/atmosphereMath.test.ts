import { describe, expect, it } from 'vitest';
import { DAWN, FOG_NIGHT, NIGHT } from '../../config/palette';
import { atmosphereLook, fogRange, lerpColor, waterCenter } from './atmosphereMath';

describe('fogRange', () => {
  it('通常は near = max(45, d + 12)、far = near + 80', () => {
    expect(fogRange(22, 0)).toEqual({ near: 45, far: 125 });
    expect(fogRange(60, 0)).toEqual({ near: 72, far: 152 });
    expect(fogRange(20, 0).near).toBe(45);
    expect(fogRange(64, 0).near).toBe(76);
  });

  it('濃霧は near = d − 10、far = d + 28', () => {
    for (const d of [20, 22, 40, 64]) {
      expect(fogRange(d, 1)).toEqual({ near: d - 10, far: d + 28 });
    }
  });

  it('どの d でも、濃霧で距離 d の点のフォグが 20〜30%', () => {
    for (let d = 20; d <= 64; d += 2) {
      const { near, far } = fogRange(d, 1);
      const ratio = (d - near) / (far - near);
      expect(ratio).toBeGreaterThanOrEqual(0.2);
      expect(ratio).toBeLessThanOrEqual(0.3);
    }
  });

  it('dense01 は 0〜1 に収め、途中は線形に混ぜる', () => {
    expect(fogRange(40, -3)).toEqual(fogRange(40, 0));
    expect(fogRange(40, 9)).toEqual(fogRange(40, 1));
    const mid = fogRange(40, 0.5);
    expect(mid.near).toBeCloseTo((52 + 30) / 2, 9);
    expect(mid.far).toBeCloseTo((132 + 68) / 2, 9);
  });
});

describe('waterCenter', () => {
  it('カメラ位置から前方へ 250u 先を返す', () => {
    const c = waterCenter(10, -4, 0, -1);
    expect(c.x).toBeCloseTo(10, 9);
    expect(c.z).toBeCloseTo(-254, 9);
    const d = waterCenter(0, 0, 3, 4);
    expect(Math.hypot(d.x, d.z)).toBeCloseTo(250, 9);
    expect(d.x / d.z).toBeCloseTo(0.75, 9);
  });

  it('前方向の水平成分が 0 に近くても NaN にならず、250u 離れる', () => {
    for (const [fx, fz] of [[0, 0], [1e-12, -1e-12], [Number.NaN, 0]] as const) {
      const c = waterCenter(5, 7, fx, fz);
      expect(Number.isFinite(c.x)).toBe(true);
      expect(Number.isFinite(c.z)).toBe(true);
      expect(Math.hypot(c.x - 5, c.z - 7)).toBeCloseTo(250, 6);
    }
  });
});

describe('lerpColor', () => {
  it('端と中間', () => {
    expect(lerpColor(0x000000, 0xffffff, 0)).toBe(0x000000);
    expect(lerpColor(0x000000, 0xffffff, 1)).toBe(0xffffff);
    expect(lerpColor(0x102030, 0x304050, 0.5)).toBe(0x203040);
    expect(lerpColor(0x102030, 0x304050, 2)).toBe(0x304050);
  });
});

describe('atmosphereLook', () => {
  it('通常の夜は C-3 の値そのまま', () => {
    const l = atmosphereLook(0, 0);
    expect(l.ambient).toBe(NIGHT.ambient);
    expect(l.fog).toBe(NIGHT.fog);
    expect(l.dirColor).toBe(NIGHT.moonColor);
    expect(l.dirIntensity).toBeCloseTo(NIGHT.moonIntensity, 9);
    expect(l.dirX).toBeCloseTo(NIGHT.moonDir.x, 9);
  });

  it('濃霧の夜は環境光 0x161a2a、フォグ 0x1c2438、月光 0.4', () => {
    const l = atmosphereLook(1, 0);
    expect(l.ambient).toBe(FOG_NIGHT.ambient);
    expect(l.fog).toBe(FOG_NIGHT.fog);
    expect(l.dirIntensity).toBeCloseTo(FOG_NIGHT.moonIntensity, 9);
  });

  it('夜明けは朝焼けの色と太陽の向きへ寄る (濃霧でも)', () => {
    for (const dense of [0, 1]) {
      const l = atmosphereLook(dense, 1);
      expect(l.ambient).toBe(DAWN.ambient);
      expect(l.fog).toBe(DAWN.fog);
      expect(l.dirColor).toBe(DAWN.sun);
      expect(l.dirIntensity).toBeCloseTo(DAWN.sunIntensity, 9);
      expect(l.dirY).toBeCloseTo(DAWN.sunDir.y, 9);
    }
  });
});
