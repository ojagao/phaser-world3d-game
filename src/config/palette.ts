// 色とライトの予算 (C-3、C-4)。値の所有: scaffold (共有ファイル。0-3)
import { FLAME } from './tuning';

/** P1 朱 / P2 空 / P3 若草 / P4 山吹。添字 = PlayerId。 */
export const PLAYER_COLORS = [0xff5533, 0x3fa9ff, 0x7ddc3a, 0xffc824] as const;
/** チーム色 (添字 = TeamId。白組 / 紫組)。個人色 4 色と重ならない。 */
export const TEAM_COLORS = [0xf4ead8, 0xb07cff] as const;
/** プレイヤーのライト色: プレイヤー色 70% : 0xffd9a0 30% の混色 (チャンネルごとに四捨五入。白飛びを避けるため暖色の比率を抑える)。 */
export const PLAYER_LIGHT_COLORS = PLAYER_COLORS.map((c) => {
  const mix = (p: number, w: number): number => Math.round(p * 0.7 + w * 0.3);
  const r = mix((c >> 16) & 0xff, 0xff);
  const g = mix((c >> 8) & 0xff, 0xd9);
  const b = mix(c & 0xff, 0xa0);
  return (r << 16) | (g << 8) | b;
}) as readonly number[];

export const NIGHT = {
  skyZenith: 0x050814,
  skyHorizon: 0x0b1326,
  fog: 0x0b1326,
  background: 0x0b1326,
  ambient: 0x2a3050,
  moonColor: 0xa8bcff,
  moonIntensity: 0.85,
  /** 月光の向き (World3D の setDirectionalLight に渡す方向)。 */
  moonDir: { x: -0.5, y: -0.62, z: 0.6 },
  water: 0x2a5a8a,
  waterWarning: 0x4a8aca,
  seabed: 0x0a1a2c,
  sand: 0xcdb78a,
  grass: 0x5f8f4a,
  rock: 0x6c6c66,
  summit: 0x96928a,
  bonfireLight: 0xff9a40,
} as const;

/** 濃霧の夜 (C-4): フォグ (= 霧の空の地平線の色)、環境光、月光の強度、空の天頂、周辺減光の tint。 */
export const FOG_NIGHT = {
  fog: 0x1c2438,
  skyZenith: 0x0a0e1a,
  ambient: 0x161a2a,
  moonIntensity: 0.4,
  vignetteTint: 0x7f8aa8,
  /** プレイヤーのライト半径に足す量。 */
  playerLightRadiusBonus: 1.5,
} as const;

export const DAWN = {
  ambient: 0x8a7a80,
  sun: 0xffc890,
  sunIntensity: 1.1,
  /** 太陽の向き。 */
  sunDir: { x: 0.7, y: -0.45, z: -0.3 },
  fog: 0xf2ac86,
  skyZenith: 0x3a4a7a,
  skyHorizon: 0xf2ac86,
  /** 夜 → 夜明けの補間秒数。 */
  blendSec: 3,
  /** 白金色のフラッシュ (2D の矩形)。 */
  flashColor: 0xfff0c8,
  flashPeakAlpha: 0.6,
  flashSec: 0.5,
} as const;

/**
 * フォグの式の係数 (C-4)。
 * 通常: near = max(nearMin, d + nearOffset)、far = near + range。
 * 濃霧: near = d + nearOffset、far = d + range (d = カメラから注視点までの距離)。
 */
export const ATMOSPHERE = {
  normal: { nearMin: 45, nearOffset: 12, range: 80 },
  fog: { nearOffset: -10, range: 38 },
} as const;

export const UI_COLORS = {
  panel: 0x101828,
  panelAlpha: 0.78,
  text: 0xf4ead8,
  accent: 0xff5533,
  stroke: 0x05080f,
  vignetteNormal: 0x000000,
} as const;

/** ライトの予算 (C-4。合計約42灯)。 */
export const LIGHTS = {
  player: { count: 4, radiusBase: 3.5, radiusPerFlame: 3.5, ghostRadius: 4, intensityBase: 0.8, ghostIntensity: 0.5, intensityPerFlame: 0.6, flickerBelow: FLAME.lowWarn, flickerAmount: 0.25 },
  bonfire: { count: 6, radius: 8, color: 0xff9a40, intensity: 1.8, flicker: 0.1 },
  item: { count: 2, radius: 3.5, oilColor: 0xffd27a, fireworkColor: 0xff4a6a, intensity: 1.4 },
  meteor: { count: 2, radius: 6, color: 0xbfe0ff, intensity: 2.5 },
  flash: { count: 4 },
  lantern: { count: 24, maxMeshes: 72, radius: 4.0, intensity: 1.4, heightAboveWater: 1.2 },
  /** タイルドライト非対応 GPU のときの最大ライト数。 */
  fallbackMaxLights: 12,
  tiledLightsPerTile: 16,
} as const;
