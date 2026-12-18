// 世界の寸法と画質 (B-0、C-2)。値の所有: scaffold (共有ファイル。0-3)

/** 地形の一辺 (x と z。中心が原点)。 */
export const ISLAND_SIZE = 48;
/** 高さ配列の一辺 (セル 0.5u)。 */
export const GRID = 97;
/** 高さ 1.0 のワールド高さ。 */
export const TERRAIN_HEIGHT = 9;
/** 当たり判定の半径。 */
export const PLAYER_RADIUS = 0.65;
/** モデルの全高。 */
export const PLAYER_HEIGHT = 1.5;
/** 地面が水位よりこれ以上低いと「水中」。 */
export const WATER_SINK = 0.25;
/** 水中の足場は水位 − この値。 */
export const FLOAT_DEPTH = 0.45;
/** 固定タイムステップ (秒)。 */
export const SIM_DT = 1 / 60;
/** 原点からの硬い壁の半径。 */
export const ARENA_LIMIT = 26;

/** ゲームの論理解像度。 */
export const VIEW_W = 1280;
export const VIEW_H = 720;
/** World3D の表示サイズ (4% のオーバースキャン。画面揺れの余白)。 */
export const WORLD_W = 1332;
export const WORLD_H = 750;

export interface QualitySpec {
  /** 描画先の倍率 (表示サイズに対する)。 */
  readonly renderScale: number;
  /** 影マップの大きさ。0 なら影なし (`clearShadows`)。 */
  readonly shadowMap: number;
  /** glow の解像度 (描画先に対する比率)。 */
  readonly glowResolution: number;
  readonly fireflies: boolean;
  readonly reeds: number;
  /** 流し灯籠にポイントライトを付けるか。 */
  readonly lanternLights: boolean;
}

/** 画質ごとの設定 (C-2)。 */
export const QUALITY = {
  high: { renderScale: 1.5, shadowMap: 2048, glowResolution: 0.17, fireflies: true, reeds: 90, lanternLights: true },
  mid: { renderScale: 1.0, shadowMap: 1024, glowResolution: 0.25, fireflies: true, reeds: 90, lanternLights: true },
  low: { renderScale: 0.75, shadowMap: 0, glowResolution: 0.25, fireflies: false, reeds: 40, lanternLights: false },
} as const satisfies Record<'high' | 'mid' | 'low', QualitySpec>;

/** 2D の重ね順。各モジュールはこの定数だけを使う (E-7)。 */
export const DEPTH = { world: 0, vignette: 1, flash: 2, fade: 5, hud: 10, screens: 20, pause: 30, debug: 40 } as const;
