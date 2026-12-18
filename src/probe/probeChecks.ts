// プローブの純粋な部分 (F-2、G-9)。Phaser に依存しない (phaser は import type だけ)。
// 項目 id、結果の型、画素の読み出しと比較、投影の換算の補助、graybox の配置、判定の関数を持つ。
import type Phaser from 'phaser';
import { NIGHT, PLAYER_COLORS } from '../config/palette';
import { ISLAND_SIZE, TERRAIN_HEIGHT, VIEW_H, VIEW_W } from '../config/world';
import { cameraPosition, textureToScreen, type CameraPose } from '../shared/cameraMath';
import { heightAt, normalAt } from '../sim/heightfield';
import { makeTestIsland } from '../sim/testing';
import type { IslandData, Vec3 } from '../sim/types';

export interface ProbeCheck { readonly id: string; readonly ok: boolean; readonly detail: string }
export interface ProbeSummary { readonly requiredOk: boolean; readonly failedRequired: readonly string[]; readonly missingRequired: readonly string[] }

/** G-9 の必須項目 (perf は記録のみだが、実行されたことを必須とする)。 */
export const REQUIRED_CHECK_IDS = [
  'boot-clean', 'canvas-frames', 'height-match', 'terrain-uv', 'project-map', 'emit-at', 'tiled-lights',
  'fog-read', 'water-order', 'ring-decal', 'all-on', 'graybox', 'perf',
] as const;
export const OPTIONAL_CHECK_IDS = [
  'sky-moon', 'sky-swap', 'water-look', 'depth-near', 'atlas-bleed', 'atlas-repeat', 'mipmap', 'audio-unlock',
] as const;

export function makeCheck(id: string, ok: boolean, detail: string): ProbeCheck {
  return { id, ok, detail };
}

export function summarizeChecks(checks: readonly ProbeCheck[]): ProbeSummary {
  const byId = new Map(checks.map((c) => [c.id, c]));
  const failedRequired = REQUIRED_CHECK_IDS.filter((id) => byId.get(id)?.ok === false);
  const missingRequired = REQUIRED_CHECK_IDS.filter((id) => !byId.has(id));
  return { requiredOk: failedRequired.length === 0 && missingRequired.length === 0, failedRequired, missingRequired };
}

// ---- 色 ----
export interface Rgb { readonly r: number; readonly g: number; readonly b: number }

export function hexToRgb(hex: number): Rgb {
  return { r: (hex >> 16) & 0xff, g: (hex >> 8) & 0xff, b: hex & 0xff };
}
export function rgbToHex(c: Rgb): number {
  const ch = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  return (ch(c.r) << 16) | (ch(c.g) << 8) | ch(c.b);
}
/** RGB のユークリッド距離 (0〜441)。 */
export function colorDistance(a: Rgb, b: Rgb): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}
/** 相対輝度 (Rec.709 の係数。0〜255)。 */
export function luminance(c: Rgb): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}
export function rgbText(c: Rgb | null): string {
  return c === null ? '範囲外' : `#${rgbToHex(c).toString(16).padStart(6, '0')}`;
}

// ---- 画素 ----
export interface PixelFrame { readonly width: number; readonly height: number; readonly data: ArrayLike<number> }

function rgbAt(f: PixelFrame, col: number, row: number): Rgb | null {
  const x = Math.round(col);
  if (x < 0 || x >= f.width || row < 0 || row >= f.height) return null;
  const i = (row * f.width + x) * 4;
  return { r: f.data[i] ?? 0, g: f.data[i + 1] ?? 0, b: f.data[i + 2] ?? 0 };
}
/** 左上が原点で、行が上から並ぶ配列 (PNG、Canvas)。 */
export function pixelAtTopDown(f: PixelFrame, x: number, y: number): Rgb | null {
  return rgbAt(f, x, Math.round(y));
}
/** 左上が原点の座標で、行が下から並ぶ配列 (WebGL の readPixels) から読む。 */
export function pixelAtBottomUp(f: PixelFrame, x: number, y: number): Rgb | null {
  return rgbAt(f, x, f.height - 1 - Math.round(y));
}

// ---- 投影 ----
/** NDC (−1〜1、y は上が +) を World3D のテクスチャ内のピクセル (左上が原点) へ。 */
export function ndcToTexturePx(ndc: { readonly x: number; readonly y: number }, texW: number, texH: number): { readonly x: number; readonly y: number } {
  return { x: (ndc.x * 0.5 + 0.5) * texW, y: (0.5 - ndc.y * 0.5) * texH };
}
/** G-6 の onScreen。 */
export function isOnScreen(screenX: number, screenY: number, depth: number): boolean {
  return depth > 0 && screenX >= 0 && screenX <= VIEW_W && screenY >= 0 && screenY <= VIEW_H;
}

// ---- graybox ----
/** 箱の足元の位置。y は heightOf(x, z) (既定は 0。円錐の島の四隅と z = +24 は裾の外なので 0)。 */
export function grayboxTargets(kind: 'corners' | 'frontBack', heightOf: (x: number, z: number) => number = () => 0): readonly Vec3[] {
  const xz: readonly (readonly [number, number])[] = kind === 'corners'
    ? [[-16, -16], [16, -16], [-16, 16], [16, 16]]
    : [[0, 24], [-12, -5], [0, -5], [12, -5]];
  return xz.map(([x, z]) => ({ x, y: heightOf(x, z), z }));
}

