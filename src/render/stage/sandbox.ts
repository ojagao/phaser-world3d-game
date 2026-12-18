// ?sandbox=stage: makeTestIsland の島を表示し、キーで舞台の状態を切り替える (F-11)。開発用の確認画面。
// 1〜6 カメラモード (attract / intro / play / finish / scoreboard / dawn)、Q/W 水位、F 濃霧、D 夜明け、
// L 流し灯籠 +1、K +10、Z/X カメラ距離 (20〜64)、P 潮の予告、R 島の作り直し。
import Phaser from 'phaser';
import type { CameraMode, QualityTier, RenderFrame, ScreenPoint } from '../../contracts/render';
import { FRAME, TEX } from '../../config/assets';
import { FLOW_TIMING } from '../../config/flow';
import { DAWN, PLAYER_COLORS } from '../../config/palette';
import { VIEW_H, VIEW_W } from '../../config/world';
import type { UrlParams } from '../../shared/urlParams';
import { tideLevelAt } from '../../sim/tideMath';
import { heightAt } from '../../sim/heightfield';
import { makeTestIsland, makeTestRound, type TestIslandKind } from '../../sim/testing';
import type { PlayerId, RoundState, WhimKind } from '../../sim/types';
import { createStaticTextures } from '../../textures';
import { createDebugStage, type DebugStage } from './index';

const MODES: readonly CameraMode[] = ['attract', 'intro', 'play', 'finish', 'scoreboard', 'dawn'];
const LAST_TIDE_STAGE = 5;
const DISTANCE_STEP = 6;

export interface StageSandboxApi {
  readonly ready: boolean;
  readonly mode: CameraMode;
  readonly quality: QualityTier;
  stats(): ReturnType<DebugStage['getStats']>;
  setMode(mode: CameraMode): void;
  setTideStage(stage: number): void;
  setPreview(on: boolean): void;
  setFog(on: boolean): void;
  setQuality(tier: QualityTier): void;
  /** 表示中のライトの数と、表示中の葦 (ビルボード) の数。 */
  visible(): { readonly lights: number; readonly billboards: number };
  /** 注視点 (4人の中心) に、光って灯りを持つ目印 (プレイヤーの代わり) を置く / 外す。 */
  setMarker(on: boolean): void;
  /** 島を替える (cone / flat / ramp)。peak01 は最高点の高さ (0〜1)。 */
  setIsland(kind: TestIslandKind, peak01?: number): void;
  setDawn(on: boolean): void;
  dawnValue(): number;
  addLanterns(n: number): void;
  ledgerLength(): number;
  setDistance(d: number | null): void;
  /** 島を n 回作り直し、前後のメッシュ数とライト数を返す。 */
  rebuild(n: number): { readonly meshesBefore: number; readonly meshesAfter: number; readonly lightsBefore: number; readonly lightsAfter: number };
  counts(): { readonly meshes: number; readonly lights: number };
  waterMeshY(): number | null;
  waterLevel(): number;
  bonfireScreen(index: number): ScreenPoint;
  project(x: number, y: number, z: number): ScreenPoint;
  addTrauma(amount: number): void;
  frames(): number;
}
declare global {
  interface Window { __STAGE_SANDBOX__?: StageSandboxApi }
}

class StageSandboxScene extends Phaser.Scene {
  private stage: DebugStage | null = null;
  private round: RoundState = makeTestRound();
  private mode: CameraMode = 'play';
  private modeT = 0;
  private ledger: PlayerId[] = [];
  private dawn = 0;
  private dawnTarget = 0;
  private fog = false;
  private tideStage = 0;
  private preview = false;
  private frameCount = 0;
  private label: Phaser.GameObjects.Text | null = null;
  private tier: QualityTier;
  private readonly allowTiled: boolean;

  constructor(tier: QualityTier, allowTiled: boolean) {
    super('stage-sandbox');
    this.tier = tier;
    this.allowTiled = allowTiled;
  }

  create(): void {
    createStaticTextures(this);
    const stage = createDebugStage(this, { quality: this.tier, shakeScale: 1, allowTiledLights: this.allowTiled });
    this.stage = stage;
    stage.buildIsland(this.round.island, 'none');
    this.label = this.add.text(12, 8, '', { fontFamily: 'monospace', fontSize: '16px', color: '#f4ead8', stroke: '#05080f', strokeThickness: 3 }).setDepth(40).setScrollFactor(0);
    this.bindKeys();
    window.__STAGE_SANDBOX__ = this.api(stage);
  }

