// UI テクスチャのキー。src/textures/uiKeys.ts と同じ値 (UI 層は textures を import できないので写す)。
// 一致は textureKeys.test.ts が確かめる。
export const UI_TEX = {
  keycap: 'ui-keycap',
  keycapRound: 'ui-keycap-round',
  lanternOn: 'ui-lantern-on',
  lanternOff: 'ui-lantern-off',
  brush: 'ui-brush',
  seal: 'ui-seal',
  wave: 'ui-wave',
  flame: 'ui-flame',
  ember: 'ui-ember',
  fadeH: 'ui-fade-h',
  corner: 'ui-corner',
} as const;

export const UI_SLICE = { keycap: 16, brush: 64 } as const;
