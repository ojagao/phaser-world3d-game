// 火種、灯気の輪、奥義の構え、風前の灯の見た目を決める純粋関数 (改訂9 1-9)。phaser を import しない。
import { AURA, EMBER_FX, LOW_FLAME, SUPER_FX } from '../../config/feel/decals';
import { FLAME, SUPER } from '../../config/tuning';
import { clamp01, easeOutBack, lerp, smoothstep } from '../../shared/math';
import { SUPER_EDGE } from './superFx';
import type { EmberState, EmberWarnState } from '../../sim/types';

const TWO_PI = Math.PI * 2;

export interface EmberView {
  readonly y: number;
  readonly scale: number;
  readonly alpha: number;
  readonly color: number;
  readonly radius: number;
  readonly coronaSize: number;
}

/** 火種 1 個の見た目。現れたときにふくらみ、落とした火種は終わりが近いと点滅する。 */
export function emberView(e: EmberState, realTime: number): EmberView {
  const spec = e.big ? EMBER_FX.big : EMBER_FX.small;
  const bob = Math.sin(realTime * TWO_PI * spec.bobHz + e.id * 1.7) * spec.bobAmp;
  const pop = e.age >= EMBER_FX.popSec ? 1 : Math.max(0.01, easeOutBack(clamp01(e.age / EMBER_FX.popSec)));
  const left = e.ttl === null ? Infinity : e.ttl - e.age;
  const blinking = left < EMBER_FX.drop.blinkBelowSec;
  const wave = Math.sin(realTime * TWO_PI * EMBER_FX.drop.blinkHz) > 0 ? 1 : 0.25;
  return {
    y: e.groundY + spec.hover + bob,
    scale: pop,
    alpha: blinking ? wave : 1,
    color: e.ttl === null ? spec.color : EMBER_FX.drop.color,
    radius: spec.radius,
    coronaSize: spec.coronaSize,
  };
}

export interface WarnView {
  /** 光の柱の高さの割合 (0〜1)。予告の最初の 0.4 秒で伸びる。 */
  readonly beamGrow: number;
  readonly beamAlpha: number;
  /** 地面の輪の半径と明るさ。輪は縮みながら脈打つ。 */
  readonly ringRadius: number;
  readonly ringAlpha: number;
}

const WARN_GROW_SEC = 0.4;
const WARN_SHRINK_SPAN = 0.45;

export function warnView(w: EmberWarnState, realTime: number): WarnView {
  const pulse = 0.5 + 0.5 * Math.sin(realTime * TWO_PI * EMBER_FX.warn.pulseHz);
  const grow = clamp01(w.t / WARN_GROW_SEC);
  const shrink = 1 - WARN_SHRINK_SPAN * clamp01(w.t / 3);
  return {
    beamGrow: grow,
    beamAlpha: lerp(0.35, 0.7, pulse) * grow,
    ringRadius: EMBER_FX.warn.ringRadius * shrink,
    ringAlpha: lerp(0.55, 1, pulse),
  };
}

export interface Vec3 { readonly x: number; readonly y: number; readonly z: number }

/** 吸い込みの軌跡の位置 (k = 0〜1)。始めはゆっくり、終わりは速く。途中で弧を描いて持ち上がる。 */
export function flightPosition(from: Vec3, to: Vec3, k: number): Vec3 {
  const t = clamp01(k);
  const e = t * t;
  return {
    x: lerp(from.x, to.x, e),
    y: lerp(from.y, to.y, e) + Math.sin(Math.PI * t) * EMBER_FX.flight.arc,
    z: lerp(from.z, to.z, e),
  };
}

export const flightScale = (k: number): number => lerp(1, EMBER_FX.flight.endScale, clamp01(k));

export interface AuraRing { readonly radius: number; readonly alpha: number }

/** 灯気の段 (0〜3) の足元の輪。段 n の輪は n 本。呼吸で半径が少し伸び縮みし、外の輪ほど位相がずれる。 */
export function auraRings(level: number, realTime: number): readonly AuraRing[] {
  const n = Math.max(0, Math.min(3, Math.floor(level)));
  return AURA.radii.slice(0, n).map((r, i) => {
    const wave = Math.sin(realTime * TWO_PI * AURA.breathe.hz - i * 0.9);
    return { radius: r + wave * AURA.breathe.amp, alpha: (AURA.alpha[i] ?? 0.6) * (0.8 + 0.2 * wave) };
  });
}

/** 奥義の構えの輪: 経過 actionT 秒で半径が start → SUPER.radius へ広がる (終わりに向けて速く)。 */
export function windupRing(actionT: number): AuraRing {
  const k = clamp01(actionT / SUPER.windup);
  const grown = 1 - Math.pow(1 - k, 2);
  return {
    radius: lerp(SUPER_FX.windupRingStart, SUPER.radius, grown),
    alpha: lerp(SUPER_FX.windupAlphaFrom, 1, k),
  };
}

/** 広がる輪の明るさに掛ける倍率。縁に着くころ (構えの後半) は 0.35 まで引き、縁の朱を白く潰さない。 */
export function windupRingFade(actionT: number): number {
  return 1 - 0.65 * smoothstep(0.55, 1, clamp01(actionT / SUPER.windup));
}

/** 構えの縁 (半径 SUPER.radius に固定。朱): 構えの進みで濃くなり、細かく点滅する。 */
export function windupEdge(actionT: number, realTime: number): { readonly alpha: number; readonly width: number } {
  const k = clamp01(actionT / SUPER.windup);
  const pulse = 1 - SUPER_EDGE.pulseDepth * (0.5 + 0.5 * Math.sin(realTime * TWO_PI * SUPER_EDGE.pulseHz));
  return { alpha: lerp(SUPER_EDGE.alphaFrom, 1, k) * pulse, width: SUPER_EDGE.width };
}

/**
 * 風前の灯のちらつき: 灯りの強度と胴の発光に掛ける倍率。火力が FLAME.lowWarn 以上なら 1。
 * 境目は HUD、poseMath.lightParams (細かい震え) と同じ FLAME.lowWarn の 1 か所。この関数は大きくゆっくり揺れる成分を担う。
 */
export function lowFlameFlicker(flame: number, realTime: number, seed: number): { readonly light: number; readonly glow: number } {
  if (!(flame < FLAME.lowWarn)) return { light: 1, glow: 1 };
  const [a, b, c] = LOW_FLAME.hz;
  const n = (Math.sin(realTime * TWO_PI * a + seed) + 0.7 * Math.sin(realTime * TWO_PI * b + seed * 2.3) + 0.5 * Math.sin(realTime * TWO_PI * c + seed * 3.1)) / 2.2;
  const k = clamp01(n * 0.5 + 0.5);
  // 火力が 0 に近いほど暗い側へ寄る
  const weak = 1 - clamp01(flame / FLAME.lowWarn) * 0.5;
  return {
    light: Math.max(0.05, 1 - LOW_FLAME.lightAmp * (1 - k) * 2 * weak),
    glow: Math.max(0.2, 1 - LOW_FLAME.glowAmp * (1 - k) * 2 * weak),
  };
}
