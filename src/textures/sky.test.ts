import { describe, expect, it } from 'vitest';
import { DAWN, FOG_NIGHT, NIGHT } from '../config/palette';
import { moonUv, SKY_SPECS } from './sky';

describe('SKY_SPECS', () => {
  it('地平線の色 = そのときのフォグの色 (C-3)', () => {
    expect(SKY_SPECS.night.horizon).toBe(NIGHT.fog);
    expect(SKY_SPECS.fog.horizon).toBe(FOG_NIGHT.fog);
    expect(SKY_SPECS.dawn.horizon).toBe(DAWN.fog);
  });
  it('天頂の色とサイズは C-5 のとおり', () => {
    expect(SKY_SPECS.night).toMatchObject({ w: 2048, h: 1024, zenith: 0x050814 });
    expect(SKY_SPECS.fog).toMatchObject({ w: 1024, h: 512, zenith: 0x0a0e1a });
    expect(SKY_SPECS.dawn).toMatchObject({ w: 1024, h: 512, zenith: 0x3a4a7a });
  });
});

describe('moonUv', () => {
  it('月光の向きの逆 (0.5, 0.62, -0.6) から u, v を求める', () => {
    const { u, v } = moonUv(NIGHT.moonDir);
    expect(u).toBeCloseTo(0.5 + Math.atan2(0.5, 0.6) / (2 * Math.PI), 6);
    expect(v).toBeCloseTo(0.5 - Math.atan2(0.62, Math.hypot(0.5, 0.6)) / Math.PI, 6);
    expect(u).toBeGreaterThan(0.5);   // 右寄り
    expect(v).toBeLessThan(0.5);      // 地平線より上
  });
});
