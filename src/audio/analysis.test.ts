import { describe, expect, it } from 'vitest';
import { analyze, peakOf, shortRmsMax, spectralCentroid, endSec } from './analysis';

const SR = 8000;
const sine = (hz: number, sec: number, amp = 1): Float32Array =>
  Float32Array.from({ length: Math.round(SR * sec) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));

describe('analysis', () => {
  it('peakOf は絶対値の最大', () => {
    expect(peakOf(Float32Array.from([0.1, -0.7, 0.3]))).toBeCloseTo(0.7, 6);
    expect(peakOf(new Float32Array(0))).toBe(0);
  });
  it('shortRmsMax は正弦波の RMS (振幅/√2) を返す', () => {
    expect(shortRmsMax(sine(440, 0.5, 0.5), SR, 0.05)).toBeCloseTo(0.5 / Math.SQRT2, 2);
  });
  it('shortRmsMax は短い山を拾う (全体 RMS より大きい)', () => {
    const x = new Float32Array(SR);
    x.set(sine(300, 0.05, 1), 100);
    expect(shortRmsMax(x, SR, 0.05)).toBeGreaterThan(0.6);
  });
  it('spectralCentroid は音の高さに従う', () => {
    const lo = spectralCentroid(sine(500, 0.5), SR);
    const hi = spectralCentroid(sine(2000, 0.5), SR);
    expect(lo).toBeGreaterThan(450);
    expect(lo).toBeLessThan(600);
    expect(hi).toBeGreaterThan(1900);
    expect(hi).toBeLessThan(2100);
  });
  it('spectralCentroid は無音で 0', () => {
    expect(spectralCentroid(new Float32Array(1024), SR)).toBe(0);
  });
  it('endSec は閾値を超える最後の時刻', () => {
    const x = new Float32Array(SR);
    x.set(sine(300, 0.25, 0.5), 0);
    expect(endSec(x, SR, 0.001)).toBeCloseTo(0.25, 1);
    expect(endSec(new Float32Array(SR), SR, 0.001)).toBe(0);
  });
  it('analyze は 4 つの値をまとめる', () => {
    const a = analyze(sine(1000, 0.2, 0.4), SR);
    expect(a.peak).toBeCloseTo(0.4, 2);
    expect(a.rms).toBeCloseTo(0.4 / Math.SQRT2, 2);
    expect(a.endSec).toBeGreaterThan(0.15);
    expect(a.centroidHz).toBeGreaterThan(900);
  });
});