export interface ScreenRect { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

export function boxScreenRect(points: readonly { readonly x: number; readonly y: number }[]): ScreenRect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}
/** ラベルが箱の真上に接している (中心が箱の横幅の内側、下端が箱の上端から gap 以内) か。 */
export function labelTouchesBox(label: ScreenRect, box: ScreenRect, gap: number): boolean {
  const cx = (label.left + label.right) / 2;
  const inside = cx >= box.left && cx <= box.right;
  return inside && label.bottom >= box.top - gap && label.top <= box.bottom;
}

/** 箱の中心と、その内側の4点 (色を読む位置)。 */
export function worldSamplePoints(center: Vec3, size: number): readonly Vec3[] {
  const d = size * 0.3;
  return [center, ...[[-d, -d], [d, -d], [-d, d], [d, d]].map(([dx, dz]) => ({ x: center.x + (dx ?? 0), y: center.y, z: center.z + (dz ?? 0) }))];
}
/** 中心から半径 radius の水平な円周上の count 点。 */
export function sampleRing(center: Vec3, radius: number, count: number): readonly Vec3[] {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return { x: center.x + Math.cos(a) * radius, y: center.y, z: center.z + Math.sin(a) * radius };
  });
}

// ---- 数値 ----
export function summarizeNumbers(values: readonly number[]): { readonly mean: number; readonly min: number; readonly max: number; readonly stddev: number } {
  if (values.length === 0) return { mean: 0, min: 0, max: 0, stddev: 0 };
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return { mean, min: Math.min(...values), max: Math.max(...values), stddev: Math.sqrt(variance) };
}

export function verifyHeightMatch(
  pairs: readonly { readonly expected: number; readonly actual: number }[], tolerance: number,
): { readonly ok: boolean; readonly maxError: number; readonly count: number } {
  const maxError = pairs.reduce((m, p) => Math.max(m, Math.abs(p.expected - p.actual)), 0);
  return { ok: pairs.length > 0 && maxError <= tolerance, maxError, count: pairs.length };
}

/** 水面の模様の固定: スクロールを +x/8 にして止まるか、−x/8 で止まるか (どちらか一方だけが正しい)。 */
export function scrollSignVerdict(r: { readonly plusKeepsPattern: boolean; readonly minusKeepsPattern: boolean }): { readonly ok: boolean; readonly sign: '+' | '-' | '?'; readonly detail: string } {
  if (r.plusKeepsPattern && !r.minusKeepsPattern) return { ok: true, sign: '+', detail: 'setTextureScroll(+x/8) で模様が止まる (設計どおりの符号)' };
  if (r.minusKeepsPattern && !r.plusKeepsPattern) return { ok: true, sign: '-', detail: 'setTextureScroll(−x/8) で模様が止まる (設計と逆の符号)' };
  return { ok: false, sign: '?', detail: '符号を判定できない (両方、またはどちらも止まらない)' };
}

// ---- ブラウザ側の補助 (Phaser は型だけ。値は ProbeScene.ts が渡す) ----
export type World = Phaser.GameObjects.World3D;
export interface GrabbedFrame { readonly width: number; readonly height: number; at(x: number, y: number): Rgb | null }
export interface ConsoleEntry { readonly stage: string; readonly type: string; readonly text: string }

/** 各項目が使う実行環境。ProbeScene が実装する。 */
export interface ProbeCtx {
  readonly scene: Phaser.Scene;
  /** World3D を作る (表示は 1332×750 に固定。scale は描画先の倍率)。項目の終わりに自動で破棄する。 */
  world(scale?: number): World;
  dispose(world: World): void;
  nextFrames(n: number): Promise<void>;
  /** 次に描いた直後の画面 (1280×720) の画素を読む。 */
  grab(): Promise<GrabbedFrame>;
  /** 次に描いた直後の画面を PNG の dataURL として __PROBE__.images[id] に残す (目視用)。 */
  capture(id: string): Promise<void>;
  /** 最初から今までに集めた console の error / warn / pageerror。 */
  consoleEntries(): readonly ConsoleEntry[];
  /** E2E が PNG で再確認する位置と期待色 (hold モードで使う)。 */
  expectPoint(label: string, x: number, y: number, hex: number): void;
}
export interface ProbeStage { readonly id: string; run(ctx: ProbeCtx): Promise<readonly ProbeCheck[]> }

const DEG = Math.PI / 180;

