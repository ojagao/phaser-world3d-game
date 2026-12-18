import { describe, expect, it } from 'vitest';
import { isRotatedGlyph, layoutVertical } from './verticalLayout';

describe('layoutVertical', () => {
  it('1 文字ずつ縦に並べる (x は同じ、y は増える)', () => {
    const l = layoutVertical('ふたご', 40);
    expect(l.glyphs.map((g) => g.ch)).toEqual(['ふ', 'た', 'ご']);
    expect(new Set(l.glyphs.map((g) => g.cx)).size).toBe(1);
    expect(l.glyphs[1]!.cy).toBeGreaterThan(l.glyphs[0]!.cy);
    expect(l.w).toBe(40);
    expect(l.h).toBeCloseTo(40 * 1.08 * 2 + 40, 5);
  });
  it('長音は回して縦棒にする。普通の字は回さない', () => {
    const l = layoutVertical('ミチシオー', 40);
    expect(l.glyphs.map((g) => g.rotate)).toEqual([false, false, false, false, true]);
    expect(isRotatedGlyph('ー')).toBe(true);
    expect(isRotatedGlyph('潮')).toBe(false);
  });
  it('改行で次の列へ。最初の列が右端', () => {
    const l = layoutVertical('あい\nうえ', 40);
    const a = l.glyphs.find((g) => g.ch === 'あ')!;
    const u = l.glyphs.find((g) => g.ch === 'う')!;
    expect(a.cx).toBeGreaterThan(u.cx);
    expect(l.w).toBeCloseTo(40 * 1.35 + 40, 5);
  });
  it('句読点は右上に寄る', () => {
    const l = layoutVertical('あ。', 40);
    const [a, maru] = l.glyphs;
    expect(maru!.cx).toBeGreaterThan(a!.cx);
    expect(maru!.cy).toBeLessThan(a!.cy + 40);
  });
  it('空の文字列は大きさ 0', () => {
    expect(layoutVertical('', 40)).toEqual({ glyphs: [], w: 0, h: 0 });
  });
});
