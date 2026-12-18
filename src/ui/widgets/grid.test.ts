import { describe, expect, it } from 'vitest';
import { GRID, cellAnchor, colX, rowY, spanW } from './grid';

describe('格子 (左右 72、12 列)', () => {
  it('列の幅と間隔から、最後の列の右端が右の余白の内側になる', () => {
    expect(colX(0)).toBe(72);
    expect(colX(12) - GRID.gutter).toBe(GRID.viewW - GRID.margin);
    expect(spanW(12)).toBe(GRID.viewW - GRID.margin * 2);
  });
  it('列は一定の幅で並ぶ', () => {
    expect(colX(1) - colX(0)).toBe(colX(7) - colX(6));
    expect(spanW(1)).toBe(80);
    expect(spanW(2)).toBe(80 * 2 + GRID.gutter);
  });
  it('行の y は top から pitch ずつ', () => {
    expect(rowY(0, 200, 56)).toBe(200);
    expect(rowY(3, 200, 56)).toBe(368);
  });
  it('セルの基準点: 左揃えは列の左端、右揃えは右端、中央揃えは真ん中', () => {
    expect(cellAnchor({ col: 2, span: 3, align: 'left' })).toEqual({ x: colX(2), originX: 0 });
    expect(cellAnchor({ col: 2, span: 3, align: 'right' })).toEqual({ x: colX(2) + spanW(3), originX: 1 });
    expect(cellAnchor({ col: 2, span: 3, align: 'center' })).toEqual({ x: colX(2) + spanW(3) / 2, originX: 0.5 });
  });
  it('範囲外の列や幅は丸める', () => {
    expect(colX(-3)).toBe(colX(0));
    expect(spanW(0)).toBe(spanW(1));
    expect(cellAnchor({ col: 2, span: 99, align: 'right' }).x).toBeLessThanOrEqual(GRID.viewW - GRID.margin);
  });
});
