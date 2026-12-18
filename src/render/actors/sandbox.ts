// ?sandbox=actors: 最小の World3D (環境光、月光、島、半透明の水面、glow、タイルドライト) に役者 (createActors) を置き、
// キーで各状態と各 SimEvent の演出を 1 つずつ確かめる (F-12)。開発用の確認画面。本番のファイルからは import されない。
//   1〜9: 1P の状態 (待機 移動 ダッシュ 爆ぜ ジャンプ 被弾 水中 消灯 ヒトダマ)
//   Z X C V B N M A S D F G H J: イベント (EVENT_NAMES の順)    Q: 流星の予告    P: 一時停止
import Phaser from 'phaser';
import { TEX } from '../../config/assets';
import { ATMOSPHERE, NIGHT, PLAYER_COLORS } from '../../config/palette';
import { DEPTH, ISLAND_SIZE, QUALITY, TERRAIN_HEIGHT, VIEW_H, VIEW_W, WORLD_H, WORLD_W } from '../../config/world';
import { textureToScreen } from '../../shared/cameraMath';
import type { UrlParams } from '../../shared/urlParams';
import { heightAt } from '../../sim/heightfield';
import { makeTestIsland, makeTestRound } from '../../sim/testing';
import type { EmberState, EmberWarnState, MeteorState, PlayerState, RoundState, SimEvent } from '../../sim/types';
import { createStaticTextures, updateTerrainTexture } from '../../textures';
import type { RenderFrame, QualityTier } from '../../contracts/render';
import { createActors, type ActorsDebug, type ActorsHandle } from './index';
import { EMBER_SPOTS, EVENT_NAMES, STATE_NAMES, eventFor, scriptPlayer, stateEvents } from './sandboxScript';

interface SandboxApi {
  ready: boolean;
  states: readonly string[];
  events: readonly string[];
  readonly state: number;
  applyState(index: number): void;
  fireEvent(index: number): void;
  /** 確認用: カメラを置き直す。 */
  setCamera(x: number, y: number, z: number, tx: number, ty: number, tz: number): void;
  /** ゲーム画面 (1280×720) の座標。カメラの後ろなら null。 */
  screenOf(x: number, y: number, z: number): { readonly x: number; readonly y: number } | null;
  /** 水中リング (1P) の輪の上の点の画面座標。 */
  waterRingPoints(count: number): readonly { readonly x: number; readonly y: number }[];
  stats(): { readonly debug: ActorsDebug; readonly meshes: number; readonly lights: number; readonly emitters: number; readonly drawCalls: number; readonly lightsDropped: number; readonly tiledLights: boolean };
}
declare global {
  interface Window { __ACTORS_SANDBOX__?: SandboxApi }
}

const EVENT_KEYS = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyW', 'KeyE', 'KeyR'] as const;
/** 状態のキー: 1〜9、0、そのあと - = [ ] ; ' (STATE_NAMES の順)。 */
const STATE_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Quote'] as const;
const CAMERA_POS = { x: 0, y: 17, z: 19 } as const;
const CAMERA_TARGET = { x: -1, y: 3, z: -3 } as const;
const WATER_RING_RADIUS = 0.88;
const METEOR_SEC = 2.4;
const FIREWORK_POS = { x: 0, y: 16, z: 0 } as const;

const tierOf = (params: UrlParams): QualityTier => params.quality ?? (params.e2e ? 'low' : 'mid');

function buildWorld(scene: Phaser.Scene, tier: QualityTier): Phaser.GameObjects.World3D {
  const q = QUALITY[tier];
  const world = scene.add.world3D(VIEW_W / 2, VIEW_H / 2, Math.round(WORLD_W * q.renderScale), Math.round(WORLD_H * q.renderScale));
  world.setDisplaySize(WORLD_W, WORLD_H).setDepth(DEPTH.world);
  world.camera.near = 1;
  world.camera.fov = 40;
  world.setAmbientColor(NIGHT.ambient);
  world.setDirectionalLight(NIGHT.moonDir.x, NIGHT.moonDir.y, NIGHT.moonDir.z, NIGHT.moonColor, NIGHT.moonIntensity);
  world.setBackgroundColor(NIGHT.background);
  world.setSky(TEX.skyNight);
  world.setTiledLights(16);
  if (!world.tiledLights) world.maxLights = 12;
  world.setGlow(2, 1, q.glowResolution);
  if (q.shadowMap > 0) {
    world.setShadows(56, q.shadowMap, 0.6);
    world.shadowTarget = { x: 0, y: 0, z: 0 };
  }
  world.camera.setPosition(CAMERA_POS.x, CAMERA_POS.y, CAMERA_POS.z).lookAt(CAMERA_TARGET.x, CAMERA_TARGET.y, CAMERA_TARGET.z);
  world.camera.update();
  return world;
}