export function makePose(focus: Vec3, distance: number, pitchDeg = 58, yawDeg = 0, fovDeg = 40): CameraPose {
  return { focusX: focus.x, focusY: focus.y, focusZ: focus.z, yaw: yawDeg * DEG, pitch: pitchDeg * DEG, distance, fov: fovDeg * DEG };
}
/** A-6 の式でカメラを置く (角度はラジアンで持ち、Phaser の fov は度で渡す)。 */
export function applyPose(w: World, pose: CameraPose): void {
  const p = cameraPosition(pose);
  w.camera.setPosition(p.x, p.y, p.z).lookAt(pose.focusX, pose.focusY, pose.focusZ);
  w.camera.fov = pose.fov / DEG;
  w.camera.update();
}
/** G-6 の換算: ワールド座標 → ゲーム画面 (1280×720) の座標。camera.update() 済みであること。 */
export function toScreen(w: World, p: Vec3): { readonly x: number; readonly y: number; readonly depth: number; readonly onScreen: boolean } {
  const v = w.camera.project(p.x, p.y, p.z);
  const s = textureToScreen(v.x, v.y, w.x, w.y, w.displayWidth, w.displayHeight, w.width, w.height);
  return { x: s.x, y: s.y, depth: v.z, onScreen: isOnScreen(s.x, s.y, v.z) };
}
/** p の投影位置の画素と期待色 hex の距離 (読めなければ Infinity)。位置と色は E2E の再確認用に記録する。 */
export function distanceAt(ctx: ProbeCtx, frame: GrabbedFrame, w: World, p: Vec3, hex: number, label: string): number {
  const s = toScreen(w, p);
  ctx.expectPoint(label, s.x, s.y, hex);
  const c = frame.at(s.x, s.y);
  return c === null ? Number.POSITIVE_INFINITY : colorDistance(c, hexToRgb(hex));
}
export function colorAt(frame: GrabbedFrame, w: World, p: Vec3): Rgb | null {
  const s = toScreen(w, p);
  return frame.at(s.x, s.y);
}
export const fmt = (v: number, digits = 1): string => (Number.isFinite(v) ? v.toFixed(digits) : '∞');

/** プローブ用テクスチャの色 (アトラスのフレーム名と同じ)。 */
export const PC = {
  red: 0xe02020, green: 0x20c040, blue: 0x2040e0, yellow: 0xf0d020, gray: 0x505058, dark: 0x0c141c, ring: 0x40ff80, mark: 0xff00ff,
} as const;
/** C-5 の空の月の位置: 向き dir (月へ向かう向き) → パノラマの (u, v)。中央が −z、上端が真上。 */
export function moonUv(dir: Vec3): { readonly u: number; readonly v: number } {
  const azimuth = Math.atan2(dir.x, -dir.z);
  const elevation = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
  return { u: 0.5 + azimuth / (2 * Math.PI), v: 0.5 - elevation / Math.PI };
}

export const COLOR_TOLERANCE = 60;
export const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
export const heightRows = (island: IslandData): number[][] =>
  Array.from({ length: island.rows }, (_, r) => Array.from(island.heights.subarray(r * island.cols, (r + 1) * island.cols)));
export const sampleIsland = (): IslandData => makeTestIsland({ kind: 'cone' });
export function groundBox(w: World, x: number, z: number, size: number, hex: number): void {
  w.addBox(x, size / 2, z, size, size, size, 'probe-atlas', 'white').setTint(hex).setLighting(false);
}
export function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Phaser.Textures.CanvasTexture {
  const tex = scene.textures.createCanvas(key, w, h);
  if (tex === null) throw new Error(`createCanvas に失敗しました: ${key}`);
  draw(tex.context);
  tex.refresh();
  return tex;
}
export function addTerrain(w: World, island: IslandData, frame: string): Phaser.GameObjects.Terrain3D {
  return w.addTerrain(0, 0, 0, ISLAND_SIZE, TERRAIN_HEIGHT, ISLAND_SIZE, heightRows(island), 'probe-atlas', frame).setLighting(false);
}
const stage = (id: string, run: ProbeStage['run']): ProbeStage => ({ id, run });
const near = (a: Rgb | null, hex: number, tol = COLOR_TOLERANCE): boolean => a !== null && colorDistance(a, hexToRgb(hex)) <= tol;

// ---- water-order ----
const LEVEL = 2;
const RING_POINT: Vec3 = { x: 2.25, y: LEVEL + 0.03, z: -22 };

async function ringLuminance(ctx: ProbeCtx, mode: 'design' | 'naive' | 'none'): Promise<number> {
  const w = ctx.world();
  w.setSky('probe-sky-night');
  addTerrain(w, sampleIsland(), 'dark');
  const water = w.addPlane(0, LEVEL, 0, 900, 900, 'probe-water').setTransparent().setAlpha(0.8).setTextureRepeat(112.5).setReflection(0.35).setTint(NIGHT.water);
  w.addPlane(0, LEVEL + 0.03, -22, 6, 6, 'probe-atlas', 'ring').setBlendMode('ADD').setLighting(false);
  const pose = makePose({ x: 0, y: LEVEL, z: -8 }, 50);
  applyPose(w, pose);
  if (mode === 'design') water.setPosition(cameraPosition(pose).x, LEVEL, cameraPosition(pose).z - 250);   // yaw 0: 前方向の水平成分は (0, −1)
  if (mode === 'none') water.setVisible(false);
  await ctx.nextFrames(3);
  const c = colorAt(await ctx.grab(), w, RING_POINT);
  ctx.dispose(w);
  return c === null ? 0 : luminance(c);
}

