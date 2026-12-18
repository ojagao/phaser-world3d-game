// スカッシュ&ストレッチ (B-7)。値の所有: render-actors (0-3)
// スケールは (x, y, z)、z が前後。時間は秒。イージング名は文字列で持つ (Phaser を import しない)。

export type Scale3 = readonly [x: number, y: number, z: number];

export const POSE = {
  idle: { bobAmp: 0.03, bobFreq: 3, blinkDur: 0.12, blinkMinGap: 2, blinkMaxGap: 5, blinkScaleY: 0.1 },
  move: { lean: -0.18, footSwing: 0.12, footLift: 0.06, maxFootHz: 3.2, followRate: 14 },
  dash: { scale: [0.82, 0.82, 1.38] as Scale3, lean: -0.45, inSec: 0.04, outSec: 0.16, ease: 'Back.easeOut' },
  rise: { scale: [0.9, 1.2, 0.9] as Scale3, followRate: 20 },
  land: { scale: [1.3, 0.6, 1.3] as Scale3, sec: 0.22, ease: 'Back.easeOut' },
  hit: { flashSec: 0.08, squash: 0.75, rollAmp: 0.5, sec: 0.30 },
  hitstopJitter: 0.05,
  water: { bobAmp: 0.06, rollAmp: 0.15, glowFlickerHz: [10, 20] as readonly [number, number], glowMin: 0.3 },
  extinguish: { scale: [1.15, 0.2, 1.15] as Scale3, squashSec: 0.12, sinkSec: 0.8, sinkDepth: 0.6, tint: 0x555555 },
  victory: { hopHeight: 0.6, spinSec: 1.0 },
  glow: { base: 0.55, floor: 0.3 },
  /** 足元リング: 明暗は tint (alpha は 1 をまたがせない)。 */
  ring: { cooldownTintMul: 0.4 },
} as const;