function buildTerrain(world: Phaser.GameObjects.World3D, round: RoundState): void {
  const { island } = round;
  const rows = Array.from({ length: island.rows }, (_, r) => Array.from(island.heights.subarray(r * island.cols, (r + 1) * island.cols)));
  world.addTerrain(0, 0, 0, ISLAND_SIZE, TERRAIN_HEIGHT, ISLAND_SIZE, rows, TEX.terrain);
  world.addPlane(0, -0.05, 0, 400, 400, TEX.atlas, 'white').setTint(NIGHT.seabed).setCastShadow(false);
}

class ActorsSandboxScene extends Phaser.Scene {
  private world!: Phaser.GameObjects.World3D;
  private actors!: ActorsHandle;
  private water!: Phaser.GameObjects.Mesh3D;
  private readonly baseRound = makeTestRound();
  private prev: RoundState = this.baseRound;
  private state = 0;
  private stateStart = 0;
  private lastT = 0;
  private pending: SimEvent[] = [];
  private meteorStart: number | null = null;
  private paused = false;
  private firstStateFrame = true;

  constructor(private readonly tier: QualityTier) { super('actors-sandbox'); }

  create(): void {
    createStaticTextures(this);
    updateTerrainTexture(this, this.baseRound.island);
    this.world = buildWorld(this, this.tier);
    buildTerrain(this.world, this.baseRound);
    this.water = this.world.addPlane(0, this.baseRound.tide.level, -220, 900, 900, TEX.water)
      .setTransparent().setAlpha(0.8).setTextureRepeat(112.5).setReflection(0.35).setTint(NIGHT.water).setCastShadow(false);
    this.actors = createActors(this, this.world, { quality: this.tier });
    this.actors.buildRound(this.baseRound);
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e.code));
    this.add.text(12, VIEW_H - 34, '1-9 0 - = [ ] \'  状態   Z X C V B N M A S D F G H J K L T Y U I O W E R  演出   Q 流星   P 停止', {
      fontFamily: 'sans-serif', fontSize: '20px', color: '#f4ead8', stroke: '#05080f', strokeThickness: 4,
    }).setDepth(DEPTH.hud).setScrollFactor(0);
    window.__ACTORS_SANDBOX__ = this.api();
  }

  private onKey(code: string): void {
    const st = STATE_KEYS.indexOf(code as (typeof STATE_KEYS)[number]);
    if (st >= 0) this.applyState(st);
    const ev = EVENT_KEYS.indexOf(code as (typeof EVENT_KEYS)[number]);
    if (ev >= 0) this.fireEvent(ev);
    if (code === 'KeyQ') this.meteorStart = this.lastT;
    if (code === 'KeyP') { this.paused = !this.paused; this.actors.setPaused(this.paused); }
  }

  private applyState(index: number): void {
    this.state = Math.max(0, Math.min(STATE_NAMES.length - 1, index));
    this.stateStart = this.lastT;
    this.firstStateFrame = true;
  }

  private player1(t: number): PlayerState {
    const base = this.baseRound.players[0] as PlayerState;
    return { ...base, ...scriptPlayer(this.state, t - this.stateStart, base, this.baseRound.island, this.baseRound.tide.level) };
  }

  private fireEvent(index: number): void {
    const p1 = this.prev.players[0] as PlayerState;
    const p2 = this.prev.players[1] as PlayerState;
    const e = eventFor(index, { p1, p2, island: this.baseRound.island, level: this.baseRound.tide.level });
    if (e !== null) this.pending.push(e);
    else this.actors.launchFirework(FIREWORK_POS.x, FIREWORK_POS.y, FIREWORK_POS.z, PLAYER_COLORS[0]);
  }

  /** 島の上の火種: 小 8 個、点滅する落とした火種 1 個、大火種 1 個。 */
  private embers(t: number): readonly EmberState[] {
    const { island } = this.baseRound;
    const at = (p: { readonly x: number; readonly z: number }) => ({ x: p.x, z: p.z, groundY: heightAt(island, p.x, p.z) });
    const small = EMBER_SPOTS.small.map((p, i): EmberState => ({ id: 100 + i, ...at(p), value: 12, big: false, age: t, ttl: null }));
    const drop: EmberState = { id: 120, ...at(EMBER_SPOTS.drop), value: 15, big: false, age: 6, ttl: 8 };
    const big: EmberState = { id: 121, ...at(EMBER_SPOTS.big), value: 50, big: true, age: t, ttl: null };
    return [...small, drop, big];
  }

  private warns(t: number): readonly EmberWarnState[] {
    const p = EMBER_SPOTS.warn;
    return [{ id: 130, x: p.x, z: p.z, groundY: heightAt(this.baseRound.island, p.x, p.z), t: t % 3 }];
  }

  private currentRound(t: number): RoundState {
    const { island } = this.baseRound;
    const oilY = heightAt(island, -3, 9);
    const fwY = heightAt(island, 3, 9);
    const meteors: MeteorState[] = this.meteorStart === null || t - this.meteorStart > METEOR_SEC
      ? [] : [{ id: 1, x: 4, z: 4, groundY: heightAt(island, 4, 4), t: t - this.meteorStart, radius: 3.6 }];
    const players = this.baseRound.players.map((p) => (p.id === 0 ? this.player1(t) : p));
    return {
      ...this.baseRound, players, meteors, embers: this.embers(t), emberWarns: this.warns(t),
      items: [{ id: 1, kind: 'oil', x: -3, z: 9, groundY: oilY, age: 0 }, { id: 2, kind: 'firework', x: 3, z: 9, groundY: fwY, age: 0 }],
      time: t,
    };
  }

  update(time: number, delta: number): void {
    const t = time / 1000;
    const curr = this.currentRound(t);
    const rel = t - this.stateStart;
    const entered = this.firstStateFrame ? -1 : this.lastT - this.stateStart;
    const events = [...this.pending, ...stateEvents(this.state, rel, entered, curr.players[0] as PlayerState, curr.tide.level)];
    this.pending = [];
    this.firstStateFrame = false;
    const frame: RenderFrame = {
      prev: this.prev, curr, alpha: 1, events, realTime: t, realDt: delta / 1000, frozen: false, paused: this.paused,
      cameraMode: 'play', cameraModeT: 0, cameraModeDuration: 0, focusIds: [], lanternLedger: [], dawn: 0, attract: false, layout: 'match',
    };
    this.water.setTextureScroll(t * 0.012, t * 0.008 - 27.5);
    this.actors.update(frame);
    this.world.setFog(NIGHT.fog, ATMOSPHERE.normal.nearMin, ATMOSPHERE.normal.nearMin + ATMOSPHERE.normal.range);
    if (!this.paused) this.prev = curr;
    this.lastT = t;
  }

  private screenOf(x: number, y: number, z: number): { readonly x: number; readonly y: number } | null {
    this.world.camera.update();
    const out = this.world.camera.project(x, y, z);
    if (out.z <= 0) return null;
    return textureToScreen(out.x, out.y, this.world.x, this.world.y, this.world.displayWidth, this.world.displayHeight, this.world.width, this.world.height);
  }

  private api(): SandboxApi {
    const self = this;
    return {
      ready: true,
      states: STATE_NAMES,
      events: EVENT_NAMES,
      get state(): number { return self.state; },
      applyState: (i) => this.applyState(i),
      fireEvent: (i) => this.fireEvent(i),
      setCamera: (x, y, z, tx, ty, tz) => { this.world.camera.setPosition(x, y, z).lookAt(tx, ty, tz); this.world.camera.update(); },
      screenOf: (x, y, z) => this.screenOf(x, y, z),
      waterRingPoints: (n) => {
        const p = this.player1(this.lastT);
        const y = this.baseRound.tide.level + 0.03;
        return Array.from({ length: n }, (_, i) => {
          const a = (i / n) * Math.PI * 2;
          return this.screenOf(p.x + Math.cos(a) * WATER_RING_RADIUS, y, p.z + Math.sin(a) * WATER_RING_RADIUS);
        }).filter((s): s is { x: number; y: number } => s !== null);
      },
      stats: () => ({
        debug: this.actors.debug(), meshes: this.world.meshes.length, lights: this.world.lights.length, emitters: this.world.emitters.length,
        drawCalls: this.world.drawCalls, lightsDropped: this.world.lightsDropped, tiledLights: this.world.tiledLights,
      }),
    };
  }
}

export function start(params: UrlParams): void {
  const tier = tierOf(params);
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
    scene: [new ActorsSandboxScene(tier)],
  });
}