async function scrollSign(ctx: ProbeCtx): Promise<ReturnType<typeof scrollSignVerdict>> {
  const w = ctx.world(0.5);
  w.setBackgroundColor(0x000000);
  const plane = w.addPlane(0, 0, 0, 8, 8, 'probe-split').setLighting(false).setTextureRepeat(1);
  applyPose(w, makePose({ x: 0, y: 0, z: 0 }, 20));
  const sample = async (cx: number, scroll: number): Promise<Rgb | null> => {
    plane.setPosition(cx, 0, 0).setTextureScroll(scroll, 0);
    await ctx.nextFrames(2);
    return colorAt(await ctx.grab(), w, { x: 3, y: 0, z: 0 });
  };
  const base = await sample(0, 0);
  const plus = await sample(2, 0.25);
  const minus = await sample(2, -0.25);
  ctx.dispose(w);
  const same = (c: Rgb | null): boolean => base !== null && c !== null && colorDistance(c, base) <= COLOR_TOLERANCE;
  return scrollSignVerdict({ plusKeepsPattern: same(plus), minusKeepsPattern: same(minus) });
}

const waterOrder = stage('water-order', async (ctx) => {
  const [design, naive, none] = [await ringLuminance(ctx, 'design'), await ringLuminance(ctx, 'naive'), await ringLuminance(ctx, 'none')];
  const ratio = none > 0 ? design / none : 0;
  const sign = await scrollSign(ctx);
  const ok = ratio >= 0.8 && sign.ok;
  return [makeCheck('water-order', ok, `リング輝度: 水面を前方250uに置く ${fmt(design)} / 水を消す ${fmt(none)} (比 ${fmt(ratio, 2)}、基準0.8以上)、島の中心に置いた場合 ${fmt(naive)} (比 ${fmt(none > 0 ? naive / none : 0, 2)}) | ${sign.detail}`)];
});

// ---- ring-decal ----
const RING_R = 0.75;
function placeRing(d: Phaser.GameObjects.Mesh3D, island: IslandData, x: number, z: number): Vec3 {
  const y = heightAt(island, x, z);
  const n = normalAt(island, x, z);
  d.setPosition(x, y, z).lookAt(x - n.x, y - n.y, z - n.z);
  return { x, y: heightAt(island, x, z + RING_R), z: z + RING_R };   // 斜面は x だけに傾くので、z 方向の点は輪の帯の上
}

/**
 * 比較用 (G-9 ring-decal): 同じ斜面に glow なし / glow 0.4 のリングを並べて帯の画素色を記録する (本作は glow を付けない)。
 * デカールに glow を付けた World3D を破棄したあと、後続の World3D が何も描かなくなることがあるので、必ず最後に実行する。
 * 最後に、後続の World3D が描けるかも確かめて記録する。
 */
async function ringGlowCompare(ctx: ProbeCtx): Promise<string> {
  const ramp = makeTestIsland({ kind: 'ramp', slopeDeg: 30 });
  const w = ctx.world();
  addTerrain(w, ramp, 'gray');
  applyPose(w, makePose({ x: 0, y: 4.5, z: 0 }, 36));
  w.setGlow(2, 1, 0.25);
  const plain = w.addDecal(0, 0, 0, 0, 1, 0, 2, 'probe-atlas', 'ring', 0).setLighting(false);
  const glowing = w.addDecal(0, 0, 0, 0, 1, 0, 2, 'probe-atlas', 'ring', 0).setLighting(false).setGlow(0.4);
  const a = placeRing(plain, ramp, -4, 0);
  const b = placeRing(glowing, ramp, 4, 0);
  await ctx.nextFrames(3);
  const f = await ctx.grab();
  const text = `glow なし ${rgbText(colorAt(f, w, a))} / setGlow(0.4) ${rgbText(colorAt(f, w, b))}`;
  ctx.dispose(w);
  const probe = ctx.world(0.5);
  groundBox(probe, 0, 0, 2, PC.red);
  applyPose(probe, makePose({ x: 0, y: 1, z: 0 }, 12));
  await ctx.nextFrames(3);
  const after = colorAt(await ctx.grab(), probe, { x: 0, y: 1, z: 0 });
  return `${text}。破棄後に作った World3D の描画: ${near(after, PC.red) ? '正常' : '空になる (この環境)'}`;
}

const ringDecalGlow = stage('ring-decal-glow', async (ctx) => [makeCheck('ring-decal-glow', true, await ringGlowCompare(ctx))]);

const ringDecal = stage('ring-decal', async (ctx) => {
  const w = ctx.world();
  const ramp = makeTestIsland({ kind: 'ramp', slopeDeg: 30 });
  addTerrain(w, ramp, 'gray');
  const decal = w.addDecal(0, 0, 0, 0, 1, 0, 2, 'probe-atlas', 'ring', 0).setLighting(false);
  applyPose(w, makePose({ x: 0, y: 4.5, z: 0 }, 36));
  let good = 0;
  let worst = 0;
  for (let i = 0; i < 30; i++) {
    const p = placeRing(decal, ramp, 5 * Math.sin(i * 0.35), 3 * Math.cos(i * 0.5));
    const d = distanceAt(ctx, await ctx.grab(), w, p, PC.ring, `ring #${i}`);
    worst = Math.max(worst, d);
    if (d <= COLOR_TOLERANCE + 10) good += 1;
  }
  return [makeCheck('ring-decal', good === 30, `30フレーム中 ${good} フレームで輪の色 (最大色差 ${fmt(worst)}、許容 ${COLOR_TOLERANCE + 10}) | glow 付きとの比較は ring-decal-glow (最後に実行)`)];
});

