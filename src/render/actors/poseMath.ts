// プレイヤーの見た目の純粋関数 (B-7、C-4)。phaser を import しない。
import { SNUFF, SUPER_FX } from '../../config/feel/decals';
import { POSE, type Scale3 } from '../../config/feel/pose';
import { SUPER } from '../../config/tuning';
import { LIGHTS, TEAM_COLORS } from '../../config/palette';
import { clamp01, easeOutBack, lerp, wrapAngle } from '../../shared/math';
import { hash2 } from '../../shared/rng';
import type { ParticipantSpec, PlayerAction, PlayerId, PlayerState, RoundState } from '../../sim/types';

export interface PoseInput {
  readonly action: PlayerAction;
  readonly actionT: number;
  readonly speed01: number;
  readonly grounded: boolean;
  readonly vy: number;
  readonly inWater: boolean;
  readonly drown01: number;
  readonly alive: boolean;
  readonly flame: number;
}

/** 実時間の秒。イベントから作る。sinceDeath は消灯からの秒 (未指定なら消灯済みで十分に時間が経った扱い)。 */
export interface PoseTransient {
  readonly sinceHit: number;
  readonly sinceLand: number;
  readonly hitDirX: number;
  readonly hitDirZ: number;
  readonly frozen: boolean;
  readonly sinceDeath?: number;
  /** 吹き消しで消灯した (水に落ちたのではない)。倒れる姿勢になる。 */
  readonly snuffed?: boolean;
}

export interface Pose {
  readonly scaleX: number;
  readonly scaleY: number;
  readonly scaleZ: number;
  readonly leanX: number;
  readonly rollZ: number;
  readonly offsetY: number;
  readonly glow: number;
  readonly flash: number;
  readonly footPhase: number;
}

const TWO_PI = Math.PI * 2;
const NEUTRAL: Scale3 = [1, 1, 1];

const mix3 = (a: Scale3, b: Scale3, t: number): Scale3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function isRising(i: PoseInput): boolean {
  return !i.grounded && i.vy > 0;
}

interface Shape { readonly scale: Scale3; readonly lean: number; readonly glow: number }

/** 奥義の構え: ぐっと沈み込み、光が強まって小刻みに震える。 */
function superWindupShape(actionT: number, realTime: number): Shape {
  const k = clamp01(actionT / SUPER.windup);
  const squash = lerp(1, SUPER_FX.windupSquashY, easeOutBack(Math.min(1, k * 3)));
  const wide = lerp(1, 1 + (1 - SUPER_FX.windupSquashY) * 0.7, k);
  const tremble = 1 + 0.03 * Math.sin(realTime * 70) * k;
  return { scale: [wide * tremble, squash, wide * tremble], lean: 0, glow: lerp(POSE.glow.base, 1.4, k) };
}

/** 奥義の発動: 上へ伸びて、すぐ戻る。 */
function superReleaseShape(actionT: number): Shape {
  const k = clamp01(actionT / SUPER.recovery);
  const stretch = lerp(SUPER_FX.releaseStretchY, 1, k);
  return { scale: [1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch)], lean: 0, glow: lerp(1.6, POSE.glow.base, k) };
}

function actionShape(i: PoseInput, realTime: number): Shape {
  const moveLean = POSE.move.lean * clamp01(i.speed01) + 0;
  const base: Shape = { scale: NEUTRAL, lean: moveLean, glow: POSE.glow.base };
  if (i.action === 'dash') {
    const k = clamp01(i.actionT / POSE.dash.inSec);
    return { ...base, scale: mix3(NEUTRAL, POSE.dash.scale, k), lean: lerp(moveLean, POSE.dash.lean, k) };
  }
  if (i.action === 'superWindup') return superWindupShape(i.actionT, realTime);
  if (i.action === 'superRelease') return superReleaseShape(i.actionT);
  if (isRising(i)) return { ...base, scale: POSE.rise.scale };
  return base;
}

function landFactor(sinceLand: number): Scale3 {
  if (!(sinceLand < POSE.land.sec)) return NEUTRAL;
  return mix3(POSE.land.scale, NEUTRAL, easeOutBack(clamp01(sinceLand / POSE.land.sec)));
}

const times3 = (a: Scale3, b: Scale3): Scale3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];

function waterGlow(realTime: number, drown01: number, seed: number): number {
  const [slow, fast] = POSE.water.glowFlickerHz;
  const hz = lerp(slow, fast, clamp01(drown01));
  const wave = 0.5 + 0.5 * Math.sin(realTime * TWO_PI * hz + seed);
  return POSE.water.glowMin + (POSE.glow.base + 0.1 - POSE.water.glowMin) * wave;
}

