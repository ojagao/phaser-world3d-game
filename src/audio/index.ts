// 音のエンジン。AudioContext は unlock() の中で初めて作る。無い環境では無音のダミーになる。
import type { AudioEngine, MusicIntensity, MusicMode, SfxId, SfxOptions } from '../contracts/audio';
import { BUS, createContextHost, type Graph } from './engine';
import { createMusic, type Music } from './music';
import { allowVoice, emptyLimiter, type LimiterState } from './limiter';
import { SFX, maxSecFor } from './sfx';
import { createVoice, type Voice } from './voices';
import { playWaterLoop } from './waterLoop';

export interface AudioDeps { readonly createContext: (() => AudioContext) | null }

const GAIN_TAU = 0.02;
const PAUSE_FADE_SEC = 0.05;
/** ポーズ中も鳴らすメニューと進行の効果音。 */
const UI_SFX: ReadonlySet<SfxId> = new Set<SfxId>(['uiMove', 'uiConfirm', 'uiCancel', 'pause', 'countdown', 'roundWin', 'matchWin', 'roundLose', 'matchLose', 'record']);
const DEFAULT_INTENSITY: MusicIntensity = { tideStage: 0, suddenDeath: false, fog: false, humansInWater01: 0, roundOver: false, preFight: false };

function defaultCreateContext(): (() => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return Ctor ? () => new Ctor() : null;
}

interface Playing { readonly id: string; readonly endsAt: number; readonly voice: Voice }