// ---- all-on と perf ----
const EMITTER_FRAMES = ['white', 'white', 'yellow', 'green', 'blue', 'red', 'white', 'white', 'yellow', 'white', 'white', 'white', 'white'];

function buildAllOn(ctx: ProbeCtx, scale: number): World {
  const w = ctx.world(scale);
  const m = NIGHT.moonDir;
  w.setSky('probe-sky-night').setFog(NIGHT.fog, 45, 125).setDirectionalLight(m.x, m.y, m.z, NIGHT.moonColor, NIGHT.moonIntensity);
  w.setShadows(56, 2048, 0.6);
  w.shadowTarget = { x: 0, y: 0, z: 0 };
  w.setGlow(2, 1, 0.17).setTiledLights(16);
  const island = sampleIsland();
  w.addTerrain(0, 0, 0, ISLAND_SIZE, TERRAIN_HEIGHT, ISLAND_SIZE, heightRows(island), 'probe-terrain');
  w.addPlane(0, -0.05, 0, 400, 400, 'probe-atlas', 'white').setTint(NIGHT.seabed).setCastShadow(false);
  w.addPlane(0, 250 * 0 + 2.5, -250, 900, 900, 'probe-water').setTransparent().setAlpha(0.8).setTextureRepeat(112.5).setReflection(0.35).setTint(NIGHT.water);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    w.addLight(Math.cos(a) * 14, 3.5, Math.sin(a) * 14, 4, 0xffd9a0, 1.4);
    if (i % 4 === 0) w.addSphere(Math.cos(a) * 14, 3, Math.sin(a) * 14, 0.4, 'probe-atlas', 'white', 8).setTint(0xffa030).setLighting(false).setGlow(0.8);
    if (i % 2 === 0) w.addDecal(Math.cos(a) * 10, heightAt(island, Math.cos(a) * 10, Math.sin(a) * 10) + 0.02, Math.sin(a) * 10, 0, 1, 0, 2, 'probe-atlas', 'ring', 0).setLighting(false);
  }
  PLAYER_COLORS.forEach((hex, i) => w.addBox(-6 + i * 4, 4, 0, 0.9, 1.5, 0.9, 'probe-atlas', 'white').setTint(hex).setLighting(false).setGlow(0.55));
  EMITTER_FRAMES.forEach((frame, i) => w.addParticles(-12 + i * 2, 2, 0, 'probe-atlas', {
    frame, blendMode: i % 2 === 0 ? 'ADD' : 'NORMAL', glow: i % 3 === 0 ? 0.8 : 0, emitting: true, frequency: 40, lifespan: { min: 400, max: 900 },
    speed: { min: 1, max: 4 }, spread: 180, size: { start: 0.3, end: 0.05 }, alpha: { start: 1, end: 0 }, maxParticles: 120,
  }));
  applyPose(w, makePose({ x: 0, y: 0.8, z: 0 }, 40));
  return w;
}

const allOn = stage('all-on', async (ctx) => {
  const before = ctx.consoleEntries().length;
  const w = buildAllOn(ctx, 1.5);
  await ctx.nextFrames(30);
  await ctx.capture('all-on');
  const msgs = ctx.consoleEntries().slice(before);
  const info = `meshes=${w.meshes.length}、lights=${w.lights.length}、emitters=${w.emitters.length}、tiled=${String(w.tiledLights)}、lightsDropped=${w.lightsDropped}、drawCalls=${w.drawCalls}`;
  return [makeCheck('all-on', msgs.length === 0 && w.emitters.length === 13, msgs.length === 0 ? `倍率1.5で30フレーム、console 出力なし | ${info}` : `console 出力 ${msgs.length} 件: ${msgs.map((m) => m.text).join(' / ').slice(0, 240)}`)];
});

const perf = stage('perf', async (ctx) => {
  const lines: string[] = [];
  for (const scale of [1.0, 1.5, 2.0]) {
    const w = buildAllOn(ctx, scale);
    await ctx.nextFrames(10);
    const times: number[] = [];
    const startedAt = performance.now();
    let last = startedAt;
    while (times.length < 40 && performance.now() - startedAt < 12000) {
      await ctx.nextFrames(1);
      const now = performance.now();
      times.push(now - last);
      last = now;
    }
    const s = summarizeNumbers(times);
    lines.push(`x${scale}: 平均 ${fmt(s.mean)}ms (${fmt(1000 / Math.max(s.mean, 1e-6), 0)}fps、${times.length}フレーム) drawCalls=${w.drawCalls}`);
    ctx.dispose(w);
  }
  return [makeCheck('perf', true, `${lines.join(' | ')} (記録のみ。実機のGPUは PROBE_RESULTS.md を参照)`)];
});

// ---- sky-moon ----
async function moonCenterColor(ctx: ProbeCtx, key: string, u: number, v: number, dir: Vec3): Promise<Rgb | null> {
  canvasTexture(ctx.scene, key, 1024, 512, (g) => {
    g.fillStyle = '#181c30';
    g.fillRect(0, 0, 1024, 512);
    g.fillStyle = css(PC.mark);
    g.beginPath();
    g.arc(u * 1024, v * 512, 14, 0, Math.PI * 2);
    g.fill();
  });
  const w = ctx.world(0.5);
  w.setSky(key);
  w.camera.setPosition(0, 0, 0).lookAt(dir.x, dir.y, dir.z);
  w.camera.fov = 40;
  w.camera.update();
  await ctx.nextFrames(3);
  const c = (await ctx.grab()).at(VIEW_W / 2, VIEW_H / 2);
  ctx.dispose(w);
  ctx.scene.textures.remove(key);
  return c;
}

