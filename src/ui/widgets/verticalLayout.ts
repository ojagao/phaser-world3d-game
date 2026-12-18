// 縦書きの配置 (純粋)。1 文字ずつ縦に並べ、改行 (\n) で次の列へ (右から左)。
// 長音「ー」や波ダッシュ、ダッシュ、括弧は 90° 回して縦棒にする。句読点は右上へ寄せる。

export interface VerticalGlyph {
  readonly ch: string;
  /** 文字の中心 (列の集合の左上が (0,0))。 */
  readonly cx: number;
  readonly cy: number;
  /** true なら 90° 回して描く。 */
  readonly rotate: boolean;
}

export interface VerticalLayout { readonly glyphs: readonly VerticalGlyph[]; readonly w: number; readonly h: number }

const ROTATED = new Set(['ー', '―', '—', '－', '-', '〜', '～', '「', '」', '『', '』', '（', '）', '(', ')', '…', '・・']);
const HANGING = new Set(['、', '。', '，', '．']);

export const isRotatedGlyph = (ch: string): boolean => ROTATED.has(ch);

/** size = 1 文字の大きさ (px)、pitch = 縦の送り (size に対する倍率)、columnGap = 列の間 (size に対する倍率)。 */
export function layoutVertical(text: string, size: number, pitch = 1.08, columnGap = 0.35): VerticalLayout {
  const columns = text.split('\n').map((c) => [...c]);
  const colW = size * (1 + columnGap);
  const glyphs: VerticalGlyph[] = [];
  let maxLen = 0;
  columns.forEach((chars, ci) => {
    maxLen = Math.max(maxLen, chars.length);
    // 先頭の列が右端
    const cx = (columns.length - 1 - ci) * colW + size / 2;
    chars.forEach((ch, i) => {
      const cy = i * size * pitch + size / 2;
      const hang = HANGING.has(ch);
      glyphs.push({ ch, cx: hang ? cx + size * 0.5 : cx, cy: hang ? cy - size * 0.5 : cy, rotate: isRotatedGlyph(ch) });
    });
  });
  const w = maxLen === 0 ? 0 : (columns.length - 1) * colW + size;
  const h = maxLen === 0 ? 0 : (maxLen - 1) * size * pitch + size;
  return { glyphs, w, h };
}
