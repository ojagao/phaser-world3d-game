// プレイヤーモデル「トモシビ」(C-6)。root → pose → パーツ の 2 段。足元リング (デカール) と灯り (Light3D) も持つ。
import { FRAME, GEO, TEX } from '../../config/assets';
import { POSE } from '../../config/feel/pose';
import { LIGHTS, PLAYER_COLORS, PLAYER_LIGHT_COLORS } from '../../config/palette';
import { DECALS } from '../../config/feel/decals';
import type { PlayerId } from '../../sim/types';
import { lowFlameFlicker } from './chargeView';
import { footRingTint, lightParams, type Pose } from './poseMath';
import { ensureExtrude, ensureLathe, mixColor, polygon, type Light, type Mesh, type World } from './worldTypes';

const BODY_OUTLINE = [0, 0.12, 0.30, 0.12, 0.52, 0.38, 0.60, 0.72, 0.52, 1.06, 0.30, 1.30, 0, 1.30] as const;
const LEAF_OUTLINE = [0, 0, 0.22, 0.18, 0.12, 0.5, 0, 0.62, -0.12, 0.5, -0.22, 0.18] as const;
const FRAME_DARK = 0x1a1410;
const EYE_DARK = 0x140c08;
const DEAD_TINT = POSE.extinguish.tint;
const LIGHT_HEIGHT = 1.0;
/** 風前の灯のちらつきで、胴の色が最も暗くなるときの明るさ (割合)。 */
const LOW_FLAME_DIM = 0.25;
/** 足元リングとの重なり (z-fighting) を避ける、外周リングの浮かせ量。 */
const TEAM_RING_LIFT = 0.01;
/** 外周リングのデカール寸法 (u)。細い輪 d-ring は半径が寸法の 0.44 倍なので、足元リング (半径 0.76) の外 0.95 に来る。 */
export const TEAM_RING_SIZE = 2.16;

export interface PlayerModel {
  readonly id: PlayerId;
  readonly root: Mesh;
  readonly pose: Mesh;
  readonly body: Mesh;
  readonly eyes: readonly [Mesh, Mesh];
  readonly feet: readonly [Mesh, Mesh];
  readonly parts: readonly Mesh[];
  readonly footRing: Mesh;
  /** チーム戦のあいだ足元リングの外側に出す、チーム色の細い輪。 */
  readonly teamRing: Mesh;
  readonly light: Light;
  readonly memo: { ringShown: boolean | null; teamRingShown: boolean | null; rootShown: boolean | null; lightShown: boolean | null; bodyGlow: number; lightIntensity: number; blink: number; feetAtRest: boolean };
}

function addHeaddress(world: World, id: PlayerId): readonly Mesh[] {
  ensureExtrude(world, GEO.leaf, LEAF_OUTLINE, 0.06);
  ensureExtrude(world, GEO.halo, polygon(12, 0.34), 0.08, [polygon(12, 0.24)]);
  if (id === 0) return [world.addCone(0, 1.53, 0, 0.30, 0.30, TEX.atlas, FRAME.white, 10).setTint(0xb89a6a)];
  if (id === 1) {
    return [-1, 1].map((s) => world.addCone(0.2 * s, 1.55, 0, 0.10, 0.40, TEX.atlas, FRAME.white, 6).setTint(0xf4ead8).setRotation(0, 0, -0.3 * s));
  }
  if (id === 2) return [world.addMesh(0, 1.36, 0, GEO.leaf, TEX.atlas, FRAME.white).setTint(0x3f9a3a).setRotation(0.3, 0, 0)];
  return [world.addMesh(0, 1.62, 0, GEO.halo, TEX.atlas, FRAME.white).setRotation(-Math.PI / 2, 0, 0).setTint(0xffe9a0).setLighting(false).setGlow(0.8)];
}

