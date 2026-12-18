// アトラスのパーティクルとビルボードの光 (白基調。粒の色は emitter の tint で決める)。透明のまま空ける。
import { FRAME } from '../config/assets';
import { css, seededRandom, softDisc, softStreak, type FrameDrawer } from './canvasUtil';

const centerOf = (r: { x: number; y: number; w: number; h: number }): { cx: number; cy: number } => ({ cx: r.x + r.w / 2, cy: r.y + r.h / 2 });

const soft: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  softDisc(ctx, cx, cy, rect.w / 2, 1, 0xffffff, 0.3);
};

/** 十字の光条 (縦横を長く、斜めを短く)。 */
const spark: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  const r = rect.w / 2;
  softStreak(ctx, cx, cy, r, r * 0.1, 0);
  softStreak(ctx, cx, cy, r, r * 0.1, Math.PI / 2);
  softStreak(ctx, cx, cy, r * 0.5, r * 0.07, Math.PI / 4, 0xffffff, 0.6);
  softStreak(ctx, cx, cy, r * 0.5, r * 0.07, -Math.PI / 4, 0xffffff, 0.6);
  softDisc(ctx, cx, cy, r * 0.4, 1, 0xffffff, 0.5);
};

/** 不定形の煙: 淡い玉を重ねる。 */
const smoke: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  const rand = seededRandom(71);
  for (let i = 0; i < 11; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * rect.w * 0.2;
    softDisc(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, rect.w * (0.17 + rand() * 0.1), 0.42, 0xffffff, 0.2);
  }
};

/** しずく: 上が尖った涙形と、小さな光。 */
const drop: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  const r = rect.w * 0.26;
  ctx.fillStyle = css(0xffffff, 0.95);
  ctx.beginPath();
  ctx.moveTo(cx, cy - rect.h * 0.4);
  ctx.bezierCurveTo(cx + r * 0.9, cy - rect.h * 0.1, cx + r * 1.4, cy + r * 0.5, cx, cy + r * 1.3);
  ctx.bezierCurveTo(cx - r * 1.4, cy + r * 0.5, cx - r * 0.9, cy - rect.h * 0.1, cx, cy - rect.h * 0.4);
  ctx.fill();
  softDisc(ctx, cx, cy, rect.w * 0.45, 0.25);
};

/** 火の粉: 小さく鋭い核と、短い尾の光。 */
const ember: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  softDisc(ctx, cx, cy, rect.w / 2, 0.55, 0xffffff, 0.15);
  softDisc(ctx, cx, cy, rect.w * 0.2, 1, 0xffffff, 0.7);
};

/** 5つの光条の星。 */
const star: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  const r = rect.w / 2 - 1;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, css(0xffffff, 1));
  g.addColorStop(0.6, css(0xffffff, 0.75));
  g.addColorStop(1, css(0xffffff, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.28;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  softDisc(ctx, cx, cy, r * 0.5, 0.6);
};

/** 放射状の光 (ビルボード用の光芒)。中心が明るく、淡い放射状の筋が付く。 */
const corona: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  const r = rect.w / 2;
  softDisc(ctx, cx, cy, r, 0.9, 0xffffff, 0.12);
  for (let i = 0; i < 12; i++) softStreak(ctx, cx, cy, r * (i % 2 === 0 ? 1 : 0.7), r * 0.05, (i * Math.PI) / 6, 0xffffff, 0.35);
  softDisc(ctx, cx, cy, r * 0.22, 1, 0xffffff, 0.6);
};

export const particleDrawers: Readonly<Record<string, FrameDrawer>> = {
  [FRAME.pSoft]: soft,
  [FRAME.pSpark]: spark,
  [FRAME.pSmoke]: smoke,
  [FRAME.pDrop]: drop,
  [FRAME.pEmber]: ember,
  [FRAME.pStar]: star,
  [FRAME.corona]: corona,
};
