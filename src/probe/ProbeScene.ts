// プローブ (F-2、G-9): ?probe=1 で開く1画面。World3D を実機で動かし、結果を window.__PROBE__ に出す。
// 本番コードからは import されない (main.ts が import.meta.glob で遅延読み込みする)。
// このファイルは実行環境 (Game の生成、画素の読み出し、結果の表示) と前半の項目を持つ。後半は probeChecks.ts の STAGES_B。
import Phaser from 'phaser';
import { CAMERA } from '../config/feel/camera';
import { FOG_NIGHT, NIGHT, PLAYER_COLORS } from '../config/palette';
import { DEPTH, ISLAND_SIZE, TERRAIN_HEIGHT, VIEW_H, VIEW_W, WORLD_H, WORLD_W } from '../config/world';
import { desiredPlayPose, projectToNdc, textureToScreen } from '../shared/cameraMath';
import { nextRange, seedRng } from '../shared/rng';
import type { UrlParams } from '../shared/urlParams';
import { heightAt } from '../sim/heightfield';
import { makeTestIsland } from '../sim/testing';
import type { IslandData, Vec3 } from '../sim/types';
import {
  COLOR_TOLERANCE, EXTRA_CHECK_IDS, OPTIONAL_CHECK_IDS, PC, REQUIRED_CHECK_IDS, STAGES_B, applyPose, boxScreenRect, canvasTexture, colorAt,
  colorDistance, css, distanceAt, fmt, groundBox, grayboxTargets, hexToRgb, heightRows, labelTouchesBox, luminance, makeCheck, makePose,
  ndcToTexturePx, pixelAtBottomUp, rgbText, sampleIsland, summarizeChecks, toScreen, verifyHeightMatch,
  type ConsoleEntry, type GrabbedFrame, type PixelFrame, type ProbeCheck, type ProbeCtx, type ProbeStage, type World,
} from './probeChecks';

interface ProbeGlobal {
  done: boolean;
  checks: ProbeCheck[];
  renderer: string;
  consoleLog: ConsoleEntry[];
  images: Record<string, string>;
  holdPoints: { label: string; x: number; y: number; hex: number }[];
  glErrors: { stage: string; code: number }[];
  hold: string | null;
}
declare global {
  interface Window { __PROBE__?: ProbeGlobal }
}

// ---- console の記録 (boot-clean と all-on が使う) ----
const consoleLog: ConsoleEntry[] = [];
let currentStage = 'boot';