export function createAudioEngine(deps?: AudioDeps): AudioEngine {
  const createContext = deps === undefined ? defaultCreateContext() : deps.createContext;

  // 解禁前に呼ばれた設定。解禁後に反映する。
  let bgmVolume = 0.7;
  let seVolume = 0.8;
  let sfxScale = 1;
  let mode: MusicMode = 'off';
  let seed = 1;
  let intensity = DEFAULT_INTENSITY;
  let paused = false;
  let hidden = false;

  let music: Music | null = null;
  /** music に実際に渡した mode と seed (同じ値での呼び直しで曲が頭に戻らないように)。 */
  let applied: { readonly mode: MusicMode; readonly seed: number } | null = null;
  let limiter: LimiterState = emptyLimiter();
  let playing: readonly Playing[] = [];
  const waters = new Map<string, Voice>();

  const applyVolumes = (g: Graph): void => {
    const t = g.ctx.currentTime;
    g.seBus.gain.setTargetAtTime(seVolume * sfxScale * BUS.se, t, GAIN_TAU);
    g.bgmBus.gain.setTargetAtTime(bgmVolume * BUS.bgm, t, GAIN_TAU);
  };

  const host = createContextHost(createContext, (g) => {
    g.seBus.gain.value = seVolume * sfxScale * BUS.se;
    g.bgmBus.gain.value = bgmVolume * BUS.bgm;
    applyWorldBus(g, true);
    music = createMusic(g);
    music.setHidden(hidden);
    music.setIntensity(intensity);
    music.setPaused(paused);
    music.setMode(mode, seed);
    applied = { mode, seed };
    if (hidden) host.setHidden(true);
  });

  const applyWorldBus = (g: Graph, immediate: boolean): void => {
    const target = paused ? 0 : 1;
    const gp = g.worldBus.gain;
    if (immediate) { gp.value = target; return; }
    const t = g.ctx.currentTime;
    gp.cancelScheduledValues(t);
    gp.setValueAtTime(gp.value, t);
    gp.linearRampToValueAtTime(target, t + PAUSE_FADE_SEC);
  };

  const panned = (g: Graph, pan: number, gain = 1, bus: GainNode = g.worldBus): { out: AudioNode; release: () => void } => {
    const hasPanner = typeof g.ctx.createStereoPanner === 'function';
    const vol = gain < 1 ? g.ctx.createGain() : null;
    if (vol !== null) vol.gain.value = Math.max(0, Math.min(1, gain));
    if (!hasPanner) {
      if (vol === null) return { out: bus, release: () => undefined };
      vol.connect(bus);
      return { out: vol, release: () => { try { vol.disconnect(); } catch { /* 無視 */ } } };
    }
    const p = g.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(bus);
    if (vol !== null) vol.connect(p);
    return {
      out: vol ?? p,
      release: () => {
        try { p.disconnect(); } catch { /* 無視 */ }
        try { vol?.disconnect(); } catch { /* 無視 */ }
      },
    };
  };

  const stealVoice = (stealId: string | null, endsAt: number | null): void => {
    if (endsAt === null) return;
    const victim = playing.find((p) => p.id === stealId && p.endsAt === endsAt) ?? playing.find((p) => p.endsAt === endsAt);
    if (victim === undefined) return;
    victim.voice.kill();
    playing = playing.filter((p) => p !== victim);
  };

  const playSfx = (id: SfxId, opts?: SfxOptions): void => {
    const g = host.graph();
    if (g === null || !host.isRunning() || hidden) return;
    const def = SFX[id];
    const now = g.ctx.currentTime;
    const maxSec = Math.min(def.maxSec, maxSecFor(id));
    const decision = allowVoice(limiter, id, now, maxSec);
    if (!decision.allow) return;
    limiter = decision.state;
    stealVoice(decision.stealId, decision.steal);
    const route = panned(g, opts?.pan ?? 0, opts?.gain ?? 1, UI_SFX.has(id) ? g.uiBus : g.worldBus);
    const voice = createVoice(g, route.out, now, () => {
      route.release();
      playing = playing.filter((p) => p.voice !== voice);
    });
    playing = [...playing, { id, endsAt: now + maxSec, voice }];
    def.play(voice, { intensity: opts?.intensity ?? 1, pitchStep: opts?.pitchStep ?? 0 });
    voice.seal();
  };

  const startWater = (key: string, pan: number): void => {
    const g = host.graph();
    if (g === null || !host.isRunning() || hidden || waters.has(key)) return;
    const route = panned(g, pan);
    const voice = createVoice(g, route.out, g.ctx.currentTime, () => {
      route.release();
      if (waters.get(key) === voice) waters.delete(key);
    });
    playWaterLoop(voice);
    voice.seal();
    waters.set(key, voice);
  };

  const stopWater = (key: string): void => {
    const voice = waters.get(key);
    if (voice === undefined) return;
    waters.delete(key);
    voice.kill(0.15);
  };

  return {
    unlock: () => host.unlock(),
    isRunning: () => host.isRunning(),
    setVolumes(bgm, se) {
      bgmVolume = Math.max(0, Math.min(1, bgm));
      seVolume = Math.max(0, Math.min(1, se));
      const g = host.graph();
      if (g !== null) applyVolumes(g);
    },
    setSfxGain(scale) {
      sfxScale = Math.max(0, scale);
      const g = host.graph();
      if (g !== null) applyVolumes(g);
    },
    playSfx,
    startWater,
    stopWater,
    setMusic(next, nextSeed) {
      mode = next;
      if (nextSeed !== undefined) seed = nextSeed;
      if (music === null || (applied?.mode === mode && applied.seed === seed)) return;
      applied = { mode, seed };
      music.setMode(mode, seed);
    },
    primeMusic(sec) {
      music?.prime(sec);
    },
    setMusicIntensity(p) {
      intensity = p;
      music?.setIntensity(p);
    },
    setPaused(value) {
      paused = value;
      music?.setPaused(value);
      const g = host.graph();
      if (g !== null) applyWorldBus(g, false);
    },
    setSuspended(value) {
      hidden = value;
      music?.setHidden(value);
      host.setHidden(value);
    },
    dispose() {
      for (const key of [...waters.keys()]) stopWater(key);
      for (const p of playing) p.voice.kill(0.02);
      playing = [];
      music?.dispose();
      music = null;
      applied = null;
      host.dispose();
    },
  };
}