async function shadowDirection(ctx: ProbeCtx): Promise<{ readonly ok: boolean; readonly text: string }> {
  const w = ctx.world();
  const m = NIGHT.moonDir;
  w.setAmbientColor(0x181c28).setDirectionalLight(m.x, m.y, m.z, 0xffffff, 1).setShadows(32, 1024, 1);
  w.shadowTarget = { x: 0, y: 0, z: 0 };
  w.addPlane(0, 0, 0, 80, 80, 'probe-atlas', 'white').setCastShadow(false);
  w.addBox(0, 2, 0, 2, 4, 2, 'probe-atlas', 'white');
  applyPose(w, makePose({ x: 0, y: 0, z: 0 }, 30));
  await ctx.nextFrames(4);
  const f = await ctx.grab();
  const t = 3 / -m.y;   // 高さ3の点の影の位置 = 光の進む向きへ延ばす
  const dark = colorAt(f, w, { x: m.x * t, y: 0, z: m.z * t });
  const lit = colorAt(f, w, { x: -m.x * t, y: 0, z: -m.z * t });
  ctx.dispose(w);
  const ratio = dark !== null && lit !== null && luminance(lit) > 0 ? luminance(dark) / luminance(lit) : 1;
  return { ok: ratio < 0.7, text: `影の側/反対側の輝度比 ${fmt(ratio, 2)} (基準 0.7 未満)` };
}

const skyMoon = stage('sky-moon', async (ctx) => {
  const m = NIGHT.moonDir;
  const dir: Vec3 = { x: -m.x, y: -m.y, z: -m.z };
  const { u, v } = moonUv(dir);
  const direct = await moonCenterColor(ctx, 'probe-sky-moon', u, v, dir);
  const mirrored = near(direct, PC.mark) ? null : await moonCenterColor(ctx, 'probe-sky-moon-m', 1 - u, v, dir);
  const shadow = await shadowDirection(ctx);
  const skyOk = near(direct, PC.mark);
  const uText = skyOk ? 'C-5 の式の u で月の方向が画面中央に来る' : `u が合わない (中央 ${rgbText(direct)}。左右反転の u=1−u なら ${near(mirrored, PC.mark) ? '合う → 式の符号を反転する' : '合わない'})`;
  return [makeCheck('sky-moon', skyOk && shadow.ok, `${uText} | ${shadow.text}`)];
});

// ---- sky-swap ----
const skySwap = stage('sky-swap', async (ctx) => {
  const w = ctx.world(0.5);
  w.addPlane(0, 0, 0, 900, 900, 'probe-atlas', 'white').setReflection(1).setLighting(false);
  applyPose(w, makePose({ x: 0, y: 1, z: 0 }, 30, 10));
  const read = async (key: string): Promise<{ sky: Rgb | null; water: Rgb | null }> => {
    w.setSky(key);
    await ctx.nextFrames(3);
    const f = await ctx.grab();
    return { sky: f.at(VIEW_W / 2, 60), water: f.at(VIEW_W / 2, VIEW_H - 60) };
  };
  const a = await read('probe-sky-a');
  const b = await read('probe-sky-b');
  ctx.dispose(w);
  const dSky = a.sky && b.sky ? colorDistance(a.sky, b.sky) : 0;
  const dWater = a.water && b.water ? colorDistance(a.water, b.water) : 0;
  return [makeCheck('sky-swap', dSky >= 60 && dWater >= 30, `setSky の切替で 空の色差 ${fmt(dSky)}、水面の反射の色差 ${fmt(dWater)} (基準 空60 / 反射30以上)`)];
});

// ---- water-look ----
const waterLook = stage('water-look', async (ctx) => {
  const w = ctx.world();
  const island = sampleIsland();
  w.setSky('probe-sky-night').setFog(NIGHT.fog, 45, 125).setDirectionalLight(NIGHT.moonDir.x, NIGHT.moonDir.y, NIGHT.moonDir.z, NIGHT.moonColor, NIGHT.moonIntensity);
  w.setTiledLights(16);
  w.addTerrain(0, 0, 0, ISLAND_SIZE, TERRAIN_HEIGHT, ISLAND_SIZE, heightRows(island), 'probe-terrain');
  w.addPlane(0, 0, -250, 900, 900, 'probe-water').setTransparent().setAlpha(0.8).setTextureRepeat(112.5).setReflection(0.35).setTint(NIGHT.water).setPosition(0, 1.5, -230);
  w.addDecal(-8, 0.3, 14, 0, 1, 0, 3, 'probe-atlas', 'ring', 0).setLighting(false);
  w.addLight(8, 1.5 + 1.2, 14, 4, 0xffd9a0, 1.4);
  applyPose(w, makePose({ x: 0, y: 1, z: 6 }, 36));
  await ctx.nextFrames(4);
  await ctx.capture('water-look');
  const f = await ctx.grab();
  const lit = colorAt(f, w, { x: 8, y: 1.5, z: 14 });
  const far = colorAt(f, w, { x: 0, y: 1.5, z: 6 });
  ctx.dispose(w);
  const ok = lit !== null && far !== null && luminance(lit) > luminance(far);
  return [makeCheck('water-look', ok, `水位+1.2u・半径4のライト直下の水面 ${rgbText(lit)} (輝度 ${fmt(lit ? luminance(lit) : 0)}) / 離れた水面 ${rgbText(far)} (輝度 ${fmt(far ? luminance(far) : 0)})。目視用: images["water-look"]`)];
});