  private bindKeys(): void {
    const kb = this.input.keyboard;
    if (kb === null) return;
    MODES.forEach((m, i) => kb.on(`keydown-${i + 1}`, () => this.setMode(m)));
    kb.on('keydown-Q', () => this.setTideStage(this.tideStage - 1));
    kb.on('keydown-W', () => this.setTideStage(this.tideStage + 1));
    kb.on('keydown-F', () => this.setFog(!this.fog));
    kb.on('keydown-D', () => { this.dawnTarget = this.dawnTarget === 0 ? 1 : 0; });
    kb.on('keydown-L', () => this.addLanterns(1));
    kb.on('keydown-K', () => this.addLanterns(10));
    kb.on('keydown-P', () => this.setPreview(!this.preview));
    kb.on('keydown-R', () => this.stage?.buildIsland(this.round.island, this.fog ? 'fog' : 'none'));
    kb.on('keydown-Z', () => this.nudgeDistance(-DISTANCE_STEP));
    kb.on('keydown-X', () => this.nudgeDistance(DISTANCE_STEP));
  }

  private distance = 40;
  private nudgeDistance(delta: number): void {
    this.distance = Math.min(64, Math.max(20, this.distance + delta));
    this.stage?.setDistanceOverride(this.distance);
  }

  private setMode(mode: CameraMode): void {
    this.mode = mode;
    this.modeT = 0;
  }

  private setTideStage(stage: number): void {
    this.tideStage = Math.min(LAST_TIDE_STAGE, Math.max(0, stage));
    this.syncTide();
  }

  private setPreview(on: boolean): void {
    this.preview = on;
    this.syncTide();
  }

  private syncTide(): void {
    const level = tideLevelAt(this.tideStage);
    const previewLevel = this.preview ? tideLevelAt(Math.min(LAST_TIDE_STAGE, this.tideStage + 1)) : null;
    this.round = { ...this.round, tide: { ...this.round.tide, stage: this.tideStage, level, fromLevel: level, toLevel: level, previewLevel, warning: this.preview } };
  }

  private setIsland(kind: TestIslandKind, peak01?: number): void {
    const island = makeTestIsland(peak01 === undefined ? { kind } : { kind, peak01 });
    const players = this.round.players.map((p) => ({ ...p, y: heightAt(island, p.x, p.z) }));
    const bonfires = this.round.bonfires.map((b) => ({ ...b, groundY: heightAt(island, b.x, b.z) }));
    this.round = { ...this.round, island, players, bonfires };
    this.stage?.buildIsland(island, this.fog ? 'fog' : 'none');
    if (this.marker !== null) this.setMarker(false);
  }

  private marker: { readonly box: Phaser.GameObjects.Mesh3D; readonly light: Phaser.GameObjects.Light3D } | null = null;
  private setMarker(on: boolean): void {
    const world = this.stage?.world;
    if (world === undefined) return;
    if (!on) {
      this.marker?.box.destroy();
      if (this.marker !== null) world.removeLight(this.marker.light);
      this.marker = null;
      return;
    }
    if (this.marker !== null) return;
    const ps = this.round.players;
    const y = ps.reduce((s, p) => s + p.y, 0) / ps.length + 0.8;
    const box = world.addBox(0, y, 0, 0.9, 1.5, 0.9, TEX.atlas, FRAME.white).setTint(PLAYER_COLORS[0]).setLighting(false).setGlow(0.55);
    this.marker = { box, light: world.addLight(0, y + 1.2, 0, 5, 0xffd9a0, 1.6) };
  }

  private setFog(on: boolean): void {
    this.fog = on;
    const whim: WhimKind = on ? 'fog' : 'none';
    this.stage?.buildIsland(this.round.island, whim);
  }

  private addLanterns(n: number): void {
    const next = [...this.ledger];
    for (let i = 0; i < n; i++) next.push(((this.ledger.length + i) % 4) as PlayerId);
    this.ledger = next;
  }

  private duration(): number {
    return this.mode === 'intro' ? FLOW_TIMING.introSweep : this.mode === 'finish' ? FLOW_TIMING.roundEnd : 0;
  }

