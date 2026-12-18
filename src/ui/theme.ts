// UI の見た目の定数 (C-8)。Phaser に依存しない。
import { PLAYER_COLORS, TEAM_COLORS } from '../config/palette';

/** 書体 (REV9 2-2)。見出しは明朝、本文はゴシック。 */
export const FONT = {
  serif: '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif',
  sans: '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", "Noto Sans JP", sans-serif',
} as const;

/** 色 (0xRRGGBB)。文字は text (生成り、主) / ash (灰、補足) / shu (朱、選択と強調) の 3 色。 */
export const COLOR = {
  text: 0xf4ead8,
  stroke: 0x05080f,
  dim: 0x8a90a0,
  disabled: 0x6a6e7a,
  line: 0x3a4a6a,
  gain: 0xffc824,
  warn: 0xffc824,
  danger: 0xff3b30,
  win: 0xfff0c8,
  tideDone: 0x3fa9ff,
  tideNext: 0xffd070,
  tideTodo: 0x2a3a58,
  flame: 0xff9a40,
  ghost: 0xa8bcff,
  /** 灰 (補足の文字)。生成り (COLOR.text) / 灰 / 朱 の 3 色で文字を塗り分ける (REV9 2-1)。 */
  ash: 0x9aa0b0,
  /** 濃紺 (メニューや HUD の背景のグラデーション、文字の縁取り)。 */
  aiDeep: 0x0b1326,
  /** 朱。強調色はこの 1 色。 */
  shu: 0xe8452c,
  /** 金 (灯気の区切りの光)。 */
  kin: 0xe3b04b,
} as const;

/** 文字サイズ (px)。最小は 20 (C-8)。 */
export const FONT_SIZE = { small: 20, body: 24, label: 28, header: 44, banner: 64, title: 92 } as const;

/** 画面の切り替え (実時間の秒)。 */
export const SCREEN_FADE = { duration: 0.18, slide: 28 } as const;

/** 余白 (px)。tag = 画面外のタグを縁から離す距離。 */
export const MARGIN = { screen: 32, tag: 34 } as const;

/**
 * HUD の四隅のまとまりの寸法 (px)。枠は描かない。頭上タグが避ける矩形の計算にも使う。
 */
export const PANEL = { w: 270, h: 78, gap: 8, edge: 16 } as const;

export const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
export const playerColor = (id: number): number => PLAYER_COLORS[id] ?? COLOR.text;
/** チームの色 (白 / 紫)。チームは 0 か 1 だけ。個人色とは別。 */
export const teamColor = (team: number): number => TEAM_COLORS[team === 0 ? 0 : 1];
