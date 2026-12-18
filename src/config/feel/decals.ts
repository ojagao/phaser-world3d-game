// デカール、閃光、衝撃波リング (B-9)。値の所有: render-actors (0-3)
import { FLAME } from '../tuning';

export const DECALS = {
  scorch: { frame: 'd-scorch', size: 2.6, tint: 0x1a1614 },
  splash: { frame: 'd-splash', size: 2.0, selfTint: 0xffffff },
  recoverRing: { frame: 'd-ring', size: 6.0, tint: 0xffb060, alpha: 0.35 },
  /** 奥義の焦げ跡 (scorch の絵を大きく使う)。 */
  superScorch: { frame: 'd-scorch', size: 5.2, tint: 0x1a1614 },
  meteorDot: { frame: 'd-dot', size: 0.9, count: 12, tint: 0xff6a3a },
  footRing: { frameSolid: 'ring-solid', frameDash: 'ring-dash', size: 1.9 },
  waterRing: { frameSolid: 'ring-solid', frameDash: 'ring-dash', size: 2.2, blinkHzFrom: 4, blinkHzTo: 10, surfaceOffset: 0.03, pool: 4 },
  /** 戦いの跡 (ひび、焦げ跡、飛沫) のリングバッファ上限。 */
  trailMax: 40,
  /** この斜面角 (度) を超える所には戦いの跡を置かない。 */
  maxTrailSlopeDeg: 32,
  /** 水没の判定: 地面高 < 水位 − submergeMargin で破棄。 */
  submergeMargin: 0.1,
} as const;

/** 地形に沿う輪 (リボン) の浮かせ量。 */
export const RING_LIFT = 0.05;

export interface FlashSpec { readonly radius: number; readonly color: number | null; readonly intensity: number; readonly sec: number; /** 光の玉 (ビルボード) の大きさ (u)。0 か省略なら出さない。 */ readonly sprite?: number }

/** 閃光 (Light3D のプール4個)。color が null ならプレイヤー色。 */
export const FLASHES = {
  pool: 4,
  dashHit: { radius: 5, color: 0xfff0d0, intensity: 3, sec: 0.12 },
  clash: { radius: 7, color: 0xffffff, intensity: 4, sec: 0.18 },
  explosion: { radius: 10, color: 0xffb060, intensity: 5, sec: 0.35 },
  /** 大火種を拾った瞬間 (金)、灯気の段が上がった瞬間 (プレイヤー色に白を混ぜる)、奥義の発動 (白)。 */
  emberBig: { radius: 7, color: 0xffd45a, intensity: 3, sec: 0.25, sprite: 4 },
  levelUp: { radius: 6, color: 0xfff0c8, intensity: 3.2, sec: 0.22, sprite: 3 },
  superWindup: { radius: 7, color: 0xffe9b0, intensity: 2, sec: 0.2, sprite: 3 },
  superRelease: { radius: 16, color: 0xffffff, intensity: 7, sec: 0.42, sprite: 14 },
} as const satisfies Record<string, unknown>;

export const RINGS = {
  pool: 4,
  scaleFrom: 0.3,
  sec: 0.25,
  ease: 'Cubic.easeOut',
  glow: 1,
  /** ヒトダマの突風で小さく使うときの倍率。 */
  gustScale: 0.5,
} as const;

/** 火種 (小) と大火種、大火種の予告、拾ったときの吸い込み (改訂9 1-9)。 */
export const EMBER_FX = {
  small: { radius: 0.175, color: 0xffc27a, glow: 0.9, hover: 0.7, bobAmp: 0.1, bobHz: 2.2, coronaSize: 1.7, pool: 30 },
  big: { radius: 0.4, color: 0xffd45a, glow: 1, hover: 1.4, bobAmp: 0.18, bobHz: 1.6, coronaSize: 3.2, pool: 3, beamWidth: 0.9, beamHeight: 7, beamAlpha: 0.35, light: { radius: 6.5, intensity: 1.7 } },
  /** 落とした火種: 小火種と同じ形で、色だけ白寄りにして区別する。残りがこの秒を切ったら点滅する。 */
  drop: { color: 0xfff0d0, blinkBelowSec: 3, blinkHz: 7 },
  /** 現れたときのふくらみ (秒)。 */
  popSec: 0.3,
  /** 拾われた火種がプレイヤーへ吸い込まれる軌跡。 */
  flight: { sec: 0.3, pool: 10, arc: 0.9, endScale: 0.35, rise: 0.9 },
  /** 大火種の予告: 光の柱と地面の輪。t は予告開始からの秒。 */
  warn: { pool: 2, beamWidth: 2.2, beamHeight: 16, ringRadius: 2.4, ringWidth: 0.16, color: 0xffd45a, pulseHz: 3.5, lift: 0.08 },
} as const;

/** 灯気の段の輪 (足元)。段 n の輪は n 本。 */
export const AURA = {
  radii: [1.15, 1.45, 1.75],
  width: 0.09,
  lift: 0.07,
  /** 呼吸 (半径の伸び縮み)。 */
  breathe: { amp: 0.04, hz: 1.4 },
  alpha: [0.75, 0.7, 0.65],
  /** 輪の色: プレイヤー色に混ぜる色と割合。 */
  mixColor: 0xffe9a0,
  mixAmount: 0.55,
  /** 段 3 の立ちのぼる火の粉の間隔 (秒)。 */
  riseIntervalSec: 0.05,
  riseHeight: 0.4,
  /** 段が上がった瞬間の輪の広がり。 */
  levelUpRing: 2.6,
} as const;

/** 奥義の構え: 輪は半径 start → SUPER.radius へ広がる。 */
export const SUPER_FX = {
  windupRingStart: 0.9,
  windupAlphaFrom: 0.35,
  /** 構えの間の火の粉の間隔 (秒)。 */
  sparkIntervalSec: 0.05,
  /** 発動の二重の輪 (白、外側の輪の倍率)。 */
  innerRingScale: 0.62,
  /** 構えの姿勢: 沈み込み (scaleY) と、発動の伸び。 */
  windupSquashY: 0.84,
  releaseStretchY: 1.25,
} as const;

/** 吹き消し: 煙がひと吹き上がって灯りが消え、提灯が倒れる。 */
export const SNUFF = {
  /** 灯りが消える (強度が 0 になる) までの秒。 */
  lightOutSec: 0.18,
  /** 提灯が倒れる (横に転がる) 角度 (rad) と秒、倒れてから沈むまでの待ち。 */
  toppleAngle: 1.45,
  toppleSec: 0.35,
  /** 横たわった提灯の中心の高さ (u)。 */
  lieHeight: 0.55,
} as const;

/** 風前の灯 (火力 25 未満) の強いちらつき。 */
export const LOW_FLAME = {
  below: FLAME.lowWarn,
  /** 灯りの強度の揺れ幅 (割合) と、胴の発光の揺れ。 */
  lightAmp: 0.6,
  glowAmp: 0.8,
  hz: [11, 17, 29] as readonly [number, number, number],
} as const;