  private frame(time: number, dt: number): RenderFrame {
    return {
      prev: this.round, curr: this.round, alpha: 0, events: [], realTime: time, realDt: dt, frozen: false, paused: false,
      cameraMode: this.mode, cameraModeT: this.modeT, cameraModeDuration: this.duration(), focusIds: [0],
      lanternLedger: this.ledger, dawn: this.dawn, attract: false, layout: 'match',
    };
  }

  private api(stage: DebugStage): StageSandboxApi {
    const scene = this;
    const out: ScreenPoint = { x: 0, y: 0, depth: 0, onScreen: false };
    return {
      ready: true,
      get mode(): CameraMode { return scene.mode; },
      get quality(): QualityTier { return scene.tier; },
      stats: () => stage.getStats(),
      setMode: (m) => this.setMode(m),
      setTideStage: (s) => this.setTideStage(s),
      setPreview: (on) => this.setPreview(on),
      setFog: (on) => this.setFog(on),
      setQuality: (tier) => { scene.tier = tier; stage.setQuality(tier); },
      visible: () => ({
        lights: stage.world.lights.filter((l) => l.visible).length,
        billboards: stage.world.meshes.filter((m) => m.type === 'Billboard3D' && m.visible).length,
      }),
      setIsland: (kind, peak01) => this.setIsland(kind, peak01),
      setMarker: (on) => this.setMarker(on),
      setDawn: (on) => { this.dawnTarget = on ? 1 : 0; },
      dawnValue: () => this.dawn,
      addLanterns: (n) => this.addLanterns(n),
      ledgerLength: () => this.ledger.length,
      setDistance: (d) => { if (d !== null) this.distance = d; stage.setDistanceOverride(d); },
      rebuild: (n) => {
        const before = { meshes: stage.world.meshes.length, lights: stage.world.lights.length };
        for (let i = 0; i < n; i++) stage.buildIsland(this.round.island, this.fog ? 'fog' : 'none');
        return { meshesBefore: before.meshes, meshesAfter: stage.world.meshes.length, lightsBefore: before.lights, lightsAfter: stage.world.lights.length };
      },
      counts: () => ({ meshes: stage.world.meshes.length, lights: stage.world.lights.length }),
      waterMeshY: () => stage.world.meshes.find((m) => m.name === 'stage-water')?.y ?? null,
      waterLevel: () => stage.waterY(),
      bonfireScreen: (i) => {
        const b = this.round.bonfires[i];
        return b === undefined ? { ...out, onScreen: false } : { ...stage.worldToScreen(b.x, b.groundY + 1.85, b.z, out) };
      },
      project: (x, y, z) => ({ ...stage.worldToScreen(x, y, z, out) }),
      addTrauma: (a) => stage.addTrauma(a),
      frames: () => this.frameCount,
    };
  }

  update(time: number, delta: number): void {
    const stage = this.stage;
    if (stage === null) return;
    const dt = delta / 1000;
    this.modeT += dt;
    const step = dt / DAWN.blendSec;
    this.dawn = this.dawn < this.dawnTarget ? Math.min(this.dawnTarget, this.dawn + step) : Math.max(this.dawnTarget, this.dawn - step);
    stage.update(this.frame(time / 1000, dt));
    this.frameCount += 1;
    const s = stage.getStats();
    this.label?.setText(`${this.mode} ${this.tier}  draw ${s.drawCalls}  lights ${s.lightsDrawn}/${s.lightsDropped} dropped  tiled ${s.tiledLights}\n` +
      `tide ${this.tideStage}  fog ${this.fog}  dawn ${this.dawn.toFixed(2)}  lanterns ${this.ledger.length}  meshes ${stage.world.meshes.length}`);
  }
}

export function start(params: UrlParams): void {
  const tier: QualityTier = params.quality ?? (params.e2e ? 'low' : 'high');
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.WEBGL,
    parent: 'game',
    width: VIEW_W,
    height: VIEW_H,
    backgroundColor: '#05080f',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, mipmapFilter: 'LINEAR_MIPMAP_LINEAR', powerPreference: 'high-performance', preserveDrawingBuffer: params.e2e },
    input: { gamepad: false },
    audio: { noAudio: true },
    scene: [new StageSandboxScene(tier, new URLSearchParams(window.location.search).get('tiled') !== '0')],
  };
  new Phaser.Game(config);
}