function tapConsole(): void {
  const push = (type: string, args: readonly unknown[]): void => {
    consoleLog.push({ stage: currentStage, type, text: args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ') });
  };
  for (const type of ['error', 'warn'] as const) {
    const original = console[type].bind(console);
    console[type] = (...args: unknown[]): void => { push(type, args); original(...args); };
  }
  window.addEventListener('error', (e) => push('pageerror', [e.message]));
  window.addEventListener('unhandledrejection', (e) => push('unhandledrejection', [e.reason]));
}

// ---- テクスチャ (すべて Canvas。外部ファイルなし) ----
type Ctx2D = CanvasRenderingContext2D;
function drawAtlas(g: Ctx2D): void {
  const solid: [number, number][] = [[0, PC.red], [64, PC.green], [128, PC.blue], [192, PC.yellow], [256, PC.gray], [320, 0xffffff], [384, PC.dark]];
  for (const [x, hex] of solid) { g.fillStyle = css(hex); g.fillRect(x, 0, 64, 64); }
  g.fillStyle = css(PC.red); g.fillRect(448, 0, 32, 64);
  g.fillStyle = css(PC.blue); g.fillRect(480, 0, 32, 64);
  g.strokeStyle = css(PC.ring); g.lineWidth = 32;
  g.beginPath(); g.arc(64, 192, 48, 0, Math.PI * 2); g.stroke();   // ring: 半径 32〜64 の帯 (外側は透明)
}
function addAtlasFrames(tex: Phaser.Textures.CanvasTexture): void {
  const names = ['red', 'green', 'blue', 'yellow', 'gray', 'white', 'dark', 'half'];
  names.forEach((n, i) => tex.add(n, 0, i * 64, 0, 64, 64));
  tex.add('ring', 0, 0, 128, 128, 128);
}
function drawGradientSky(g: Ctx2D, w: number, h: number, zenith: number, horizon: number): void {
  const grad = g.createLinearGradient(0, 0, 0, h / 2);
  grad.addColorStop(0, css(zenith)); grad.addColorStop(1, css(horizon));
  g.fillStyle = grad; g.fillRect(0, 0, w, h / 2);
  g.fillStyle = css(horizon); g.fillRect(0, h / 2, w, h / 2);
}
function drawWaterNoise(g: Ctx2D): void {
  g.fillStyle = '#8898a8'; g.fillRect(0, 0, 256, 256);
  let s = seedRng(11);
  for (let i = 0; i < 160; i++) {
    const [x, s1] = nextRange(s, 0, 256); const [y, s2] = nextRange(s1, 0, 256); const [l, s3] = nextRange(s2, 100, 200);
    s = s3; g.fillStyle = `rgba(${l},${l + 20},${l + 40},0.5)`; g.beginPath(); g.arc(x, y, 14, 0, Math.PI * 2); g.fill();
  }
}

/** 全項目が使うテクスチャを作る。moon は空の月の位置 (C-5) の印を描く向き。 */
export function createProbeTextures(scene: Phaser.Scene): void {
  const atlas = canvasTexture(scene, 'probe-atlas', 512, 256, drawAtlas);
  addAtlasFrames(atlas);
  canvasTexture(scene, 'probe-split', 64, 64, (g) => { g.fillStyle = css(PC.red); g.fillRect(0, 0, 32, 64); g.fillStyle = css(PC.blue); g.fillRect(32, 0, 32, 64); });
  canvasTexture(scene, 'probe-terrain', 256, 256, (g) => {
    g.fillStyle = '#303038'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = css(PC.red); g.fillRect(0, 0, 64, 64);
    g.fillStyle = css(PC.blue); g.fillRect(192, 192, 64, 64);
  });
  canvasTexture(scene, 'probe-water', 256, 256, drawWaterNoise);
  canvasTexture(scene, 'probe-sky-fog', 1024, 512, (g) => drawGradientSky(g, 1024, 512, FOG_NIGHT.skyZenith, FOG_NIGHT.fog));
  canvasTexture(scene, 'probe-sky-night', 1024, 512, (g) => drawGradientSky(g, 1024, 512, 0x050814, NIGHT.skyHorizon));
  canvasTexture(scene, 'probe-sky-a', 128, 64, (g) => { g.fillStyle = '#802020'; g.fillRect(0, 0, 128, 64); });
  canvasTexture(scene, 'probe-sky-b', 128, 64, (g) => { g.fillStyle = '#2040a0'; g.fillRect(0, 0, 128, 64); });
}

// ---- 実行環境 ----
class ProbeScene extends Phaser.Scene {
  private readonly worlds: World[] = [];
  private readonly out: ProbeGlobal;
  private readonly hold: string | null;
  private readonly only: readonly string[] | null;

  constructor(hold: string | null, out: ProbeGlobal) {
    super('ProbeScene');
    this.only = hold === null ? null : hold.split(',');
    this.hold = this.only === null ? null : (this.only[this.only.length - 1] ?? null);
    this.out = out;
  }

  create(): void {
    if (this.renderer.type !== Phaser.WEBGL) {
      this.finish([makeCheck('boot-clean', false, 'WebGL が使えません')]);
      return;
    }
    const gl = (this.renderer as Phaser.Renderer.WebGL.WebGLRenderer).gl;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.out.renderer = info ? `${String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))} / ${String(gl.getParameter(info.UNMASKED_VENDOR_WEBGL))}` : String(gl.getParameter(gl.RENDERER));
    createProbeTextures(this);
    void this.runAll();
  }

  private get gl(): WebGL2RenderingContext | WebGLRenderingContext {
    return (this.renderer as Phaser.Renderer.WebGL.WebGLRenderer).gl;
  }

  private makeCtx(): ProbeCtx {
    return {
      scene: this,
      world: (scale = 1) => this.createWorld(scale),
      dispose: (w) => this.disposeWorld(w),
      nextFrames: (n) => this.nextFrames(n),
      grab: () => this.grab(),
      capture: (id) => this.capture(id),
      consoleEntries: () => consoleLog,
      expectPoint: (label, x, y, hex) => { this.out.holdPoints.push({ label, x, y, hex }); },
    };
  }

  private createWorld(scale: number): World {
    const w = this.add.world3D(VIEW_W / 2, VIEW_H / 2, Math.round(WORLD_W * scale), Math.round(WORLD_H * scale));
    w.setDisplaySize(WORLD_W, WORLD_H).setDepth(DEPTH.world);
    w.camera.near = 1;
    w.setAmbientColor(NIGHT.ambient).setBackgroundColor(NIGHT.background);
    this.worlds.push(w);
    return w;
  }

  private disposeWorld(w: World): void {
    if (this.hold === currentStage) return;   // hold モードでは、その項目の World3D を画面に残す
    const i = this.worlds.indexOf(w);
    if (i >= 0) this.worlds.splice(i, 1);
    w.destroy();
  }

  private nextFrames(n: number): Promise<void> {
    return new Promise((resolve) => {
      let left = n;
      const tick = (): void => {
        left -= 1;
        if (left <= 0) resolve();
        else this.renderer.once(Phaser.Renderer.Events.POST_RENDER, tick);
      };
      this.renderer.once(Phaser.Renderer.Events.POST_RENDER, tick);
    });
  }

  private grab(): Promise<GrabbedFrame> {
    return new Promise((resolve) => {
      this.renderer.once(Phaser.Renderer.Events.POST_RENDER, () => {
        const gl = this.gl;
        const width = gl.drawingBufferWidth;
        const height = gl.drawingBufferHeight;
        const data = new Uint8Array(width * height * 4);
        // Phaser が別のフレームバッファを束ねたまま POST_RENDER に来ることがあるので、画面 (既定) のバッファから読む
        const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
        gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
        const frame: PixelFrame = { width, height, data };
        resolve({ width, height, at: (x, y) => pixelAtBottomUp(frame, (x * width) / VIEW_W, (y * height) / VIEW_H) });
      });
    });
  }

  private capture(id: string): Promise<void> {
    return new Promise((resolve) => {
      this.renderer.once(Phaser.Renderer.Events.POST_RENDER, () => {
        this.out.images[id] = this.game.canvas.toDataURL('image/png');
        resolve();
      });
    });
  }

  private async runStage(stage: ProbeStage): Promise<readonly ProbeCheck[]> {
    currentStage = stage.id;
    this.out.holdPoints.length = 0;
    try {
      return await stage.run(this.makeCtx());
    } catch (error) {
      const text = error instanceof Error ? `${error.message}` : String(error);
      console.error(`プローブ項目 ${stage.id} が例外で終了しました:`, error);
      return [makeCheck(stage.id, false, `例外: ${text}`)];
    } finally {
      [...this.worlds].forEach((w) => this.disposeWorld(w));
    }
  }

  private async runAll(): Promise<void> {
    const all = [...STAGES_A, ...STAGES_B];
    const order: readonly string[] = [...REQUIRED_CHECK_IDS, ...OPTIONAL_CHECK_IDS, ...EXTRA_CHECK_IDS];
    const stages = order.map((id) => all.find((s) => s.id === id)).filter((s): s is ProbeStage => s !== undefined)
      .filter((s) => this.only === null || this.only.includes(s.id));
    for (const stage of stages) {
      this.showProgress(stage.id);
      const checks = await this.runStage(stage);
      this.out.checks.push(...checks);
      const glError = this.gl.getError();
      if (glError !== 0) this.out.glErrors.push({ stage: stage.id, code: glError });
      if (this.gl.isContextLost()) {
        this.out.checks.push(makeCheck('gl-context', false, `${stage.id} の後に WebGL コンテキストが失われた (以降の項目は信頼できない)`));
        break;
      }
    }
    currentStage = 'report';
    this.finish([]);
  }

  private showProgress(id: string): void {
    this.children.getAll().filter((o) => o.name === 'progress').forEach((o) => o.destroy());
    this.add.text(16, 16, `プローブ実行中… ${id} (完了 ${this.out.checks.length} 件)`, { fontSize: '20px', color: '#f4ead8' }).setName('progress').setDepth(DEPTH.hud);
  }

  private finish(extra: readonly ProbeCheck[]): void {
    this.out.checks.push(...extra);
    this.children.getAll().filter((o) => o.name === 'progress').forEach((o) => o.destroy());
    if (this.hold === null) this.showReport();
    this.out.done = true;
  }

  private showReport(): void {
    const sum = summarizeChecks(this.out.checks);
    this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x101828, 1).setDepth(DEPTH.screens);
    const head = `プローブ結果: 必須 ${sum.requiredOk ? 'すべて OK' : `NG (${[...sum.failedRequired, ...sum.missingRequired].join(', ')})`}\n${this.out.renderer}`;
    const rows = this.out.checks.map((c) => `${c.ok ? 'OK' : 'NG'}  ${c.id}  ${c.detail}`.slice(0, 118));
    this.add.text(16, 12, [head, ...rows].join('\n'), {
      fontSize: '14px', color: '#f4ead8', wordWrap: { width: VIEW_W - 32 }, lineSpacing: 3,
    }).setDepth(DEPTH.screens + 1);
  }
}

// ---- 前半の項目 ----
const bootClean: ProbeStage = {
  id: 'boot-clean',
  async run(ctx) {
    const w = ctx.world(0.5);
    groundBox(w, 0, 0, 1, PC.red);
    applyPose(w, makePose({ x: 0, y: 0.5, z: 0 }, 12));
    await ctx.nextFrames(30);
    const msgs = ctx.consoleEntries();
    ctx.dispose(w);
    const text = msgs.map((m) => `[${m.type}] ${m.text}`).join(' / ').slice(0, 300);
    return [makeCheck('boot-clean', msgs.length === 0, msgs.length === 0 ? '起動から30フレームの間、console の error / warn なし' : text)];
  },
};

const canvasFrames: ProbeStage = {
  id: 'canvas-frames',
  async run(ctx) {
    const w = ctx.world();
    w.setBackgroundColor(0x000000);
    w.addPlane(0, 0, 0, 80, 80, 'probe-atlas', 'gray').setLighting(false);
    w.addBox(-6, 0.75, 0, 1.5, 1.5, 1.5, 'probe-atlas', 'red').setLighting(false);
    w.addBillboard(-2, 0, 0, 'probe-atlas', 'green').setSize(2, 2).setLighting(false);
    w.addDecal(2, 0.02, 0, 0, 1, 0, 3, 'probe-atlas', 'blue', 0).setLighting(false);
    const emitter = w.addParticles(0, 0, 0, 'probe-atlas', {
      frame: 'yellow', emitting: false, lifespan: 600000, speed: 0, size: { start: 2, end: 2 }, alpha: { start: 1, end: 1 }, maxParticles: 20,
    });
    emitter.emitParticle(6, 6, 1, 0);
    applyPose(w, makePose({ x: 0, y: 0.5, z: 0 }, 24));
    await ctx.nextFrames(4);
    const f = await ctx.grab();
    const items: [string, Vec3, number][] = [
      ['メッシュ (box)', { x: -6, y: 0.75, z: 0 }, PC.red], ['ビルボード', { x: -2, y: 1, z: 0 }, PC.green],
      ['デカール', { x: 2, y: 0, z: 0 }, PC.blue], ['パーティクル', { x: 6, y: 1, z: 0 }, PC.yellow],
    ];
    const dists = items.map(([label, p, hex]) => distanceAt(ctx, f, w, p, hex, label));
    const ok = dists.every((d) => d <= COLOR_TOLERANCE);
    return [makeCheck('canvas-frames', ok, `色差 ${items.map(([l], i) => `${l} ${fmt(dists[i] ?? Infinity)}`).join(' / ')} (許容 ${COLOR_TOLERANCE})`)];
  },
};

const heightMatch: ProbeStage = {
  id: 'height-match',
  async run(ctx) {
    const w = ctx.world(0.25);
    const base = sampleIsland();
    let s = seedRng(2024);
    const heights = new Float32Array(base.cols * base.rows);
    for (let i = 0; i < heights.length; i++) { const [v, n] = nextRange(s, 0, 1); heights[i] = v; s = n; }
    const island: IslandData = { ...base, heights };
    const terrain = w.addTerrain(0, 0, 0, ISLAND_SIZE, TERRAIN_HEIGHT, ISLAND_SIZE, heightRows(island), 'probe-terrain');
    const pairs: { expected: number; actual: number }[] = [];
    let outside = 0;
    for (let i = 0; i < 500; i++) {
      const [x, s1] = nextRange(s, -40, 40); const [z, s2] = nextRange(s1, -40, 40); s = s2;
      if (Math.abs(x) > ISLAND_SIZE / 2 || Math.abs(z) > ISLAND_SIZE / 2) outside += 1;
      pairs.push({ expected: terrain.getHeightAt(x, z), actual: heightAt(island, x, z) });
    }
    await ctx.nextFrames(2);
    const r = verifyHeightMatch(pairs, 1e-4);
    return [makeCheck('height-match', r.ok, `${r.count} 点 (地形の外 ${outside} 点) の最大誤差 ${r.maxError.toExponential(2)} (許容 1e-4)`)];
  },
};

const terrainUv: ProbeStage = {
  id: 'terrain-uv',
  async run(ctx) {
    const w = ctx.world();
    const flat = makeTestIsland({ kind: 'flat', peak01: 0 });
    w.addTerrain(0, 0, 0, ISLAND_SIZE, TERRAIN_HEIGHT, ISLAND_SIZE, heightRows(flat), 'probe-terrain').setLighting(false);
    applyPose(w, makePose({ x: 0, y: 0, z: 0 }, 60));
    await ctx.nextFrames(3);
    const f = await ctx.grab();
    const red = distanceAt(ctx, f, w, { x: -20, y: 0, z: -20 }, PC.red, '(−20,−20) は赤');
    const blue = distanceAt(ctx, f, w, { x: 20, y: 0, z: 20 }, PC.blue, '(+20,+20) は青');
    const got = (p: Vec3): string => rgbText(colorAt(f, w, p));
    return [makeCheck('terrain-uv', red <= COLOR_TOLERANCE && blue <= COLOR_TOLERANCE,
      `(−20,−20) ${got({ x: -20, y: 0, z: -20 })} (期待 ${rgbText(hexToRgb(PC.red))}、差 ${fmt(red)})、(+20,+20) ${got({ x: 20, y: 0, z: 20 })} (期待 ${rgbText(hexToRgb(PC.blue))}、差 ${fmt(blue)})`)];
  },
};

const projectMap: ProbeStage = {
  id: 'project-map',
  async run(ctx) {
    const spots: [Vec3, number][] = [
      [{ x: 0, y: 0.7, z: 0 }, PC.red], [{ x: -10, y: 0.7, z: -6 }, PC.green], [{ x: 10, y: 0.7, z: -6 }, PC.blue],
      [{ x: -10, y: 0.7, z: 8 }, PC.yellow], [{ x: 10, y: 0.7, z: 8 }, 0xffffff],
    ];
    const lines: string[] = [];
    let ok = true;
    for (const scale of [1.0, 1.5, 0.75]) {
      const w = ctx.world(1.0);
      w.setBackgroundColor(PC.dark);
      for (const [p, hex] of spots) w.addBox(p.x, p.y, p.z, 1.4, 1.4, 1.4, 'probe-atlas', 'white').setTint(hex).setLighting(false);
      w.resize(Math.round(WORLD_W * scale), Math.round(WORLD_H * scale));
      w.setDisplaySize(WORLD_W, WORLD_H);
      w.setPosition(VIEW_W / 2 + 7, VIEW_H / 2 - 5);   // 画面揺れの分のずれ
      const pose = makePose({ x: 0, y: 0.7, z: 0 }, 48);
      applyPose(w, pose);
      await ctx.nextFrames(3);
      const f = await ctx.grab();
      let worst = 0;
      let drift = 0;
      for (const [i, [p, hex]] of spots.entries()) {
        worst = Math.max(worst, distanceAt(ctx, f, w, p, hex, `x${scale} #${i}`));
        const cam = toScreen(w, p);
        const ndc = ndcToTexturePx(projectToNdc(pose, w.width / w.height, p), w.width, w.height);
        const math = textureToScreen(ndc.x, ndc.y, w.x, w.y, w.displayWidth, w.displayHeight, w.width, w.height);
        drift = Math.max(drift, Math.hypot(math.x - cam.x, math.y - cam.y));
      }
      const scaleOk = worst <= COLOR_TOLERANCE && drift <= 1;
      ok = ok && scaleOk;
      lines.push(`x${scale} 色差 ${fmt(worst)} / cameraMath との差 ${fmt(drift, 2)}px ${scaleOk ? 'OK' : 'NG'}`);
      ctx.dispose(w);
    }
    return [makeCheck('project-map', ok, `${lines.join(' | ')} (許容: 色差 ${COLOR_TOLERANCE}、換算 1px)`)];
  },
};

const emitAt: ProbeStage = {
  id: 'emit-at',
  async run(ctx) {
    const w = ctx.world();
    w.addPlane(0, 0, 0, 80, 80, 'probe-atlas', 'gray').setLighting(false);
    const base = { lifespan: 600000, speed: 0, size: { start: 1.6, end: 1.6 }, alpha: { start: 1, end: 1 }, maxParticles: 20 };
    const off = w.addParticles(0, 0, 0, 'probe-atlas', { ...base, frame: 'green', emitting: false });
    const on = w.addParticles(0, 0, 0, 'probe-atlas', { ...base, frame: 'blue', emitting: true, frequency: 100000 });
    off.emitParticle(12, 4, 1, -3);
    on.emitParticle(12, -4, 1, 3);
    applyPose(w, makePose({ x: 0, y: 0.5, z: 0 }, 24));
    await ctx.nextFrames(4);
    const f = await ctx.grab();
    const hit = distanceAt(ctx, f, w, { x: 4, y: 1, z: -3 }, PC.green, 'emitting=false の位置');
    const hitOn = distanceAt(ctx, f, w, { x: -4, y: 1, z: 3 }, PC.blue, 'emitting=true の位置');
    const miss = distanceAt(ctx, f, w, { x: -8, y: 1, z: -6 }, PC.green, '別の位置 (出ない)');
    const ok = hit <= COLOR_TOLERANCE && hitOn <= COLOR_TOLERANCE && miss > 100 && !off.emitting && on.emitting;
    return [makeCheck('emit-at', ok, `指定位置の色差 ${fmt(hit)} / ${fmt(hitOn)}、別の位置 ${fmt(miss)}、emitting ${String(off.emitting)} のまま / ${String(on.emitting)} のまま`)];
  },
};

const tiledLights: ProbeStage = {
  id: 'tiled-lights',
  async run(ctx) {
    const w = ctx.world();
    w.setTiledLights(16);
    w.addPlane(0, 0, 0, 80, 80, 'probe-atlas', 'white').setTint(0x808080);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      w.addLight(Math.cos(a) * 18, 1.5, Math.sin(a) * 18, 4, 0xffd9a0, 1.2);
    }
    applyPose(w, makePose({ x: 0, y: 0, z: 0 }, 50));
    await ctx.nextFrames(4);
    const ok = w.tiledLights && w.lightsDropped === 0;
    return [makeCheck('tiled-lights', ok, `tiledLights=${String(w.tiledLights)}、lights=${w.lights.length}、lightsDrawn=${w.lightsDrawn}、lightsDropped=${w.lightsDropped}${w.tiledLights ? '' : ' (この GPU は非対応: C-4 の代替 maxLights=12 を使う)'}`)];
  },
};

