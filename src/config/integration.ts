// 配線 (integration) の数値 (E-5, E-7, F-15)。値の所有: integration

/** 勝利の花火 (F-15)。 */
export const FIREWORK = { count: 6, intervalSec: 0.35, yMin: 14, yMax: 20, spread: 12 } as const;

/** 設定「画面の揺れ」→ Stage.setShakeScale の倍率。 */
export const SHAKE_SCALE = { strong: 1, weak: 0.5, off: 0 } as const;

/** タイトル背景の試合 (CPU 4体、先取3点)。islandSeeds は generateIsland が1回目の試行で通る種 (種類ごとに固定して使い回す)。 */
export const ATTRACT = {
  goal: 3,
  pauseSec: 3.5,
  sfxGain: 0.25,
  styles: ['rusher', 'camper', 'opportunist', 'rusher'],
  fallbackSeed: 20260101,
  islandSeeds: { twin: 101, crescent: 102, atoll: 103 },
} as const;

/** フレームループ、進捗の通知、夜明け、早送り、島のキャッシュ。 */
export const LOOP = {
  maxRealDt: 0.1,
  frameEma: 0.1,
  progressIntervalSec: 0.25,
  dawnSec: 3,
  fastForwardMaxSec: 300,
  islandCacheMax: 6,
} as const;
