// BGM の先読みスケジューラ。25ms ごとに起き、250ms 先までのステップを予約する。
import type { MusicIntensity, MusicMode } from '../contracts/audio';
import type { Graph } from './engine';
import { activeLayers, buildPattern, type ActiveLayers, type MusicPattern } from './patterns';
import { scaleFreq } from './scale';
import { bellVoice } from './sfxWorld';
import { createVoice, type Voice } from './voices';

export const SCHEDULER = { tickMs: 25, lookaheadSec: 0.25 } as const;
const ROOT_HZ = 293.66;           // D4
const BAR = 16;
const PLUCK_GAIN = { beat: 0.2, offBeat: 0.13 } as const;
/** ラウンド開始の演出中の笛の音量 (通常 0.1)。 */
const PRE_FIGHT_FLUTE_GAIN = 0.06;
const CROSSFADE_SEC = 0.3;
const PAUSED_LOWPASS_HZ = 300;
const LOWPASS_TAU = 0.05;         // 約 0.15 秒で 95% 追従
/** 頭出しし直した小節頭のベースが、予約済みのベースと近すぎるとき省く間隔 (秒)。 */
const DUP_BASS_SEC = 0.3;
const DEFAULT_INTENSITY: MusicIntensity = { tideStage: 0, suddenDeath: false, fog: false, humansInWater01: 0, roundOver: false, preFight: false };

export interface Music {
  setMode(mode: MusicMode, seed?: number): void;
  setIntensity(p: MusicIntensity): void;
  setPaused(paused: boolean): void;
  setHidden(hidden: boolean): void;
  /** 長い同期処理の前に、予約を sec 秒先まで済ませる (BGM に穴が開かないように)。 */
  prime(sec: number): void;
  /** 先読み 1 回分 (テスト用に公開。通常はタイマーが呼ぶ)。 */
  tick(): void;
  dispose(): void;
}

interface Bed { readonly gain: GainNode; readonly pattern: MusicPattern; readonly mode: MusicMode }

