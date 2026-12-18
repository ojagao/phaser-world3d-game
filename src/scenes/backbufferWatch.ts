// ウィンドウのリサイズにバックバッファの倍率を追従させる (300ms のデバウンス)。
// 倍率の計算は shared/backbuffer の純関数、ここは監視の配線だけ。
import { backbufferScale } from '../shared/backbuffer';

export const RESIZE_DEBOUNCE_MS = 300;

export interface ViewportSource {
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly devicePixelRatio: number;
  addEventListener(type: 'resize', listener: () => void): void;
  removeEventListener(type: 'resize', listener: () => void): void;
}

/** 倍率が変わったときだけ onChange(新しい倍率) を呼ぶ。返り値で監視を解く。 */
export function watchBackbufferScale(
  view: ViewportSource,
  current: () => number,
  onChange: (scale: number) => void,
  debounceMs = RESIZE_DEBOUNCE_MS,
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const apply = (): void => {
    timer = null;
    const next = backbufferScale(view.innerWidth, view.innerHeight, view.devicePixelRatio || 1, false);
    if (next !== current()) onChange(next);
  };
  const onResize = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(apply, debounceMs);
  };
  view.addEventListener('resize', onResize);
  return () => {
    view.removeEventListener('resize', onResize);
    if (timer !== null) { clearTimeout(timer); timer = null; }
  };
}
