import { describe, expect, it } from 'vitest';
import { RIBBON_SIDES, ribbonSegments } from './ringRibbon';

describe('ribbonSegments (地形に沿う輪)', () => {
  it('平らな地面では全部水平で、弦の長さが同じ', () => {
    const s = ribbonSegments(2, 3, 5, () => 1, 0.05);
    expect(s).toHaveLength(RIBBON_SIDES);
    for (const seg of s) {
      expect(seg.y).toBeCloseTo(1.05, 9);
      expect(seg.rotZ).toBeCloseTo(0, 9);
      expect(seg.length).toBeCloseTo(2 * 5 * Math.sin(Math.PI / RIBBON_SIDES), 9);
    }
  });
  it('斜面では板の高さが地面を追い、埋まらない (中点の高さ ≥ 両端の地面高の平均)', () => {
    const ground = (x: number): number => 0.8 * x; // 傾き 0.8 の斜面
    for (const seg of ribbonSegments(0, 0, 6, ground, 0.05)) {
      expect(seg.y).toBeCloseTo(0.8 * seg.x + 0.05, 1);
      expect(seg.y).toBeGreaterThanOrEqual(0.8 * seg.x);
    }
  });
  it('斜面の登り側と下り側で傾きの符号が逆になる', () => {
    const s = ribbonSegments(0, 0, 6, (x) => x, 0);
    const maxZ = Math.max(...s.map((g) => g.rotZ));
    const minZ = Math.min(...s.map((g) => g.rotZ));
    expect(maxZ).toBeGreaterThan(0.3);
    expect(minZ).toBeLessThan(-0.3);
  });
  it('rotY / rotZ から作った接線が実際の隣り合う点を結ぶ向きと一致する', () => {
    const ground = (x: number, z: number): number => 0.3 * x - 0.2 * z;
    const segs = ribbonSegments(1, 1, 4, ground, 0);
    const seg = segs[5]!;
    const tx = seg.length * Math.cos(seg.rotZ) * Math.cos(seg.rotY);
    const ty = seg.length * Math.sin(seg.rotZ);
    const tz = -seg.length * Math.cos(seg.rotZ) * Math.sin(seg.rotY);
    const a0 = (5 / RIBBON_SIDES) * Math.PI * 2, a1 = (6 / RIBBON_SIDES) * Math.PI * 2;
    const p0 = [1 + 4 * Math.cos(a0), 1 + 4 * Math.sin(a0)] as const;
    const p1 = [1 + 4 * Math.cos(a1), 1 + 4 * Math.sin(a1)] as const;
    expect(tx).toBeCloseTo(p1[0] - p0[0], 9);
    expect(tz).toBeCloseTo(p1[1] - p0[1], 9);
    expect(ty).toBeCloseTo(ground(p1[0], p1[1]) - ground(p0[0], p0[1]), 9);
  });
});
