import { describe, expect, it } from 'vitest';
import { crossLayout, keyCodeLabel, keycapWidth, layoutOptions, layoutRow, optionWidth, padButtonLabel } from './keyLabels';

describe('keyCodeLabel', () => {
  it('文字キー・数字・テンキー・矢印・記号を短い表示にする', () => {
    expect(keyCodeLabel('KeyQ')).toBe('Q');
    expect(keyCodeLabel('Digit1')).toBe('1');
    expect(keyCodeLabel('Numpad0')).toBe('0');
    expect(keyCodeLabel('ArrowLeft')).toBe('←');
    expect(keyCodeLabel('Period')).toBe('.');
    expect(keyCodeLabel('Escape')).toBe('Esc');
    expect(keyCodeLabel('NumpadEnter')).toBe('Enter');
  });
  it('知らないコードはそのまま返す', () => {
    expect(keyCodeLabel('F13')).toBe('F13');
  });
});

describe('padButtonLabel', () => {
  it('標準マッピングの番号', () => {
    expect([0, 1, 2, 3].map(padButtonLabel)).toEqual(['A', 'B', 'X', 'Y']);
    expect(padButtonLabel(9)).toBe('≡');
    expect(padButtonLabel(20)).toBe('20');
  });
});

describe('keycapWidth', () => {
  it('1 文字は正方形、長い名前は広がる', () => {
    expect(keycapWidth('Q', 22, 40)).toBe(40);
    expect(keycapWidth('←', 22, 40)).toBe(40);
    expect(keycapWidth('Space', 22, 40)).toBeGreaterThan(60);
    expect(keycapWidth('Enter', 22, 40)).toBeGreaterThan(keycapWidth('Esc', 22, 40));
  });
});

describe('layoutRow', () => {
  it('gap をあけて並べ、全体の幅を返す', () => {
    expect(layoutRow([40, 60, 40], 8)).toEqual({ xs: [0, 48, 116], total: 156 });
    expect(layoutRow([], 8)).toEqual({ xs: [], total: 0 });
  });
});

describe('optionWidth / layoutOptions', () => {
  it('長い選択肢ほど広い', () => {
    expect(optionWidth('ふたご山', 22)).toBeGreaterThan(optionWidth('海', 22));
  });
  it('幅に収まるうちは 1 行、超えたら次の行', () => {
    const one = layoutOptions([100, 100, 100], 10, 0);
    expect(one.rows).toBe(1);
    expect(one.width).toBe(320);
    const wrapped = layoutOptions([100, 100, 100], 10, 250);
    expect(wrapped.rows).toBe(2);
    expect(wrapped.placements).toEqual([{ x: 0, row: 0 }, { x: 110, row: 0 }, { x: 0, row: 1 }]);
    expect(wrapped.width).toBe(210);
  });
  it('空', () => {
    expect(layoutOptions([], 10, 100)).toEqual({ placements: [], rows: 0, width: 0 });
  });
});

describe('crossLayout (十字の 4 キー)', () => {
  it('上は真ん中の列、左 / 下 / 右は下の段で、重ならない', () => {
    const c = crossLayout(40, 6);
    expect(c.cells.map((p) => [p.x, p.y])).toEqual([[46, 0], [0, 46], [46, 46], [92, 46]]);
    expect(c.width).toBe(132);
    expect(c.height).toBe(86);
  });
});