const fogRead: ProbeStage = {
  id: 'fog-read',
  async run(ctx) {
    const w = ctx.world();
    w.setSky('probe-sky-fog').setBackgroundColor(FOG_NIGHT.fog);
    w.addPlane(0, -0.05, 0, 400, 400, 'probe-atlas', 'white').setTint(NIGHT.seabed);
    const player = w.addBox(0, 0.75, 0, 0.9, 1.5, 0.9, 'probe-atlas', 'white').setTint(PLAYER_COLORS[0]).setLighting(false);
    const lines: string[] = [];
    let ok = true;
    for (const d of [22, 40, 52, 64]) {
      applyPose(w, makePose({ x: 0, y: 0.75, z: 0 }, d));
      w.setAmbientColor(FOG_NIGHT.ambient).setDirectionalLight(NIGHT.moonDir.x, NIGHT.moonDir.y, NIGHT.moonDir.z, NIGHT.moonColor, FOG_NIGHT.moonIntensity);
      w.setFog(FOG_NIGHT.fog, d - 10, d + 28);
      await ctx.nextFrames(2);
      const dense = await ctx.grab();
      const c = colorAt(dense, w, { x: 0, y: 0.75, z: 0 });
      const away = c === null ? 0 : colorDistance(c, hexToRgb(FOG_NIGHT.fog));
      const lum = c === null ? 0 : luminance(c);
      w.setAmbientColor(NIGHT.ambient).setDirectionalLight(NIGHT.moonDir.x, NIGHT.moonDir.y, NIGHT.moonDir.z, NIGHT.moonColor, NIGHT.moonIntensity);
      w.setFog(NIGHT.fog, Math.max(45, d + 12), Math.max(45, d + 12) + 80);
      await ctx.nextFrames(2);
      const normal = distanceAt(ctx, await ctx.grab(), w, { x: 0, y: 0.75, z: 0 }, PLAYER_COLORS[0], `通常フォグ d=${d}`);
      const step = away >= 60 && lum >= 40 && normal <= 20;
      ok = ok && step;
      lines.push(`d${d}: 濃霧 色差 ${fmt(away)}・輝度 ${fmt(lum)} / 通常 色差 ${fmt(normal)} ${step ? 'OK' : 'NG'}`);
    }
    player.destroy();
    return [makeCheck('fog-read', ok, `${lines.join(' | ')} (基準: 濃霧 色差60以上かつ輝度40以上、通常 色差20以下)`)];
  },
};

