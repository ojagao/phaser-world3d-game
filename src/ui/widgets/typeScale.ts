// 文字の 3 段 (REV9 2-1)。題 = 明朝 56〜72、項目 = ゴシック太字 28〜34、補足 = ゴシック 20〜22 (薄い色)。純粋。
export type Tier = 'title' | 'item' | 'note';

export const TIER = {
  title: { min: 56, max: 72, def: 64 },
  item: { min: 28, max: 34, def: 30 },
  note: { min: 20, max: 22, def: 22 },
} as const satisfies Readonly<Record<Tier, { min: number; max: number; def: number }>>;

/** 段の範囲に丸めた大きさ (px)。size 省略で既定。 */
export function tierSize(tier: Tier, size?: number): number {
  const t = TIER[tier];
  const v = size === undefined ? t.def : size;
  return Math.min(t.max, Math.max(t.min, Math.round(v)));
}

/** 縁取りの太さ (px)。背景のグラデーションを助けて、枠なしでも読ませる。 */
export function tierStroke(size: number): number {
  return Math.max(3, Math.round(size / 12));
}