/** 吹き消し: 提灯が横へ倒れて (地面に横たわる高さまで持ち上げる)、倒れきったら沈む。 */
function snuffedPose(sinceDeath: number): Pose {
  const fall = easeOutBack(clamp01(sinceDeath / SNUFF.toppleSec));
  const sink = clamp01((sinceDeath - SNUFF.toppleSec) / POSE.extinguish.sinkSec);
  const lift = SNUFF.lieHeight * Math.min(1, fall);
  return { scaleX: 1, scaleY: 1 - 0.1 * fall, scaleZ: 1, leanX: 0, rollZ: SNUFF.toppleAngle * fall, offsetY: lift - (lift + POSE.extinguish.sinkDepth) * sink, glow: 0, flash: 0, footPhase: 0 };
}

/** 消灯した本体を隠すまでの実時間 (秒)。 */
export const hideAfterDeath = (snuffed: boolean): number =>
  (snuffed ? SNUFF.toppleSec : POSE.extinguish.squashSec) + POSE.extinguish.sinkSec + 0.05;

function deadPose(sinceDeath: number): Pose {
  const squash = clamp01(sinceDeath / POSE.extinguish.squashSec);
  const sink = clamp01((sinceDeath - POSE.extinguish.squashSec) / POSE.extinguish.sinkSec);
  const s = mix3(NEUTRAL, POSE.extinguish.scale, squash);
  return { scaleX: s[0], scaleY: s[1], scaleZ: s[2], leanX: 0, rollZ: 0, offsetY: -POSE.extinguish.sinkDepth * sink, glow: 0, flash: 0, footPhase: 0 };
}

/** ヒットストップ中のずれ (±0.05u)。毎フレーム変わる。 */
function jitter(realTime: number, seed: number): number {
  return (hash2(seed, Math.floor(realTime * 60), 7) * 2 - 1) * POSE.hitstopJitter;
}

/** pose コンテナに掛ける姿勢。状態と実時間だけで決まる (平滑化は playerAnim が掛ける)。 */
export function computePose(input: PoseInput, transient: PoseTransient, realTime: number, seed: number): Pose {
  if (!input.alive) return transient.snuffed === true ? snuffedPose(transient.sinceDeath ?? Infinity) : deadPose(transient.sinceDeath ?? Infinity);
  const shape = actionShape(input, realTime);
  const scale = times3(shape.scale, landFactor(transient.sinceLand));
  const hitK = transient.sinceHit < POSE.hit.sec ? 1 - transient.sinceHit / POSE.hit.sec : 0;
  const flash = transient.sinceHit < POSE.hit.flashSec ? 1 : 0;
  const side = transient.hitDirX >= 0 ? 1 : -1;
  const roll = hitK > 0 ? side * POSE.hit.rollAmp * hitK * Math.sin(transient.sinceHit * 40) : 0;
  let offsetY = input.inWater ? POSE.water.bobAmp * Math.sin(realTime * TWO_PI * 1.2 + seed) : POSE.idle.bobAmp * Math.sin(realTime * POSE.idle.bobFreq + seed);
  if (transient.frozen) offsetY += jitter(realTime, seed);
  const glowBase = input.inWater ? waterGlow(realTime, input.drown01, seed) : shape.glow;
  return {
    scaleX: scale[0] * lerp(1, 1.1, hitK),
    scaleY: scale[1] * lerp(1, POSE.hit.squash, hitK),
    scaleZ: scale[2] * lerp(1, 1.1, hitK),
    leanX: shape.lean,
    rollZ: roll + (input.inWater ? POSE.water.rollAmp * Math.sin(realTime * TWO_PI * 0.9 + seed * 2) : 0),
    offsetY,
    glow: flash > 0 ? 1 : Math.max(POSE.glow.floor, glowBase),
    flash,
    footPhase: TWO_PI * POSE.move.maxFootHz * clamp01(input.speed01) * realTime,
  };
}

/** pose の平滑化の追従 rate。null なら平滑化せず目標をそのまま使う (着地、被弾、消灯、ダッシュ中)。 */
export function smoothRate(input: PoseInput, transient: PoseTransient): number | null {
  if (!input.alive || input.action === 'dash') return null;
  if (transient.sinceLand < POSE.land.sec || transient.sinceHit < POSE.hit.sec) return null;
  return isRising(input) ? POSE.rise.followRate : POSE.move.followRate;
}

const VICTORY_HOP_SEC = 0.6;
const VICTORY_SPIN_PERIOD = 3;

/** 勝利: 小ジャンプの繰り返しと 3 秒ごとの 1 回転。 */
export function victoryMotion(realTime: number, seed: number): { readonly offsetY: number; readonly yaw: number } {
  const hop = Math.abs(Math.sin((Math.PI * (realTime + seed * 0.1)) / VICTORY_HOP_SEC));
  const spinT = clamp01((realTime % VICTORY_SPIN_PERIOD) / POSE.victory.spinSec);
  return { offsetY: hop * POSE.victory.hopHeight, yaw: TWO_PI * (spinT * spinT * (3 - 2 * spinT)) };
}