const BOX_HALF = 0.45;
async function grayboxLayout(ctx: ProbeCtx, kind: 'corners' | 'frontBack'): Promise<{ ok: boolean; text: string }> {
  const w = ctx.world();
  w.addTerrain(0, 0, 0, ISLAND_SIZE, TERRAIN_HEIGHT, ISLAND_SIZE, heightRows(sampleIsland()), 'probe-terrain').setLighting(false);
  const island = sampleIsland();
  const targets = grayboxTargets(kind, (x, z) => heightAt(island, x, z));
  targets.forEach((t, i) => w.addBox(t.x, t.y + 0.75, t.z, BOX_HALF * 2, 1.5, BOX_HALF * 2, 'probe-atlas', 'white').setTint(PLAYER_COLORS[i] ?? 0xffffff).setLighting(false));
  const pose = desiredPlayPose(targets.map((t) => ({ ...t, vx: 0, vz: 0 })), 40, CAMERA.play);
  if (pose === null) return { ok: false, text: `${kind}: desiredPlayPose が null` };
  applyPose(w, pose);
  const labels = targets.map((t, i) => {
    const head = toScreen(w, { x: t.x, y: t.y + 1.6, z: t.z });
    return ctx.scene.add.text(head.x, head.y, `${i + 1}P`, { fontSize: '18px', color: '#ffffff' }).setOrigin(0.5, 1).setDepth(DEPTH.hud);
  });
  await ctx.nextFrames(3);
  const f = await ctx.grab();
  const rows = targets.map((t, i) => {
    const corners = [-1, 1].flatMap((sx) => [0, 1.5].flatMap((h) => [-1, 1].map((sz) => toScreen(w, { x: t.x + sx * BOX_HALF, y: t.y + h, z: t.z + sz * BOX_HALF }))));
    const rect = boxScreenRect(corners);
    const label = labels[i]?.getBounds();
    const center = toScreen(w, { x: t.x, y: t.y + 0.75, z: t.z });
    const color = distanceAt(ctx, f, w, { x: t.x, y: t.y + 0.75, z: t.z }, PLAYER_COLORS[i] ?? 0, `${kind} #${i}`);
    const lab = label !== undefined && labelTouchesBox({ left: label.left, top: label.top, right: label.right, bottom: label.bottom }, rect, 8) && label.left >= 0 && label.right <= VIEW_W && label.top >= 0;
    return { onScreen: corners.every((c) => c.onScreen) && center.onScreen, color: color <= COLOR_TOLERANCE, lab };
  });
  labels.forEach((l) => l.destroy());
  ctx.dispose(w);
  const ok = rows.every((r) => r.onScreen && r.color && r.lab);
  return { ok, text: `${kind}: d=${fmt(pose.distance)} 画面内 ${rows.filter((r) => r.onScreen).length}/4・箱の色 ${rows.filter((r) => r.color).length}/4・ラベル接触 ${rows.filter((r) => r.lab).length}/4` };
}

