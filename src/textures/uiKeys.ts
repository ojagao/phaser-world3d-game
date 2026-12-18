// UI 用の手続きテクスチャのキー (REV9 2-2)。UI 層は textures を import できないので、同じ文字列を
// src/ui/widgets/textureKeys.ts にも持つ (textureKeys.test.ts が一致を確かめる)。
// 札、パネル、チップ、吊り提灯のテクスチャは持たない (改訂9b: カードで囲まない)。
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

/** NineSlice の切れ目 (px)。textureKeys.ts と同じ値。 */
export const UI_SLICE = { keycap: 16, brush: 64 } as const;
