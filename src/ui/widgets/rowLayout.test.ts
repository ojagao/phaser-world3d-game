import { describe, expect, it } from 'vitest';
import { SELECT, menuListLayout, tableRowYs, textLineHeight } from './rowLayout';

describe('textLineHeight', () => {
  it('大きい字ほど高く、字より少し大きい', () => {
    expect(textLineHeight(34)).toBeGreaterThan(textLineHeight(20));
    expect(textLineHeight(34)).toBeGreaterThanOrEqual(34);
  });
});

describe('menuListLayout (項目名の下に補足)', () => {
  const opts = { itemPx: 34, notePx: 20, gap: 18, noteGap: 2 };
  it('補足のある項目は補足が項目名の下にあり、次の項目との間は広く空く', () => {
    const l = menuListLayout([true, true, true], opts);
    expect(l.noteYs[0]).toBeGreaterThan((l.itemYs[0] ?? 0) + 34);
    const spaceInside = (l.noteYs[0] ?? 0) - ((l.itemYs[0] ?? 0) + textLineHeight(34));
    const spaceBetween = (l.itemYs[1] ?? 0) - ((l.noteYs[0] ?? 0) + textLineHeight(20));
    expect(spaceInside).toBe(2);
    expect(spaceBetween).toBe(18);
  });
  it('補足の無い項目は詰まる', () => {
    const withNote = menuListLayout([true, true], opts);
    const without = menuListLayout([false, false], opts);
    expect(without.total).toBeLessThan(withNote.total);
    expect(without.noteYs[0]).toBeNull();
  });
  it('項目の y は 0 から増え、全体の高さは最後の行の下端', () => {
    const l = menuListLayout([true, false, true], opts);
    expect(l.itemYs[0]).toBe(0);
    for (let i = 1; i < 3; i++) expect(l.itemYs[i] ?? 0).toBeGreaterThan(l.itemYs[i - 1] ?? 0);
    expect(l.total).toBeGreaterThan(l.noteYs[2] ?? 0);
  });
  it('空', () => {
    expect(menuListLayout([], opts)).toEqual({ itemYs: [], noteYs: [], total: 0 });
  });
});

describe('tableRowYs (勝者の行だけ大きい)', () => {
  it('通常の行は pitch ずつ、勝者の行は広く取る', () => {
    const ys = tableRowYs(['normal', 'win', 'normal'], 48, 72);
    expect(ys.ys).toEqual([0, 48, 120]);
    expect(ys.total).toBe(168);
  });
  it('gap の行は gapPitch の高さ (既定は通常の行と同じ)', () => {
    expect(tableRowYs(['normal', 'gap', 'normal'], 40, 60, 24)).toEqual({ ys: [0, 40, 64], total: 104 });
    expect(tableRowYs(['gap', 'normal'], 40, 60).ys).toEqual([0, 40]);
  });
  it('空', () => {
    expect(tableRowYs([], 48, 72)).toEqual({ ys: [], total: 0 });
  });
});

describe('SELECT (選択の表現は 1 つ)', () => {
  it('16px 右へ寄り、120ms で動く', () => {
    expect(SELECT.shiftPx).toBe(16);
    expect(SELECT.ms).toBe(120);
  });
});