const graybox: ProbeStage = {
  id: 'graybox',
  async run(ctx) {
    const a = await grayboxLayout(ctx, 'corners');
    const b = await grayboxLayout(ctx, 'frontBack');
    return [makeCheck('graybox', a.ok && b.ok, `${a.text} | ${b.text}`)];
  },
};

const STAGES_A: readonly ProbeStage[] = [bootClean, canvasFrames, heightMatch, terrainUv, projectMap, emitAt, tiledLights, fogRead, graybox];

// ---- 起動 ----
function newOutput(hold: string | null): ProbeGlobal {
  return { done: false, checks: [], renderer: '', consoleLog, images: {}, holdPoints: [], glErrors: [], hold };
}

export function startProbe(params: UrlParams): void {
  const hold = new URLSearchParams(window.location.search).get('hold');
  const out = newOutput(hold);
  window.__PROBE__ = out;
  tapConsole();
  try {
    new Phaser.Game({
      type: Phaser.WEBGL,
      parent: 'game',
      width: VIEW_W,
      height: VIEW_H,
      backgroundColor: '#05080f',
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true, mipmapFilter: 'LINEAR_MIPMAP_LINEAR', powerPreference: 'high-performance', preserveDrawingBuffer: params.e2e },
      input: { gamepad: false },
      audio: { noAudio: true },
      scene: [new ProbeScene(hold, out)],
    });
  } catch (error) {
    console.error('プローブの起動に失敗しました:', error);
    out.checks.push(makeCheck('boot-clean', false, `起動に失敗: ${error instanceof Error ? error.message : String(error)}`));
    out.done = true;
  }
}