// ---- depth-near ----
const depthNear = stage('depth-near', async (ctx) => {
  const w = ctx.world();
  w.setBackgroundColor(0x000000);
  w.addBox(0, 1, 0, 2, 2, 2, 'probe-atlas', 'gray').setLighting(false);
  w.addBox(0, 1.025, 0, 0.8, 2.05, 0.8, 'probe-atlas', 'red').setLighting(false);
  const top: Vec3 = { x: 0, y: 2.05, z: 0 };
  let flicker = 0;
  for (let i = 0; i < 20; i++) {
    applyPose(w, makePose({ x: (i % 5) * 0.02, y: 2, z: (i % 3) * 0.02 }, 60));
    const d = distanceAt(ctx, await ctx.grab(), w, top, PC.red, `depth #${i}`);
    if (d > COLOR_TOLERANCE) flicker += 1;
  }
  return [makeCheck('depth-near', flicker === 0, `near=1、距離60u、高さ差 0.05u の面: 20フレーム中 ちらつき ${flicker} フレーム (カメラを±0.04u 揺らして確認)`)];
});

// ---- atlas-bleed ----
const BLEED = 0x6080c0;
function surfacePoints(center: Vec3, r: number, view: Vec3, count: number): Vec3[] {
  const len = Math.hypot(view.x, view.y, view.z);
  const n = { x: view.x / len, y: view.y / len, z: view.z / len };
  const a = Math.abs(n.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const t1 = { x: n.y * a.z - n.z * a.y, y: n.z * a.x - n.x * a.z, z: n.x * a.y - n.y * a.x };
  const l1 = Math.hypot(t1.x, t1.y, t1.z);
  const u = { x: t1.x / l1, y: t1.y / l1, z: t1.z / l1 };
  const v = { x: n.y * u.z - n.z * u.y, y: n.z * u.x - n.x * u.z, z: n.x * u.y - n.y * u.x };
  return Array.from({ length: count }, (_, i) => {
    const ang = (i / count) * Math.PI * 2;
    const s = Math.sin(1.0);   // 視線から約57°離れた輪 (球の縁に近い側)
    const dir = { x: n.x * Math.cos(1.0) + (u.x * Math.cos(ang) + v.x * Math.sin(ang)) * s, y: n.y * Math.cos(1.0) + (u.y * Math.cos(ang) + v.y * Math.sin(ang)) * s, z: n.z * Math.cos(1.0) + (u.z * Math.cos(ang) + v.z * Math.sin(ang)) * s };
    return { x: center.x + dir.x * r, y: center.y + dir.y * r, z: center.z + dir.z * r };
  });
}

async function sphereMatches(ctx: ProbeCtx, key: string): Promise<{ hit: number; total: number }> {
  const w = ctx.world();
  w.setBackgroundColor(0x000000);
  const center: Vec3 = { x: 0, y: 2, z: 0 };
  w.addSphere(center.x, center.y, center.z, 2, key, 'f', 16).setLighting(false);
  const pose = makePose(center, 60);
  applyPose(w, pose);
  await ctx.nextFrames(3);
  const f = await ctx.grab();
  const cam = cameraPosition(pose);
  const pts = surfacePoints(center, 2, { x: cam.x - center.x, y: cam.y - center.y, z: cam.z - center.z }, 16);
  const hit = pts.filter((p) => near(colorAt(f, w, p), BLEED, 40)).length;
  ctx.dispose(w);
  return { hit, total: pts.length };
}

async function latheSeam(ctx: ProbeCtx): Promise<{ hit: number; total: number }> {
  const w = ctx.world();
  w.setBackgroundColor(0x000000);
  w.createLathe('probe-lathe', [0, 0, 1, 0, 1, 3, 0, 3], 12);
  w.addMesh(0, 0, 0, 'probe-lathe', 'probe-bleed', 'f').setLighting(false).setRotation(0, Math.PI, 0);   // 継ぎ目 (−z 側) をカメラ側 (+z) へ
  applyPose(w, makePose({ x: 0, y: 1.5, z: 0 }, 60));
  await ctx.nextFrames(3);
  const f = await ctx.grab();
  const pts = [0.4, 1, 1.6, 2.2, 2.8].map((y) => ({ x: 0, y, z: 1 }));
  const hit = pts.filter((p) => near(colorAt(f, w, p), BLEED, 40)).length;
  ctx.dispose(w);
  return { hit, total: pts.length };
}

const atlasBleed = stage('atlas-bleed', async (ctx) => {
  canvasTexture(ctx.scene, 'probe-bleed', 128, 128, (g) => { g.fillStyle = css(BLEED); g.fillRect(0, 0, 128, 128); }).add('f', 0, 8, 8, 112, 112);
  canvasTexture(ctx.scene, 'probe-naive', 128, 128, (g) => { g.fillStyle = css(BLEED); g.fillRect(8, 8, 112, 112); }).add('f', 0, 8, 8, 112, 112);
  const safe = await sphereMatches(ctx, 'probe-bleed');
  const naive = await sphereMatches(ctx, 'probe-naive');
  const seam = await latheSeam(ctx);
  const ok = safe.hit === safe.total && seam.hit === seam.total;
  return [makeCheck('atlas-bleed', ok, `縁を塗り伸ばしたフレームの球 ${safe.hit}/${safe.total}、lathe の継ぎ目 ${seam.hit}/${seam.total} (比較: 塗り伸ばさない場合 ${naive.hit}/${naive.total})`)];
});

// ---- atlas-repeat ----
const atlasRepeat = stage('atlas-repeat', async (ctx) => {
  const w = ctx.world(0.5);
  w.setBackgroundColor(0x000000);
  w.addPlane(0, 0, 0, 8, 8, 'probe-atlas', 'half').setLighting(false).setTextureRepeat(2);
  applyPose(w, makePose({ x: 0, y: 0, z: 0 }, 20));
  await ctx.nextFrames(3);
  const f = await ctx.grab();
  const names: [string, number][] = [['赤', PC.red], ['青', PC.blue], ['緑', PC.green], ['黄', PC.yellow], ['灰', PC.gray]];
  const colors = [-3, -1, 1, 3].map((x) => colorAt(f, w, { x, y: 0, z: 0 }));
  const seq = colors.map((c) => {
    const best = names.map(([n, hex]) => ({ n, d: c === null ? Infinity : colorDistance(c, hexToRgb(hex)) })).sort((p, q) => p.d - q.d)[0];
    return best !== undefined && best.d <= COLOR_TOLERANCE ? best.n : '?';
  }).join('');
  ctx.dispose(w);
  return [makeCheck('atlas-repeat', true, `half (左赤・右青) に setTextureRepeat(2): x=−3,−1,1,3 の色 ${seq} (${colors.map(rgbText).join(' ')}) → ${seq === '赤青赤青' ? 'フレーム内で繰り返す' : 'フレームの外まで巻き込む (アトラスのフレームには repeat を使わない)'}`)];
});

// ---- mipmap ----
function checkerDraw(g: CanvasRenderingContext2D): void {
  const img = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const v = (x + y) % 2 === 0 ? 0 : 255;
      img.data.set([v, v, v, 255], (y * 256 + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
}
async function patchDeviation(ctx: ProbeCtx): Promise<{ readonly stddev: number; readonly mean: number }> {
  await ctx.nextFrames(3);
  const f = await ctx.grab();
  const lums: number[] = [];
  for (let dy = -6; dy < 6; dy++) for (let dx = -6; dx < 6; dx++) { const c = f.at(VIEW_W / 2 + dx, VIEW_H / 2 + dy); if (c) lums.push(luminance(c)); }
  return summarizeNumbers(lums);
}
const mipmap = stage('mipmap', async (ctx) => {
  const tex = canvasTexture(ctx.scene, 'probe-checker', 256, 256, checkerDraw);
  const w = ctx.world(0.5);
  w.setBackgroundColor(0x000000);
  w.addPlane(0, 0, 0, 40, 40, 'probe-checker').setLighting(false).setTextureRepeat(20);
  applyPose(w, makePose({ x: 0, y: 0, z: 0 }, 60));
  const first = await patchDeviation(ctx);
  checkerDraw(tex.context);
  tex.refresh();
  const second = await patchDeviation(ctx);
  ctx.dispose(w);
  ctx.scene.textures.remove('probe-checker');
  const drawn = first.mean > 20 && second.mean > 20;   // 何も描かれていない (真っ黒) と標準偏差が 0 になるので除く
  return [makeCheck('mipmap', drawn && first.stddev < 25 && second.stddev < 25, `1px の市松を遠くから見た輝度の標準偏差 ${fmt(first.stddev)} (refresh 後 ${fmt(second.stddev)})、平均輝度 ${fmt(first.mean)}。ミップマップが無ければ約127、あれば0に近い`)];
});

// ---- audio-unlock ----
const audioUnlock = stage('audio-unlock', async (ctx) => {
  const warned = ctx.consoleEntries().filter((e) => /AudioContext/i.test(e.text));
  const has = typeof AudioContext === 'function';
  return [makeCheck('audio-unlock', warned.length === 0, `起動時に AudioContext を作らず、AudioContext の警告 ${warned.length} 件 (コンストラクタ ${has ? 'あり' : 'なし'})。パッドのボタンだけでの resume() は実機で手動確認 (本プローブは生成しない)`)];
});

export const STAGES_B: readonly ProbeStage[] = [waterOrder, ringDecal, allOn, perf, skyMoon, skySwap, waterLook, depthNear, atlasBleed, atlasRepeat, mipmap, audioUnlock, ringDecalGlow];
/** G-9 の表にない補助項目 (最後に実行する)。 */
export const EXTRA_CHECK_IDS = ['ring-decal-glow'] as const;
