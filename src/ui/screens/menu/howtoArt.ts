// あそびかたの図を描く小さな部品。図は線と印とキーキャップで描き、枠で囲まない。
import type Phaser from 'phaser';
import { COLOR } from '../../theme';
import { makeNote, type LabelCell } from '../../widgets';

export type G = Phaser.GameObjects.Graphics;
export type Parent = Phaser.GameObjects.Container;

/** 図の色 (島の土、水)。 */
export const ART = { sand: 0xb39a6a, sandShade: 0x7d6a48, water: COLOR.tideDone, next: COLOR.tideNext } as const;

/** 矢じり付きの矢印。 */
export function arrow(g: G, x1: number, y1: number, x2: number, y2: number, color: number = COLOR.text, width = 3): void {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const head = 11;
  g.lineStyle(width, color, 1).lineBetween(x1, y1, x2 - Math.cos(a) * head * 0.6, y2 - Math.sin(a) * head * 0.6);
  g.fillStyle(color, 1).fillTriangle(
    x2, y2,
    x2 - Math.cos(a - 0.5) * head * 1.4, y2 - Math.sin(a - 0.5) * head * 1.4,
    x2 - Math.cos(a + 0.5) * head * 1.4, y2 - Math.sin(a + 0.5) * head * 1.4,
  );
}

/** 点線 (水平)。 */
export function dashed(g: G, x1: number, x2: number, y: number, color: number, width = 3): void {
  for (let x = x1; x < x2; x += 16) g.lineStyle(width, color, 1).lineBetween(x, y, Math.min(x + 9, x2), y);
}

/** 広がる輪 (奥義、爆ぜ)。 */
export function rings(g: G, cx: number, cy: number, radii: readonly number[], color: number): void {
  radii.forEach((r, i) => g.lineStyle(3, color, 0.95 - i * 0.28).strokeCircle(cx, cy, r));
}

/** 図の中の言葉 (補足の段、生成り)。(x, y) は左上。center のときは x が中心。 */
export function tag(scene: Phaser.Scene, parent: Parent, x: number, y: number, text: string, center = false): LabelCell {
  return makeNote(scene, parent, x, y, text, { color: COLOR.text, originX: center ? 0.5 : 0 });
}

/** 鐘 (潮の合図)。 */
export function bell(g: G, x: number, y: number): void {
  g.fillStyle(COLOR.kin, 1).fillTriangle(x - 14, y + 12, x + 14, y + 12, x, y - 12).fillRect(x - 15, y + 10, 30, 5).fillCircle(x, y + 19, 4);
}
