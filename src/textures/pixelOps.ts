// RGBA 配列に対する処理。純粋。
import type { AtlasFrameRect } from './atlasLayout';

/**
 * rect の端の画素を外側 gutter px へ塗り伸ばす (E-4 の例外4)。
 * 外周の画素は、最も近い rect 内の端の画素と同じ色になる。rect の内側と、外周より外は変えない。画像の外は無視する。
 * data は書き換える (描画の最終工程で使う局所的な例外)。
 */
export function extrudeEdges(data: Uint8ClampedArray, imageWidth: number, imageHeight: number, rect: AtlasFrameRect, gutter: number): void {
  const x1 = rect.x + rect.w;
  const y1 = rect.y + rect.h;
  const yStart = Math.max(0, rect.y - gutter);
  const yEnd = Math.min(imageHeight, y1 + gutter);
  const xStart = Math.max(0, rect.x - gutter);
  const xEnd = Math.min(imageWidth, x1 + gutter);
  for (let y = yStart; y < yEnd; y++) {
    const sy = Math.min(y1 - 1, Math.max(rect.y, y));
    for (let x = xStart; x < xEnd; x++) {
      if (x >= rect.x && x < x1 && y >= rect.y && y < y1) continue;
      const sx = Math.min(x1 - 1, Math.max(rect.x, x));
      const s = (sy * imageWidth + sx) * 4;
      const d = (y * imageWidth + x) * 4;
      data[d] = data[s] ?? 0;
      data[d + 1] = data[s + 1] ?? 0;
      data[d + 2] = data[s + 2] ?? 0;
      data[d + 3] = data[s + 3] ?? 0;
    }
  }
}