export function createPlayerModel(world: World, id: PlayerId): PlayerModel {
  const color = PLAYER_COLORS[id] ?? 0xffffff;
  ensureLathe(world, GEO.lanternBody, BODY_OUTLINE, 14);
  const root = world.addContainer(0, 0, 0);
  const pose = world.addContainer(0, 0, 0);
  root.add(pose);
  const body = world.addMesh(0, 0, 0, GEO.lanternBody, TEX.atlas, FRAME.washi).setTint(color).setLighting(false).setGlow(POSE.glow.base);
  const frames = [1.34, 0.10].map((y) => world.addCylinder(0, y, 0, 0.32, 0.08, TEX.atlas, FRAME.white, 10).setTint(FRAME_DARK).setCastShadow(false));
  const eyeAt = (sx: number): Mesh => world.addSphere(0.20 * sx, 0.80, -0.54, 0.075, TEX.atlas, FRAME.white, 6).setTint(EYE_DARK).setLighting(false).setCastShadow(false);
  const footAt = (sx: number): Mesh => world.addSphere(0.22 * sx, 0.10, 0, 0.14, TEX.atlas, FRAME.white, 6).setTint(FRAME_DARK).setCastShadow(false);
  const eyes = [eyeAt(-1), eyeAt(1)] as const;
  const feet = [footAt(-1), footAt(1)] as const;
  const headdress = addHeaddress(world, id);
  const parts = [body, ...frames, ...eyes, ...feet, ...headdress];
  pose.add(parts);
  const footRing = world.addDecal(0, 0, 0, 0, 1, 0, DECALS.footRing.size, TEX.atlas, DECALS.footRing.frameSolid, 0).setTint(color).setLighting(false);
  const teamRing = world.addDecal(0, 0, 0, 0, 1, 0, TEAM_RING_SIZE, TEX.atlas, FRAME.dRing, 0).setLighting(false).setVisible(false);
  const light = world.addLight(0, 0, 0, LIGHTS.player.radiusBase, PLAYER_LIGHT_COLORS[id] ?? 0xffd9a0, LIGHTS.player.intensityBase);
  light.startFollow(root, 0, LIGHT_HEIGHT, 0);
  return { id, root, pose, body, eyes, feet, parts, footRing, teamRing, light, memo: { ringShown: null, teamRingShown: null, rootShown: null, lightShown: null, bodyGlow: POSE.glow.base, lightIntensity: LIGHTS.player.intensityBase, blink: 1, feetAtRest: false } };
}

/** ラウンドの開始: 色、CPU の破線、表示を初期化する。participant でなければ全部隠す。 */
export function resetModel(model: PlayerModel, participant: boolean, isBot: boolean): void {
  const color = PLAYER_COLORS[model.id] ?? 0xffffff;
  model.body.setTint(color).setGlow(POSE.glow.base);
  model.memo.bodyGlow = POSE.glow.base;
  model.memo.blink = 1;
  model.memo.feetAtRest = false;
  model.eyes.forEach((e) => e.setScale(1, 1, 1));
  model.footRing.setFrame(isBot ? DECALS.footRing.frameDash : DECALS.footRing.frameSolid).setTint(color);
  model.pose.setScale(1, 1, 1).setPosition(0, 0, 0).setRotation(0, 0, 0);
  model.light.startFollow(model.root, 0, LIGHT_HEIGHT, 0);
  setShown(model, participant);
  model.memo.ringShown = null;
  model.memo.teamRingShown = null;
  model.teamRing.setVisible(false);
}

function setShown(model: PlayerModel, shown: boolean): void {
  model.root.setVisible(shown);
  model.light.setVisible(shown);
  model.memo.rootShown = shown;
  model.memo.lightShown = shown;
  if (!shown) { model.footRing.setVisible(false); model.memo.ringShown = false; model.teamRing.setVisible(false); model.memo.teamRingShown = false; }
}

export interface ModelView {
  readonly x: number; readonly y: number; readonly z: number;
  readonly facing: number;
  readonly pose: Pose;
  readonly footPhase: number;
  readonly stride: number;
  readonly blink: number;
  readonly flame: number;
  readonly alive: boolean;
  /** 本体を表示するか (消灯の沈み終わりで false)。 */
  readonly visible: boolean;
  readonly yawExtra: number;
  readonly fog: boolean;
  readonly realTime: number;
  /** ヒットストップ中のずれ (u)。 */
  readonly shakeX: number;
  readonly shakeZ: number;
  /** 消灯の色の進み (0 = 元の色、1 = 消えた色)。省略は 1。吹き消しでは灯りが消える間に 0 → 1。 */
  readonly outK?: number;
}

