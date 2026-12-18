import { describe, expect, it } from 'vitest';
import { parseUrlParams } from './urlParams';

describe('parseUrlParams', () => {
  it('空なら既定値', () => {
    expect(parseUrlParams('')).toEqual({ probe: false, sandbox: null, e2e: false, seed: null, debug: false, quality: null, scale: null, fullIntro: false });
  });

  it('正しい値を読む', () => {
    const p = parseUrlParams('?probe=1&sandbox=ui-stage&e2e=1&seed=42&debug=1&quality=high');
    expect(p).toEqual({ probe: true, sandbox: 'ui-stage', e2e: true, seed: 42, debug: true, quality: 'high', scale: null, fullIntro: false });
  });

  it('intro=full だけ fullIntro が true', () => {
    expect(parseUrlParams('?intro=full').fullIntro).toBe(true);
    expect(parseUrlParams('?intro=1').fullIntro).toBe(false);
  });

  it('scale は 1〜2 だけ通る', () => {
    expect(parseUrlParams('?scale=1.5').scale).toBe(1.5);
    expect(parseUrlParams('?scale=2').scale).toBe(2);
    for (const bad of ['0.5', '3', 'x', '1.555', '-1']) expect(parseUrlParams(`?scale=${bad}`).scale).toBeNull();
  });

  it('? なしでも読める', () => {
    expect(parseUrlParams('e2e=1').e2e).toBe(true);
  });

  it('不正な真偽値は false', () => {
    const p = parseUrlParams('?probe=true&e2e=2&debug=yes');
    expect(p.probe).toBe(false);
    expect(p.e2e).toBe(false);
    expect(p.debug).toBe(false);
  });

  it('seed: 範囲外・小数・負・文字は null、境界は通る', () => {
    expect(parseUrlParams('?seed=0').seed).toBe(0);
    expect(parseUrlParams('?seed=2147483648').seed).toBe(2147483648);
    expect(parseUrlParams('?seed=2147483649').seed).toBeNull();
    expect(parseUrlParams('?seed=-1').seed).toBeNull();
    expect(parseUrlParams('?seed=1.5').seed).toBeNull();
    expect(parseUrlParams('?seed=abc').seed).toBeNull();
    expect(parseUrlParams('?seed=').seed).toBeNull();
    expect(parseUrlParams('?seed=1e3').seed).toBeNull();
  });

  it('sandbox: 英小文字とハイフンだけ', () => {
    expect(parseUrlParams('?sandbox=render-stage').sandbox).toBe('render-stage');
    expect(parseUrlParams('?sandbox=Stage').sandbox).toBeNull();
    expect(parseUrlParams('?sandbox=a_b').sandbox).toBeNull();
    expect(parseUrlParams('?sandbox=../x').sandbox).toBeNull();
    expect(parseUrlParams('?sandbox=ui2').sandbox).toBeNull();
    expect(parseUrlParams('?sandbox=').sandbox).toBeNull();
  });

  it('quality: high / mid / low 以外は null', () => {
    expect(parseUrlParams('?quality=mid').quality).toBe('mid');
    expect(parseUrlParams('?quality=low').quality).toBe('low');
    expect(parseUrlParams('?quality=ultra').quality).toBeNull();
    expect(parseUrlParams('?quality=auto').quality).toBeNull();
  });
});
