// 流し灯籠を1個ずつ流す (A-3-9)。純粋関数。
export interface LanternFeed { readonly shown: number; readonly timer: number }

export const EMPTY_LANTERN_FEED: LanternFeed = { shown: 0, timer: 0 };
const EPS = 1e-9;

/**
 * releasing = スコア発表か結果の画面。released = このフレームで新しく流した数 (0 か 1)。
 * flushAll = true なら残りを音なしで一度に出す (次のラウンド開始時)。ledger が短くなったら shown を合わせる。
 */
export function stepLanternFeed(
  feed: LanternFeed, ledgerLength: number, releasing: boolean, flushAll: boolean, realDt: number, stagger: number,
): { readonly feed: LanternFeed; readonly released: number } {
  if (flushAll) return { feed: { shown: ledgerLength, timer: 0 }, released: 0 };
  const shown = Math.min(feed.shown, ledgerLength);
  if (!releasing || shown >= ledgerLength) return { feed: { shown, timer: 0 }, released: 0 };
  const timer = feed.timer + Math.max(0, realDt);
  if (timer + EPS < stagger) return { feed: { shown, timer }, released: 0 };
  return { feed: { shown: shown + 1, timer: Math.min(timer - stagger, stagger) }, released: 1 };
}
