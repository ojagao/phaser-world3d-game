// アトラスのデカール、足元リング、葦のビルボード。縁は alpha で溶かす (透明のまま空ける)。
import { FRAME } from '../config/assets';
import { css, seededRandom, softDisc, type Ctx2D, type FrameDrawer } from './canvasUtil';

const centerOf = (r: { x: number; y: number; w: number; h: number }): { cx: number; cy: number } => ({ cx: r.x + r.w / 2, cy: r.y + r.h / 2 });

/** 焦げ跡: 暗い煤の不定形。 */
const scorch: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  const rand = seededRandom(5);
  softDisc(ctx, cx, cy, rect.w * 0.46, 0.85, 0x14100c, 0.5);
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2;
    const d = rect.w * (0.12 + rand() * 0.22);
    softDisc(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, rect.w * (0.1 + rand() * 0.1), 0.6, 0x1c1610, 0.4);
  }
};

/** 水しぶき: 白い中心の飛沫と、放射状の滴。 */
const splash: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  const rand = seededRandom(13);
  softDisc(ctx, cx, cy, rect.w * 0.3, 0.9, 0xffffff, 0.5);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rand() * 0.3;
    const d = rect.w * (0.26 + rand() * 0.18);
    softDisc(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, rect.w * (0.035 + rand() * 0.04), 1, 0xffffff, 0.6);
  }
};

/** 細い輪。 */
const ring: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  const r = rect.w * 0.44;
  ctx.strokeStyle = css(0xffffff, 0.35);
  ctx.lineWidth = 11;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = css(0xffffff, 1);
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
};

const dot: FrameDrawer = (ctx, rect) => {
  const { cx, cy } = centerOf(rect);
  softDisc(ctx, cx, cy, rect.w / 2, 1, 0xffffff, 0.55);
};

function drawRing(ctx: Ctx2D, rect: { x: number; y: number; w: number; h: number }, dashes: number): void {
  const { cx, cy } = centerOf(rect);
  const r = rect.w * 0.4;
  ctx.lineCap = 'round';
  for (const [width, alpha] of [[rect.w * 0.12, 0.3], [rect.w * 0.07, 1]] as const) {
    ctx.strokeStyle = css(0xffffff, alpha);
    ctx.lineWidth = width;
    if (dashes === 0) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); continue; }
    for (let i = 0; i < dashes; i++) {
      const a = (i / dashes) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(cx, cy, r, a, a + (Math.PI * 2 * 0.55) / dashes); ctx.stroke();
    }
  }
}

const ringSolid: FrameDrawer = (ctx, rect) => drawRing(ctx, rect, 0);
const ringDash: FrameDrawer = (ctx, rect) => drawRing(ctx, rect, 14);

/** 葦の1本: 根元 (x0, 底) から先端 (x1, y1) へ細くなる曲線の葉。 */
function reedBlade(ctx: Ctx2D, x0: number, bottom: number, x1: number, y1: number, width: number, bend: number): void {
  const g = ctx.createLinearGradient(0, bottom, 0, y1);
  g.addColorStop(0, css(0x3a5a36));
  g.addColorStop(1, css(0xa6c07e));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x0 - width, bottom);
  ctx.quadraticCurveTo(x0 - width * 0.6 + bend, (bottom + y1) / 2, x1, y1);
  ctx.quadraticCurveTo(x0 + width * 0.6 + bend, (bottom + y1) / 2, x0 + width, bottom);
  ctx.closePath();
  ctx.fill();
}

const reedA: FrameDrawer = (ctx, rect) => {
  const rand = seededRandom(21);
  const bottom = rect.y + rect.h - 2;
  for (let i = 0; i < 4; i++) {
    const x0 = rect.x + rect.w * (0.3 + rand() * 0.4);
    const lean = (rand() - 0.5) * rect.w * 0.7;
    reedBlade(ctx, x0, bottom, x0 + lean, rect.y + 4 + rand() * rect.h * 0.3, 5 + rand() * 3, lean * 0.4);
  }
};

/** ガマ: 細い茎と茶色の穂。葉も数枚。 */
const reedB: FrameDrawer = (ctx, rect) => {
  const bottom = rect.y + rect.h - 2;
  const cx = rect.x + rect.w / 2;
  reedBlade(ctx, cx - 8, bottom, cx - 18, rect.y + rect.h * 0.3, 5, -4);
  reedBlade(ctx, cx + 8, bottom, cx + 17, rect.y + rect.h * 0.38, 5, 4);
  ctx.strokeStyle = css(0x5a7a46);
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(cx, bottom); ctx.quadraticCurveTo(cx - 2, rect.y + rect.h * 0.5, cx + 1, rect.y + rect.h * 0.2); ctx.stroke();
  ctx.fillStyle = css(0x6b4a2c);
  ctx.beginPath(); ctx.ellipse(cx + 1, rect.y + rect.h * 0.2, 7, 18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = css(0x8a6a44);
  ctx.beginPath(); ctx.ellipse(cx, rect.y + rect.h * 0.17, 2.8, 10, 0, 0, Math.PI * 2); ctx.fill();
};

export const decalDrawers: Readonly<Record<string, FrameDrawer>> = {
  [FRAME.dScorch]: scorch,
  [FRAME.dSplash]: splash,
  [FRAME.dRing]: ring,
  [FRAME.dDot]: dot,
  [FRAME.ringSolid]: ringSolid,
  [FRAME.ringDash]: ringDash,
  [FRAME.reedA]: reedA,
  [FRAME.reedB]: reedB,
};
