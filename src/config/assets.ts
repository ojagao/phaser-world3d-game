// テクスチャ、アトラスのフレーム、ジオメトリのキー (C-5〜C-7)。値の所有: scaffold (共有ファイル。0-3)

export const TEX = {
  atlas: 'tex-atlas',
  terrain: 'tex-terrain',
  water: 'tex-water',
  skyNight: 'tex-sky-night',
  skyFog: 'tex-sky-fog',
  skyDawn: 'tex-sky-dawn',
  vignette: 'tex-vignette',
  waterPreview: 'tex-water-preview',
} as const;

/** `tex-atlas` のフレーム名。 */
export const FRAME = {
  // パーティクル
  pSoft: 'p-soft', pSpark: 'p-spark', pSmoke: 'p-smoke', pDrop: 'p-drop', pEmber: 'p-ember', pStar: 'p-star',
  // デカール
  dScorch: 'd-scorch', dSplash: 'd-splash', dRing: 'd-ring', dDot: 'd-dot',
  // 足元リング
  ringSolid: 'ring-solid', ringDash: 'ring-dash',
  // ビルボード
  reedA: 'reed-a', reedB: 'reed-b', corona: 'corona',
  // 面の模様
  washi: 'washi', rock: 'rock', wood: 'wood', pole: 'pole', white: 'white',
} as const;

/** `createLathe` / `createExtrude` のジオメトリキー。 */
export const GEO = {
  lanternBody: 'lanternBody',
  brazier: 'brazier',
  pot: 'pot',
  pillar: 'pillar',
  leaf: 'leaf',
  halo: 'halo',
} as const;
