import { describe, expect, it } from 'vitest';
import { deviceKeys, joinKeys } from './deviceKeys';

describe('deviceKeys', () => {
  it('キーボード 1 は WASD、ダッシュ Q、爆ぜ E', () => {
    expect(deviceKeys('kb1')).toEqual({ move: ['W', 'A', 'S', 'D'], dash: 'Q', burst: 'E', pad: false });
  });
  it('キーボード 4 は矢印、ダッシュ . 、爆ぜ /', () => {
    expect(deviceKeys('kb4')).toEqual({ move: ['↑', '←', '↓', '→'], dash: '.', burst: '/', pad: false });
  });
  it('パッドは十字を持たず、A と B', () => {
    expect(deviceKeys('pad2')).toEqual({ move: null, dash: 'A', burst: 'B', pad: true });
  });
});

describe('joinKeys', () => {
  it('参加のキーは、各キーボードのダッシュとパッドの A', () => {
    expect(joinKeys()).toEqual(['Q', 'R', 'U', '.', { pad: 'A' }]);
  });
});