export function createMusic(graph: Graph): Music {
  const { ctx } = graph;
  let mode: MusicMode = 'off';
  let intensity = DEFAULT_INTENSITY;
  let paused = false;
  let bed: Bed | null = null;
  let step = 0;
  let nextTime = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let hidden = false;
  /** roundOver が true になった時刻 (false の間は null)。 */
  let roundOverAt: number | null = null;

  const layers = (): ActiveLayers =>
    activeLayers(mode, intensity, roundOverAt === null ? 0 : Math.max(0, ctx.currentTime - roundOverAt));

  const applyLowpass = (): void => {
    const target = paused ? PAUSED_LOWPASS_HZ : layers().lowpassHz;
    graph.bgmLowpass.frequency.setTargetAtTime(target, ctx.currentTime, LOWPASS_TAU);
    graph.bgmLowpass2.frequency.setTargetAtTime(target, ctx.currentTime, LOWPASS_TAU);
  };

  const fadeOut = (old: Bed): void => {
    const now = ctx.currentTime;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(old.gain.gain.value, now);
    old.gain.gain.linearRampToValueAtTime(0, now + CROSSFADE_SEC);
    setTimeout(() => { try { old.gain.disconnect(); } catch { /* 無視 */ } }, (CROSSFADE_SEC + 0.2) * 1000);
  };

  const newBed = (m: MusicMode, seed: number): Bed => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + CROSSFADE_SEC);
    gain.connect(graph.bgmBus);
    return { gain, pattern: buildPattern(seed, m), mode: m };
  };

  const voiceAt = (b: Bed, t: number): { v: Voice; done: () => void } => {
    const v = createVoice(graph, b.gain, t, () => undefined);
    return { v, done: () => v.seal() };
  };

  let lastBarBassAt = -1e9;
  const playStep = (b: Bed, s: number, t: number, L: ActiveLayers, stepSec: number): void => {
    const p = b.pattern;
    const i = s % p.steps;
    const { v, done } = voiceAt(b, t);
    const at = (f: (x: Voice) => void): void => f(v);
    if (L.drum && p.drum[i]) at((x) => kick(x, 0, 0.45));
    else if (L.drumFill && i % 16 >= 8) at((x) => kick(x, 0, 0.22));
    if (L.hat && p.hat[i]) at((x) => x.noise({ dur: 0.03, gain: 0.12, filter: { type: 'bandpass', from: 6000, q: 1 } }));
    const bass = p.bass[i];
    const dupBass = i % BAR === 0 && Math.abs(t - lastBarBassAt) < DUP_BASS_SEC;
    if (L.bass && bass !== null && bass !== undefined && (!L.bassRootOnly || i % BAR === 0) && !dupBass) {
      if (i % BAR === 0) lastBarBassAt = t;
      at((x) => x.tone({ type: 'triangle', from: scaleFreq(ROOT_HZ, L.scale, bass), dur: stepSec * 7, gain: 0.3, attack: 0.01 }));
    }
    const pluck = p.pluck[i];
    if (L.pluck && pluck !== null && pluck !== undefined && (!L.pluckSparse || i % 2 === 0) && (!L.preFight || i % 8 === 0)) {
      at((x) => pluckNote(x, scaleFreq(ROOT_HZ, L.scale, pluck), i % 4 === 0 ? PLUCK_GAIN.beat : PLUCK_GAIN.offBeat));
    }
    const flute = p.flute[i];
    if (L.flute && flute !== null && flute !== undefined) at((x) => fluteNote(x, scaleFreq(ROOT_HZ, L.scale, flute), stepSec * 7, L.preFight ? PRE_FIGHT_FLUTE_GAIN : 0.1));
    if (L.bell && i % 16 === 0) at((x) => bellVoice(x, 0, 0.5, 0.5));
    done();
  };

  const reserve = (aheadSec: number): void => {
    if (bed === null || hidden || mode === 'off') return;
    const L = layers();
    const stepSec = 60 / L.bpm / 4;
    const horizon = ctx.currentTime + aheadSec;
    if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.02;
    while (nextTime < horizon) {
      playStep(bed, step, nextTime, L, stepSec);
      step += 1;
      nextTime += stepSec;
    }
  };

  const tick = (): void => reserve(SCHEDULER.lookaheadSec);

  const startTimer = (): void => {
    if (timer === null) timer = setInterval(tick, SCHEDULER.tickMs);
  };
  const stopTimer = (): void => {
    if (timer !== null) { clearInterval(timer); timer = null; }
  };

  return {
    setMode(next, seed = 1) {
      if (bed !== null) fadeOut(bed);
      mode = next;
      roundOverAt = intensity.roundOver ? ctx.currentTime : null;
      step = 0;
      nextTime = ctx.currentTime;
      if (next === 'off') {
        bed = null;
        stopTimer();
      } else {
        bed = newBed(next, seed);
        if (!hidden) startTimer();
      }
      applyLowpass();
    },
    setIntensity(p) {
      if (intensity.preFight && !p.preFight && bed !== null) {
        // 「はじめ!」と BGM の 1 拍目をそろえる (小節の頭から、今すぐ始める)。
        step -= step % BAR;
        nextTime = ctx.currentTime + 0.02;
      }
      if (!intensity.roundOver && p.roundOver && bed !== null) {
        // 決着: 先読み済みの戦闘の刻みを捨て、決着用のレイヤー (ベースの根音) を今すぐ始める。
        step -= step % BAR;
        nextTime = ctx.currentTime + 0.02;
      }
      if (p.roundOver && roundOverAt === null) roundOverAt = ctx.currentTime;
      else if (!p.roundOver) roundOverAt = null;
      intensity = p;
      applyLowpass();
    },
    setPaused(value) {
      paused = value;
      applyLowpass();
    },
    setHidden(value) {
      hidden = value;
      if (value) stopTimer();
      else if (bed !== null) { nextTime = ctx.currentTime + 0.05; startTimer(); }
    },
    tick,
    prime: reserve,
    dispose() {
      stopTimer();
      if (bed !== null) { try { bed.gain.disconnect(); } catch { /* 無視 */ } }
      bed = null;
    },
  };
}

function kick(v: Voice, start: number, gain: number): void {
  v.tone({ start, type: 'sine', from: 110, to: 55, dur: 0.12, gain });
  v.noise({ start, dur: 0.02, gain: gain * 0.3, filter: { type: 'highpass', from: 3000 } });
}

function pluckNote(v: Voice, freq: number, gain: number): void {
  for (const cents of [-6, 6]) {
    v.tone({ type: 'triangle', from: freq, dur: 0.32, gain, detuneCents: cents, attack: 0.003, floor01: 0.03 });
  }
}

function fluteNote(v: Voice, freq: number, dur: number, gain: number): void {
  const common = { from: freq, dur, gain, attack: 0.15, release: 0.2, vibHz: 5, vibDepth: freq * 0.006 } as const;
  v.tone({ ...common, type: 'sine' });
  v.tone({ ...common, type: 'triangle', gain: gain * 0.4 });
}
