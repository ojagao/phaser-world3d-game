// 空のパノラマ 3 枚 (C-5): tex-sky-night / tex-sky-fog / tex-sky-dawn。
// 中央が −z 方向、上端が真上。縦の中央 (v = 0.5) が地平線で、地平線の色 = そのときのフォグの色。地平線より下は地平線の色で塗る。
import type Phaser from 'phaser';
import { TEX } from '../config/assets';
import { DAWN, FOG_NIGHT, NIGHT } from '../config/palette';
import { clamp01, smoothstep } from '../shared/math';
import { css, seededRandom, softDisc, type Ctx2D } from './canvasUtil';

export interface SkySpec { readonly key: string; readonly w: number; readonly h: number; readonly zenith: number; readonly horizon: number }

export const SKY_SPECS = {
  night: { key: TEX.skyNight, w: 2048, h: 1024, zenith: NIGHT.skyZenith, horizon: NIGHT.fog },
  fog: { key: TEX.skyFog, w: 1024, h: 512, zenith: FOG_NIGHT.skyZenith, horizon: FOG_NIGHT.fog },
  dawn: { key: TEX.skyDawn, w: 1024, h: 512, zenith: DAWN.skyZenith, horizon: DAWN.fog },
} as const satisfies Record<string, SkySpec>;

/** 光の進む向き (World3D に渡す向き) から、その光源がある方向の (u, v)。方位 a = atan2(x, −z)、仰角 e = atan2(y, hypot(x, z))。 */
export function moonUv(lightDir: { readonly x: number; readonly y: number; readonly z: number }): { readonly u: number; readonly v: number } {
  const x = -lightDir.x;
  const y = -lightDir.y;
  const z = -lightDir.z;
  const a = Math.atan2(x, -z);
  const e = Math.atan2(y, Math.hypot(x, z));
  return { u: 0.5 + a / (2 * Math.PI), v: 0.5 - e / Math.PI };
}

function mixHex(a: number, b: number, t: number): number {
  const ch = (shift: number): number => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** 天頂 → 地平線のグラデーションと、地平線より下のベタ塗り。 */
function drawBase(ctx: Ctx2D, spec: SkySpec): void {
  const horizonY = spec.h / 2;
  const g = ctx.createLinearGradient(0, 0, 0, horizonY);
  g.addColorStop(0, css(spec.zenith));
  g.addColorStop(0.55, css(mixHex(spec.zenith, spec.horizon, 0.3)));
  g.addColorStop(1, css(spec.horizon));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, spec.w, horizonY);
  ctx.fillStyle = css(spec.horizon);
  ctx.fillRect(0, horizonY, spec.w, spec.h - horizonY);
}

