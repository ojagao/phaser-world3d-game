// キーキャップの文字と幅の計算 (純粋。phaser を import しない)。
import { textWidthPx } from '../format';

const SPECIAL: Readonly<Record<string, string>> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Space: 'Space', Enter: 'Enter', NumpadEnter: 'Enter', Escape: 'Esc', Tab: 'Tab', Backspace: 'BS',
  Period: '.', Comma: ',', Slash: '/', Semicolon: ';', Quote: "'", Minus: '-', Equal: '=',
};

/** KeyboardEvent.code をキーキャップの文字にする (KeyQ → Q、Digit1 → 1、Numpad0 → 0、ArrowUp → ↑)。 */
export function keyCodeLabel(code: string): string {
  const special = SPECIAL[code];
  if (special !== undefined) return special;
  const m = /^(?:Key|Digit|Numpad)(.+)$/.exec(code);
  return m?.[1] ?? code;
}

/** 標準マッピングのパッドのボタン番号 → 表示 (A / B / X / Y、肩ボタンは L / R、START は ≡)。 */
export function padButtonLabel(index: number): string {
  return ({ 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'L', 5: 'R', 9: '≡' } as Readonly<Record<number, string>>)[index] ?? String(index);
}

/** キーキャップの幅 (px)。1 文字は正方形 (高さと同じ)、長い名前は文字幅 + 左右の余白。 */
export function keycapWidth(label: string, fontPx: number, height: number): number {
  const chars = [...label].length;
  if (chars <= 1) return height;
  return Math.max(height, Math.ceil(textWidthPx(label, fontPx) * 1.04) + 22);
}

/** 横に並べる。widths を gap あけて並べたときの左端の x と全体の幅。 */
export function layoutRow(widths: readonly number[], gap: number): { readonly xs: readonly number[]; readonly total: number } {
  let x = 0;
  const xs = widths.map((w) => { const at = x; x += w + gap; return at; });
  return { xs, total: Math.max(0, x - gap) };
}

/** 値の選択肢の幅 (px)。文字幅 + 余裕。 */
export function optionWidth(label: string, fontPx: number): number {
  return Math.ceil(textWidthPx(label, fontPx) * 1.04);
}

export interface OptionPlacement { readonly x: number; readonly row: number }

/** 選択肢を左から並べ、maxWidth (0 以下で折り返さない) を超えるなら次の行へ。 */
export function layoutOptions(widths: readonly number[], gap: number, maxWidth: number): { readonly placements: readonly OptionPlacement[]; readonly rows: number; readonly width: number } {
  let x = 0;
  let row = 0;
  let width = 0;
  const placements = widths.map((w): OptionPlacement => {
    if (maxWidth > 0 && x > 0 && x + w > maxWidth + 1e-6) { x = 0; row += 1; }
    const at = { x, row };
    x += w + gap;
    width = Math.max(width, x - gap);
    return at;
  });
  return { placements, rows: widths.length === 0 ? 0 : row + 1, width };
}

/** 十字の 4 キー (上 / 左 / 下 / 右) の左上の位置。上は真ん中の列、左 / 下 / 右は下の段に並ぶ (WASD や矢印の形)。 */
export function crossLayout(size: number, gap: number): { readonly cells: readonly { readonly x: number; readonly y: number }[]; readonly width: number; readonly height: number } {
  const step = size + gap;
  return {
    cells: [{ x: step, y: 0 }, { x: 0, y: step }, { x: step, y: step }, { x: step * 2, y: step }],
    width: size * 3 + gap * 2,
    height: size * 2 + gap,
  };
}
