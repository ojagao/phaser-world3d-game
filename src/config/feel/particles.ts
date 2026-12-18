// パーティクルのエミッタ定義と発生量 (B-8)。値の所有: render-actors (0-3)
// ブレンドは文字列リテラルで持つ (Phaser の定数を import しない。E-2)。

export type ParticleBlend = 'NORMAL' | 'ADD';
export type Range = readonly [min: number, max: number];

export interface EmitterSpec {
  readonly frame: string | readonly string[];
  readonly blend: ParticleBlend;
  readonly glow: number;
  readonly lifeMs: Range;
  readonly speed: Range;
  readonly spread: number;
  readonly gravityY: number;
  readonly sizeFrom: number;
  readonly sizeTo: number;
  readonly alphaFrom: number;
  readonly alphaTo: number;
  /** tint 開始 → 終了。null は発射ごとに設定 (プレイヤー色など)。 */
  readonly tintFrom: number | null;
  readonly tintTo: number | null;
  readonly max: number;
}

const e = (
  frame: string | readonly string[], blend: ParticleBlend, glow: number, lifeMs: Range, speed: Range, spread: number,
  gravityY: number, sizeFrom: number, sizeTo: number, alphaFrom: number, alphaTo: number,
  tintFrom: number | null, tintTo: number | null, max: number,
): EmitterSpec => ({ frame, blend, glow, lifeMs, speed, spread, gravityY, sizeFrom, sizeTo, alphaFrom, alphaTo, tintFrom, tintTo, max });

/** エミッタは14本で固定 (trail0〜trail3 を含む。改訂9で吹き消しの煙 smoke を足した)。蛍だけ emitting: true。 */
export const PARTICLES = {
  dust: e('p-smoke', 'NORMAL', 0, [350, 600], [0.6, 1.8], 70, -1, 0.35, 0.7, 0.5, 0, 0xb9a98a, 0xb9a98a, 160),
  spark: e('p-spark', 'ADD', 0.8, [180, 380], [4, 9], 180, -14, 0.28, 0.05, 1, 0, 0xfff0c0, 0xff7a20, 220),
  trail0: e('p-soft', 'ADD', 0.9, [250, 450], [0.2, 1.0], 180, 1.5, 0.5, 0.05, 0.9, 0, null, null, 160),
  trail1: e('p-soft', 'ADD', 0.9, [250, 450], [0.2, 1.0], 180, 1.5, 0.5, 0.05, 0.9, 0, null, null, 160),
  trail2: e('p-soft', 'ADD', 0.9, [250, 450], [0.2, 1.0], 180, 1.5, 0.5, 0.05, 0.9, 0, null, null, 160),
  trail3: e('p-soft', 'ADD', 0.9, [250, 450], [0.2, 1.0], 180, 1.5, 0.5, 0.05, 0.9, 0, null, null, 160),
  splash: e('p-drop', 'NORMAL', 0, [450, 800], [3, 7], 35, -16, 0.22, 0.1, 0.9, 0, 0xcfeaff, 0xcfeaff, 260),
  steam: e('p-smoke', 'NORMAL', 0, [700, 1300], [0.8, 1.8], 25, 0.6, 0.4, 1.3, 0.55, 0, 0xdfe6ee, 0x8a93a0, 140),
  ember: e('p-ember', 'ADD', 0.7, [600, 1200], [0.6, 1.6], 20, 0.8, 0.14, 0.02, 1, 0, 0xffc060, 0xff3a10, 180),
  firefly: e('p-soft', 'ADD', 0.6, [2500, 4500], [0.1, 0.4], 180, 0, 0.12, 0.12, 0.9, 0, 0xd8ff8a, 0xd8ff8a, 90),
  firework: e(['p-star', 'p-spark'], 'ADD', 1.0, [700, 1300], [3, 8], 180, -5, 0.3, 0.04, 1, 0, null, null, 400),
  meteorTrail: e('p-soft', 'ADD', 1.0, [300, 500], [0.5, 2], 180, 0, 0.7, 0.1, 1, 0, 0xbfe0ff, 0x4a6aff, 120),
  smoke: e('p-smoke', 'NORMAL', 0, [800, 1400], [1.2, 2.6], 22, 0.4, 0.5, 1.7, 0.7, 0, 0x6b6862, 0x2a2826, 100),
  wisp: e('p-soft', 'ADD', 0.7, [400, 700], [0.2, 0.6], 180, 1, 0.3, 0.02, 0.7, 0, 0xbfd8ff, 0xbfd8ff, 120),
} as const satisfies Record<string, EmitterSpec>;

export type EmitterKey = keyof typeof PARTICLES;

/** 蛍: emitting: true。画質「低」では止める。 */
export const FIREFLY = { zone: { x: 40, y: 3, z: 40 }, position: { x: 0, y: 5, z: 0 }, frequency: 60 } as const;

/** 出来事ごとの発生量。 */
export const EMIT_COUNTS = {
  runDust: { count: 1, intervalSec: 0.09, minSpeed: 5 },
  dashStartDust: 8,
  dashTrailPerFrame: 2,
  dashHit: { spark: 18, trail: 10 },
  clash: { spark: 40, dust: 12 },
  burst: { dust: 14, spark: 8 },
  land: { dust: 6 },
  splash: { splash: 22, steam: 6 },
  underwaterSteam: { count: 1, intervalSec: 0.15 },
  recover: { splash: 8 },
  extinguish: { steam: 26, splash: 14 },
  bonfire: { ember: 1, intervalSec: 0.12 },
  bonfireOut: { steam: 30 },
  itemPickup: { trail: 16, spark: 6 },
  fireworkExplosion: { firework: 80, spark: 30, dust: 16 },
  meteorFall: { meteorTrail: 3 },
  meteorImpact: { spark: 50, dust: 24, splash: 40 },
  wisp: { count: 1, intervalSec: 0.06, gust: 20 },
  emberPickup: { spark: 6, ember: 6, bigSpark: 24, bigEmber: 18 },
  emberDrop: { spark: 5 },
  emberLost: { splash: 4 },
  emberSpawn: { spark: 3 },
  flightArrive: { spark: 4 },
  levelUp: { spark: 14, ember: 10 },
  auraRise: { ember: 1 },
  snuff: { smoke: 22, spark: 5 },
  lowFlame: { spark: 5 },
  superWindup: { spark: 10 },
  superCancel: { spark: 12, smoke: 6 },
  superRelease: { spark: 60, ember: 30, firework: 36, dust: 34 },
  superHit: { spark: 14 },
  victoryFirework: { firework: 70, intervalSec: 0.35, shots: 6, yMin: 14, yMax: 20 },
} as const;
