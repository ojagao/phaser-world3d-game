import { describe, expect, it } from 'vitest';
import { UI_SLICE as TEX_SLICE, UI_TEX as TEX_KEYS } from '../../textures/uiKeys';
import { UI_SLICE, UI_TEX } from './textureKeys';

describe('textureKeys (ui と textures で同じ値を持つ)', () => {
  it('キーと切れ目が一致する', () => {
    expect(UI_TEX).toEqual(TEX_KEYS);
    expect(UI_SLICE).toEqual(TEX_SLICE);
  });
  it('キーは重複しない', () => {
    const values = Object.values(UI_TEX);
    expect(new Set(values).size).toBe(values.length);
  });
  it('札、パネル、チップ、吊り提灯のテクスチャは持たない (カードで囲まない)', () => {
    for (const v of Object.values(UI_TEX)) expect(v).not.toMatch(/washi|ink|tanzaku|chip|chochin|panel|card/);
  });
});
