import { describe, expect, it } from 'vitest';
import { CORNER_PEAK, MENU_FADE_LEFT, cornerAlpha, menuFadeAlpha } from './uiShadeMath';

describe('menuFadeAlpha (メニューの横のグラデーション)', () => {
  it('左端 88%、右端 0%', () => {
    expect(menuFadeAlpha(0)).toBeCloseTo(MENU_FADE_LEFT, 5);
    expect(MENU_FADE_LEFT).toBe(0.88);
    expect(menuFadeAlpha(1)).toBe(0);
  });
  it('右へ向けて増えない', () => {
    let prev = 1;
    for (let i = 0; i <= 100; i++) {
      const a = menuFadeAlpha(i / 100);
      expect(a).toBeLessThanOrEqual(prev + 1e-9);
      prev = a;
    }
  });
  it('文字を置く左 55% は 5 割以上の濃さを保つ', () => {
    expect(menuFadeAlpha(0.55)).toBeGreaterThan(0.5);
  });
  it('範囲の外は端の値', () => {
    expect(menuFadeAlpha(-1)).toBeCloseTo(MENU_FADE_LEFT, 5);
    expect(menuFadeAlpha(2)).toBe(0);
  });
});

describe('cornerAlpha (HUD の四隅)', () => {
  it('隅が最も濃く、遠ざかると 0 になる', () => {
    expect(cornerAlpha(0)).toBeCloseTo(CORNER_PEAK, 5);
    expect(cornerAlpha(0.5)).toBeLessThan(cornerAlpha(0.1));
    expect(cornerAlpha(1)).toBe(0);
    expect(cornerAlpha(3)).toBe(0);
  });
});