/** 姿勢を root と pose とパーツへ反映する。 */
export function applyModelView(model: PlayerModel, v: ModelView): void {
  const { pose } = v;
  const color = PLAYER_COLORS[model.id] ?? 0xffffff;
  model.root.setPosition(v.x, v.y, v.z).setRotation(0, v.facing + v.yawExtra, 0);
  model.pose.setPosition(v.shakeX, pose.offsetY, v.shakeZ).setScale(pose.scaleX, pose.scaleY, pose.scaleZ).setRotation(pose.leanX, 0, pose.rollZ);
  const flick = v.alive ? lowFlameFlicker(v.flame, v.realTime, model.id * 31 + 5) : { light: 1, glow: 1 };
  const lit = mixColor(color, 0xffffff, pose.flash);
  model.body.setTint(v.alive ? (flick.glow < 1 ? mixColor(0x000000, lit, LOW_FLAME_DIM + (1 - LOW_FLAME_DIM) * flick.glow) : lit) : mixColor(color, DEAD_TINT, v.outK ?? 1));
  const glow = pose.glow * flick.glow;
  if (glow !== model.memo.bodyGlow) { model.body.setGlow(glow); model.memo.bodyGlow = glow; }
  applyEyesAndFeet(model, v);
  if (model.memo.rootShown !== v.visible) { model.root.setVisible(v.visible); model.memo.rootShown = v.visible; }
  const lp = lightParams(v.flame, v.realTime, model.id * 31 + 5, v.fog);
  const intensity = lp.intensity * flick.light;
  model.light.setRadius(lp.radius).setIntensity(intensity);
  model.memo.lightIntensity = intensity;
}

/** まばたきと足の動き。変わらないときは触らない (動かしたメッシュだけが毎フレームのコストになる。G-10)。 */
function applyEyesAndFeet(model: PlayerModel, v: ModelView): void {
  if (v.blink !== model.memo.blink) {
    model.memo.blink = v.blink;
    model.eyes.forEach((e) => e.setScale(1, v.blink, 1));
  }
  const rest = v.stride < 0.01;
  if (rest && model.memo.feetAtRest) return;
  model.memo.feetAtRest = rest;
  const swing = POSE.move.footSwing * v.stride;
  const lift = POSE.move.footLift * v.stride;
  model.feet.forEach((f, i) => {
    const phase = v.footPhase + (i === 0 ? 0 : Math.PI);
    f.setPosition(0.22 * (i === 0 ? -1 : 1), 0.10 + Math.max(0, Math.cos(phase)) * lift, Math.sin(phase) * swing);
  });
}

export interface RingView {
  readonly visible: boolean;
  readonly x: number; readonly y: number; readonly z: number;
  readonly nx: number; readonly ny: number; readonly nz: number;
  readonly dashReady: boolean;
  /** チーム戦のときだけチーム色。null / 省略なら外周リングは出さない。 */
  readonly teamTint?: number | null;
}

/** 足元リング: 位置と法線 (lookAt)、明暗は tint。alpha には触らない。 */
export function placeFootRing(model: PlayerModel, v: RingView): void {
  if (model.memo.ringShown !== v.visible) { model.footRing.setVisible(v.visible); model.memo.ringShown = v.visible; }
  const teamShown = v.visible && v.teamTint !== undefined && v.teamTint !== null;
  if (model.memo.teamRingShown !== teamShown) { model.teamRing.setVisible(teamShown); model.memo.teamRingShown = teamShown; }
  if (!v.visible) return;
  if (teamShown) model.teamRing.setPosition(v.x, v.y + TEAM_RING_LIFT, v.z).lookAt(v.x - v.nx, v.y + TEAM_RING_LIFT - v.ny, v.z - v.nz).setTint(v.teamTint ?? 0xffffff);
  model.footRing.setPosition(v.x, v.y, v.z).lookAt(v.x - v.nx, v.y - v.ny, v.z - v.nz).setTint(footRingTint(PLAYER_COLORS[model.id] ?? 0xffffff, v.dashReady));
}

/** ヒトダマになったライトを、本体ではなく位置で置く。 */
export function useLightAt(model: PlayerModel, x: number, y: number, z: number, radius: number, intensity: number): void {
  model.light.stopFollow();
  model.light.setPosition(x, y, z).setRadius(radius).setVisible(true);
  if (model.memo.lightIntensity !== intensity) { model.light.setIntensity(intensity); model.memo.lightIntensity = intensity; }
  model.memo.lightShown = true;
}

export function followBody(model: PlayerModel): void {
  model.light.startFollow(model.root, 0, LIGHT_HEIGHT, 0);
}
