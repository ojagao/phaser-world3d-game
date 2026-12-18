import { describe, expect, it } from 'vitest';
import { skipKeySpecs, superKeysOf } from './superKeys';

describe('superKeysOf', () => {
  it('キーボードの枠はダッシュと爆ぜのキー 1 文字ずつ', () => {
    expect(superKeysOf(['kb1', null, null, null], 0)).toEqual(['Q', 'E']);
    expect(superKeysOf(['kb1', 'kb2', null, null], 1)).toEqual(['R', 'Y']);
  });
  it('名前に括弧が付くキーは括弧の前だけ', () => {
    expect(superKeysOf([null, null, null, 'kb4'], 3)).toEqual(['.', '/']);
  });
  it('パッドは丸いキャップ', () => {
    expect(superKeysOf(['pad0', null, null, null], 0)).toEqual([{ pad: 'A' }, { pad: 'B' }]);
  });
  it('割り当てが無い枠 (CPU) は null', () => {
    expect(superKeysOf(['kb1', null, null, null], 2)).toBeNull();
  });
});

describe('skipKeySpecs', () => {
  it('Q+E を 2 つのキーにする', () => {
    expect(skipKeySpecs('Q+E')).toEqual(['Q', 'E']);
  });
  it('. + / のように記号のキーも分ける', () => {
    expect(skipKeySpecs('.+/')).toEqual(['.', '/']);
  });
  it('空は空', () => {
    expect(skipKeySpecs('')).toEqual([]);
  });
});
