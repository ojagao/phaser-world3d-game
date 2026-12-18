// パーティクルのエミッタ 13 本 (B-8)。すべて emitting: false で作り、emitParticle で出す。蛍だけ emitting: true。
// explode() は使わない (emitting を false に固定してしまうため。G-7)。
import type Phaser from 'phaser';
import { FIREFLY, PARTICLES, type EmitterKey, type EmitterSpec } from '../../config/feel/particles';
import { PLAYER_COLORS } from '../../config/palette';
import { TEX } from '../../config/assets';
import type { QualityTier } from '../../contracts/render';
import { mixColor, scaleColor, type Emitter, type World } from './worldTypes';

export interface EmitDir { readonly x: number; readonly y: number; readonly z: number }

export interface Emitters {
  readonly all: readonly Emitter[];
  emit(key: EmitterKey, count: number, x: number, y: number, z: number, dir?: EmitDir): void;
  /** 円周上の点から外向きに出す。 */
  emitRing(key: EmitterKey, count: number, x: number, y: number, z: number, radius: number): void;
  firework(count: number, x: number, y: number, z: number, color: number): void;
  setPaused(paused: boolean): void;
  setQuality(tier: QualityTier): void;
}

/** 輪状のバーストの、粒の向きの上向き成分と広がり (度)。 */
const RING_LIFT = 0.35;
const RING_SPREAD = 30;
/** 直接向きを指定したときの広がり (度)。 */
const DIRECTED_SPREAD = 40;

type EmitterConfig = Phaser.Types.GameObjects.World3D.ParticleEmitter3DConfig;

function toConfig(spec: EmitterSpec, name: string, color: number | null): EmitterConfig {
  const tintFrom = spec.tintFrom ?? color ?? 0xffffff;
  const tintTo = spec.tintTo ?? (color === null ? tintFrom : scaleColor(color, 0.35));
  return {
    name,
    frame: typeof spec.frame === 'string' ? spec.frame : [...spec.frame],
    maxParticles: spec.max,
    emitting: false,
    lifespan: { min: spec.lifeMs[0], max: spec.lifeMs[1] },
    speed: { min: spec.speed[0], max: spec.speed[1] },
    spread: spec.spread,
    gravityY: spec.gravityY,
    size: { start: spec.sizeFrom, end: spec.sizeTo },
    alpha: { start: spec.alphaFrom, end: spec.alphaTo },
    tint: { start: tintFrom, end: tintTo },
    blendMode: spec.blend,
    glow: spec.glow,
  };
}

function trailColor(key: EmitterKey): number | null {
  const m = /^trail(\d)$/.exec(key);
  return m ? (PLAYER_COLORS[Number(m[1])] ?? 0xffffff) : null;
}

export function createEmitters(world: World, quality: QualityTier): Emitters {
  const keys = Object.keys(PARTICLES) as EmitterKey[];
  const byKey = {} as Record<EmitterKey, Emitter>;
  const all: Emitter[] = [];
  for (const key of keys) {
    const emitter = world.addParticles(0, 0, 0, TEX.atlas, toConfig(PARTICLES[key], key, trailColor(key)));
    byKey[key] = emitter;
    all.push(emitter);
  }
  // 蛍は常時放出 (画質「低」では止める)
  const firefly = byKey.firefly;
  firefly.setPosition(FIREFLY.position.x, FIREFLY.position.y, FIREFLY.position.z);
  firefly.zone.set(FIREFLY.zone.x, FIREFLY.zone.y, FIREFLY.zone.z);
  firefly.frequency = FIREFLY.frequency;
  const setFireflies = (tier: QualityTier): void => {
    const on = tier !== 'low';
    firefly.emitting = on;
    firefly.setVisible(on);
  };
  setFireflies(quality);

  const withDirection = (e: Emitter, dir: EmitDir, spread: number, run: () => void): void => {
    const baseSpread = e.spread;
    e.direction.set(dir.x, dir.y, dir.z);
    e.spread = spread;
    run();
    e.direction.set(0, 1, 0);
    e.spread = baseSpread;
  };

  return {
    all,
    emit(key, count, x, y, z, dir) {
      const e = byKey[key];
      if (dir === undefined) e.emitParticle(count, x, y, z);
      else withDirection(e, dir, DIRECTED_SPREAD, () => e.emitParticle(count, x, y, z));
    },
    emitRing(key, count, x, y, z, radius) {
      const e = byKey[key];
      const n = Math.max(1, Math.round(count));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        withDirection(e, { x: dx, y: RING_LIFT, z: dz }, RING_SPREAD, () => e.emitParticle(1, x + dx * radius, y, z + dz * radius));
      }
    },
    firework(count, x, y, z, color) {
      const e = byKey.firework;
      e.tint.start = mixColor(color, 0xffffff, 0.35);
      e.tint.end = scaleColor(color, 0.6);
      e.emitParticle(count, x, y, z);
    },
    setPaused(paused) {
      for (const e of all) e.active = !paused;
    },
    setQuality: setFireflies,
  };
}
