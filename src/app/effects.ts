// FlowEffect の実行 (F-15)。種類ごとに正しい相手を呼ぶだけの配線。Phaser は型としてすら読まない。
import type { AudioEngine } from '../contracts/audio';
import type { InputHub } from '../contracts/input';
import type { CameraMode, Stage } from '../contracts/render';
import { FIREWORK, SHAKE_SCALE } from '../config/integration';
import { PLAYER_COLORS } from '../config/palette';
import { hash2 } from '../shared/rng';
import type { PlayerId, RoundConfig } from '../sim/types';
import type { FlowEffect } from './flowTypes';
import type { SaveData, Settings } from './saveTypes';

const SHAKE: Readonly<Record<Settings['shake'], number>> = SHAKE_SCALE;

/** セッション (島、sim、時計、カメラの指定) を持つ側が実装する操作。GameScene が渡す。 */
export interface SessionHost {
  startAttract(): void;
  startRound(config: RoundConfig): void;
  beginFight(): void;
  stopSession(): void;
  setCamera(mode: CameraMode, focusIds: readonly PlayerId[], duration: number): void;
  setDawn(on: boolean): void;
  setTimeScale(scale: number): void;
  fastForward(): void;
  launchFireworks(ids: readonly PlayerId[]): void;
  setQuality(quality: Settings['quality']): void;
  persist(data: SaveData): void;
}

export interface EffectDeps {
  readonly audio: Pick<AudioEngine, 'playSfx' | 'setMusic' | 'setVolumes'>;
  readonly input: Pick<InputHub, 'setSoloKeyboard' | 'setRumbleEnabled'>;
  readonly stage: Pick<Stage, 'setShakeScale'>;
  readonly host: SessionHost;
  /** BGM の種 (マッチの種など)。 */
  readonly musicSeed: () => number;
}

export interface FireworkShot { readonly delaySec: number; readonly x: number; readonly y: number; readonly z: number; readonly color: number }

/** 島の上空に 6 発。位置は seed から決める (同じ種なら同じ)。色は勝者の色を順に使う。 */
export function planFireworks(ids: readonly PlayerId[], seed: number): readonly FireworkShot[] {
  if (ids.length === 0) return [];
  return Array.from({ length: FIREWORK.count }, (_, i) => {
    const angle = hash2(seed, i, 0xf1) * Math.PI * 2;
    const radius = Math.sqrt(hash2(seed, i, 0xf2)) * FIREWORK.spread;
    const id = ids[i % ids.length] ?? 0;
    return {
      delaySec: i * FIREWORK.intervalSec,
      x: Math.cos(angle) * radius,
      y: FIREWORK.yMin + hash2(seed, i, 0xf3) * (FIREWORK.yMax - FIREWORK.yMin),
      z: Math.sin(angle) * radius,
      color: PLAYER_COLORS[id] ?? 0xffffff,
    };
  });
}

function applySettings(settings: Settings, d: EffectDeps): void {
  d.audio.setVolumes(settings.bgmVolume, settings.seVolume);
  d.stage.setShakeScale(SHAKE_SCALE[settings.shake]);
  d.input.setRumbleEnabled(settings.rumble);
  d.host.setQuality(settings.quality);
}

export function runEffect(effect: FlowEffect, d: EffectDeps): void {
  const host = d.host;
  switch (effect.type) {
    case 'startAttract': host.startAttract(); break;
    case 'startRound': host.startRound(effect.config); break;
    case 'beginFight': host.beginFight(); break;
    case 'stopSession': host.stopSession(); break;
    case 'camera': host.setCamera(effect.mode, effect.focusIds, effect.duration); break;
    case 'sfx': d.audio.playSfx(effect.id); break;
    case 'music': d.audio.setMusic(effect.mode, d.musicSeed()); break;
    case 'fireworks': host.launchFireworks(effect.ids); break;
    case 'dawn': host.setDawn(effect.on); break;
    case 'timeScale': host.setTimeScale(effect.scale); break;
    case 'fastForward': host.fastForward(); break;
    case 'soloKeyboard': d.input.setSoloKeyboard(effect.device, effect.actions); break;
    case 'applySettings': applySettings(effect.settings, d); break;
    case 'save': host.persist(effect.data); break;
  }
}

export function runEffects(effects: readonly FlowEffect[], d: EffectDeps): void {
  for (const effect of effects) runEffect(effect, d);
}
