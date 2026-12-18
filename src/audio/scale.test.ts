import { describe, expect, it } from 'vitest';
import { IN_SCALE, YO_SCALE, scaleFreq } from './scale';

describe('scale', () => {
  it('音階の定義', () => {
    expect(YO_SCALE).toEqual([0, 2, 5, 7, 9]);
    expect(IN_SCALE).toEqual([0, 1, 5, 7, 8]);
  });
  it('度数0は根音そのもの', () => {
    expect(scaleFreq(293.66, YO_SCALE, 0)).toBeCloseTo(293.66, 6);
  });
  it('音階の長さ分上がるとオクターブ上', () => {
    expect(scaleFreq(220, YO_SCALE, 5)).toBeCloseTo(440, 6);
    expect(scaleFreq(220, YO_SCALE, 10)).toBeCloseTo(880, 6);
  });
  it('度数ごとの半音', () => {
    expect(scaleFreq(220, YO_SCALE, 2)).toBeCloseTo(220 * 2 ** (5 / 12), 6);
    expect(scaleFreq(220, IN_SCALE, 1)).toBeCloseTo(220 * 2 ** (1 / 12), 6);
  });
  it('負の度数はオクターブ下へ折り返す', () => {
    expect(scaleFreq(220, YO_SCALE, -5)).toBeCloseTo(110, 6);
    expect(scaleFreq(220, YO_SCALE, -1)).toBeCloseTo(220 * 2 ** ((9 - 12) / 12), 6);
  });
});