/** 薄い雲の帯。地平線の手前で消える。左右の端をまたぐ分は反対側にも描く。 */
function drawClouds(ctx: Ctx2D, spec: SkySpec, seed: number, count: number, color: number, alpha: number, bandTop: number, bandBottom: number): void {
  const rand = seededRandom(seed);
  for (let i = 0; i < count; i++) {
    const x = rand() * spec.w;
    const y = (bandTop + rand() * (bandBottom - bandTop)) * spec.h;
    const rx = spec.w * (0.06 + rand() * 0.1);
    const ry = spec.h * (0.006 + rand() * 0.012);
    const a = alpha * (0.5 + rand() * 0.5);
    for (const dx of [-spec.w, 0, spec.w]) {
      ctx.save();
      ctx.translate(x + dx, y);
      ctx.scale(rx, ry);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, css(color, a));
      g.addColorStop(1, css(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
  }
}

/** 飾りが地平線に近づくほど地平線の色へ戻し、地平線の色 = フォグの色を厳密に守る。地平線より下は塗り直す。 */
function settleHorizon(ctx: Ctx2D, spec: SkySpec): void {
  const horizonY = spec.h / 2;
  const bandTop = horizonY - spec.h * 0.07;
  const g = ctx.createLinearGradient(0, bandTop, 0, horizonY);
  g.addColorStop(0, css(spec.horizon, 0));
  g.addColorStop(1, css(spec.horizon, 1));
  ctx.fillStyle = g;
  ctx.fillRect(0, bandTop, spec.w, horizonY - bandTop);
  ctx.fillStyle = css(spec.horizon);
  ctx.fillRect(0, horizonY, spec.w, spec.h - horizonY);
}

function drawStars(ctx: Ctx2D, spec: SkySpec): void {
  const rand = seededRandom(1717);
  const horizonY = spec.h / 2;
  for (let i = 0; i < 900; i++) {
    const x = Math.floor(rand() * spec.w);
    const y = Math.floor(rand() * horizonY * 0.97);
    const fade = 1 - smoothstep(horizonY * 0.6, horizonY * 0.97, y);
    const b = 0.25 + 0.75 * Math.pow(rand(), 3);
    const tint = rand() < 0.2 ? 0xffe6c0 : rand() < 0.4 ? 0xc0d4ff : 0xffffff;
    const size = rand() < 0.12 ? 2 : 1;
    ctx.fillStyle = css(tint, clamp01(b * fade));
    ctx.fillRect(x, y, size, size);
    if (size === 2 && b > 0.6) softDisc(ctx, x + 1, y + 1, 7, 0.25 * fade, tint);
  }
}

function drawMoon(ctx: Ctx2D, spec: SkySpec, haloColor: number, haloAlpha: number, disc: boolean): void {
  const { u, v } = moonUv(NIGHT.moonDir);
  const x = u * spec.w;
  const y = v * spec.h;
  const scale = spec.w / 2048;
  softDisc(ctx, x, y, 170 * scale, haloAlpha, haloColor, 0.2);
  softDisc(ctx, x, y, 60 * scale, haloAlpha * 1.6, haloColor, 0.5);
  if (!disc) return;
  const r = 24 * scale;
  ctx.fillStyle = css(0xf2eedc);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = css(0xb8b6a8, 0.45);
  for (const [dx, dy, rr] of [[-0.3, -0.2, 0.3], [0.25, 0.25, 0.22], [0.2, -0.35, 0.16]] as const) {
    ctx.beginPath(); ctx.arc(x + dx * r, y + dy * r, rr * r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawSun(ctx: Ctx2D, spec: SkySpec): void {
  const { u, v } = moonUv(DAWN.sunDir);
  const x = u * spec.w;
  const y = v * spec.h;
  softDisc(ctx, x, y, 190, 0.55, 0xffd9a0, 0.2);
  softDisc(ctx, x, y, 70, 0.8, 0xffe8b8, 0.5);
  ctx.fillStyle = css(0xfff4d8);
  ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI * 2); ctx.fill();
}

const DRAWERS: Readonly<Record<keyof typeof SKY_SPECS, (ctx: Ctx2D, spec: SkySpec) => void>> = {
  night: (ctx, spec) => {
    drawBase(ctx, spec);
    drawStars(ctx, spec);
    drawMoon(ctx, spec, NIGHT.moonColor, 0.22, true);
    drawClouds(ctx, spec, 31, 16, 0x3a4a78, 0.12, 0.36, 0.485);
    settleHorizon(ctx, spec);
  },
  fog: (ctx, spec) => {
    drawBase(ctx, spec);
    drawMoon(ctx, spec, 0x8a96b8, 0.16, false);
    drawClouds(ctx, spec, 47, 10, 0x2c3650, 0.18, 0.3, 0.485);
    settleHorizon(ctx, spec);
  },
  dawn: (ctx, spec) => {
    drawBase(ctx, spec);
    drawClouds(ctx, spec, 59, 14, 0xffc4a0, 0.28, 0.2, 0.485);
    drawClouds(ctx, spec, 61, 8, 0x7a6a9a, 0.18, 0.08, 0.3);
    drawSun(ctx, spec);
    settleHorizon(ctx, spec);
  },
};

export function createSkyTextures(scene: Phaser.Scene): void {
  for (const name of Object.keys(SKY_SPECS) as (keyof typeof SKY_SPECS)[]) {
    const spec = SKY_SPECS[name];
    if (scene.textures.exists(spec.key)) continue;
    const tex = scene.textures.createCanvas(spec.key, spec.w, spec.h);
    if (tex === null) throw new Error(`テクスチャを作れませんでした: ${spec.key}`);
    DRAWERS[name](tex.context, spec);
    tex.refresh();
  }
}