/** まばたき: 目の scaleY (1 → 0.1 → 1、0.12 秒、2〜5 秒おき)。 */
export function blinkScale(realTime: number, seed: number): number {
  const cycle = POSE.idle.blinkMaxGap + POSE.idle.blinkDur;
  const n = Math.floor(realTime / cycle);
  const gap = POSE.idle.blinkMinGap + hash2(seed, n, 3) * (POSE.idle.blinkMaxGap - POSE.idle.blinkMinGap);
  const t = realTime - n * cycle - gap;
  if (t < 0 || t > POSE.idle.blinkDur) return 1;
  const k = Math.abs(t / POSE.idle.blinkDur * 2 - 1);
  return lerp(POSE.idle.blinkScaleY, 1, k);
}

/** 震えが最大になるまでの火力の幅 (境目で急に始まらない)。 */
const FLICKER_RAMP = 5;

/** ライトの半径と強度。半径は火力で決まる (濃霧で +1.5)。強度は火力が FLAME.lowWarn (25) 未満で、下がるほど増える ±25% 以内の細かい震えが乗る (大きい揺れは chargeView.lowFlameFlicker)。 */
export function lightParams(flame: number, realTime: number, seed: number, fog: boolean): { readonly radius: number; readonly intensity: number } {
  const L = LIGHTS.player;
  const f = clamp01(flame / 100);
  const radius = L.radiusBase + L.radiusPerFlame * f + (fog ? 1.5 : 0);
  const base = L.intensityBase + L.intensityPerFlame * f;
  const amp = L.flickerAmount * clamp01((L.flickerBelow - flame) / FLICKER_RAMP);
  if (amp <= 0) return { radius, intensity: base };
  const phase = seed * 1.7;
  const n = (Math.sin(realTime * 37 + phase) + 0.6 * Math.sin(realTime * 23.7 + 2 * phase) + 0.4 * Math.sin(realTime * 61 + 3 * phase)) / 2;
  return { radius, intensity: base * (1 + Math.max(-1, Math.min(1, n)) * amp) };
}

/** prev → curr を alpha で補間 (向きは最短回り)。 */
export function interpolatePlayer(prev: PlayerState, curr: PlayerState, alpha: number): { readonly x: number; readonly y: number; readonly z: number; readonly facing: number } {
  return {
    x: lerp(prev.x, curr.x, alpha),
    y: lerp(prev.y, curr.y, alpha),
    z: lerp(prev.z, curr.z, alpha),
    facing: prev.facing + wrapAngle(curr.facing - prev.facing) * alpha,
  };
}

const channel = (c: number, shift: number): number => (c >> shift) & 0xff;
const pack = (r: number, g: number, b: number): number => (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
const scaleColor = (c: number, k: number): number => pack(channel(c, 16) * k, channel(c, 8) * k, channel(c, 0) * k);

/** 足元リングの色。ダッシュ可能なら元の色、クールダウン中は 0.4 倍 (alpha は触らない)。 */
export function footRingTint(color: number, dashReady: boolean): number {
  return dashReady ? color : scaleColor(color, POSE.ring.cooldownTintMul);
}

/**
 * チーム戦か。RoundState にチーム戦の印が無いので参加者から読む: 個人戦の team は id と同じ (全員別々) で、
 * チーム戦は同じ team が並ぶか、team が id と食い違う。
 */
export function isTeamMatch(participants: readonly Pick<ParticipantSpec, 'id' | 'team'>[]): boolean {
  return participants.some((p) => p.team !== p.id) || new Set(participants.map((p) => p.team)).size < participants.length;
}

/** チームの外周リングの色 (TEAM_COLORS: チームは 0 か 1)。 */
export const teamRingTint = (team: number): number => TEAM_COLORS[team === 0 ? 0 : 1];

/** 水中リングの色: 消灯タイマーが進むほど速く (4 → 10Hz) 明滅する。最も暗くて 0.5 倍。 */
export function waterRingTint(color: number, drown01: number, realTime: number): number {
  const hz = lerp(4, 10, clamp01(drown01));
  const wave = 0.5 + 0.5 * Math.sin(realTime * TWO_PI * hz);
  return scaleColor(color, lerp(0.5, 1, wave));
}

/** 添字 = PlayerId の長さ 4。不参加は null (players の添字を使わない。E-6)。 */
export function playerSlots(state: RoundState): readonly (PlayerState | null)[] {
  const slots: (PlayerState | null)[] = [null, null, null, null];
  for (const p of state.players) slots[p.id] = p;
  return slots;
}

export const PLAYER_IDS: readonly PlayerId[] = [0, 1, 2, 3];
