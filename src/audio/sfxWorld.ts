// 世界の出来事の効果音: 鐘、潮、流星、アイテム、突風、移動と水。
import { YO_SCALE, scaleFreq } from './scale';
import type { SfxDef, Voice } from './voices';

const BELL_PARTIALS: readonly (readonly [ratio: number, decay: number, gain: number])[] = [
  [1, 2.5, 0.3], [2, 2.0, 0.18], [2.76, 1.4, 0.12], [4.07, 1.0, 0.08], [5.4, 0.6, 0.05],
];

/** 加算合成の鐘。decayScale で減衰を縮める (BGM の鐘とサドンデスの2連打は短くする)。 */
export function bellVoice(v: Voice, start: number, decayScale: number, gain = 1): void {
  for (const [ratio, decay, g] of BELL_PARTIALS) {
    v.tone({ start, type: 'sine', from: 196 * ratio, dur: decay * decayScale, gain: g * gain, attack: 0.004, floor01: 0.01 });
  }
}

export const bell: SfxDef = { maxSec: 3, play: (v) => bellVoice(v, 0, 1) };

export const tideRise: SfxDef = {
  maxSec: 3,
  play: (v) => {
    v.noise({ dur: 2.5, gain: 0.5, attack: 1.0, filter: { type: 'lowpass', from: 200, q: 0.7 } });
    v.tone({ type: 'sine', from: 55, to: 80, dur: 2.5, gain: 0.15, attack: 1.0 });
    // 小型スピーカーでも聞こえる中域と、終わりぎわの泡。
    v.noise({ dur: 2.5, gain: 0.35, attack: 1.2, filter: { type: 'bandpass', from: 350, to: 900, q: 0.8 } });
    v.noise({ start: 1.6, dur: 0.9, gain: 0.15, attack: 0.3, filter: { type: 'highpass', from: 2500 } });
  },
};

export const suddenDeath: SfxDef = {
  maxSec: 2,
  play: (v) => {
    bellVoice(v, 0, 0.5);
    bellVoice(v, 0.4, 0.5);
    v.tone({ type: 'sawtooth', from: 55, dur: 1, gain: 0.2, attack: 0.1, filter: { type: 'lowpass', from: 300 } });
  },
};

export const itemSpawn: SfxDef = {
  maxSec: 0.15,
  play: (v) => {
    v.tone({ type: 'sine', from: 1320, dur: 0.05, gain: 0.1 });
    v.tone({ start: 0.05, type: 'sine', from: 1760, dur: 0.05, gain: 0.1 });
  },
};

export const pickup: SfxDef = {
  maxSec: 0.25,
  play: (v) => {
    for (let i = 0; i < 4; i++) {
      v.tone({ start: i * 0.06, type: 'triangle', from: scaleFreq(880, YO_SCALE, i), dur: 0.07, gain: 0.22, floor01: 0.12 });
    }
  },
};

export const meteorWarn: SfxDef = {
  // D-2 どおり 2.2 秒 (流星の予告と同じ。F-9 の例外)。
  maxSec: 2.2,
  play: (v) => {
    // 減衰させず、着弾に向けて盛り上げる。
    v.tone({ type: 'sine', from: 1800, to: 500, dur: 2.2, gain: 0.22, attack: 1.9, release: 0.12, vibHz: 6, vibDepth: 40 });
  },
};

export const gust: SfxDef = {
  maxSec: 0.4,
  play: (v) => {
    v.noise({ dur: 0.4, gain: 0.65, attack: 0.08, filter: { type: 'bandpass', from: 500, to: 1500, q: 1 } });
  },
};

export const dash: SfxDef = {
  maxSec: 0.2,
  play: (v) => {
    v.noise({ dur: 0.16, gain: 0.7, filter: { type: 'bandpass', from: 800, to: 2600, q: 1.2 }, sweepSec: 0.12 });
    v.tone({ type: 'triangle', from: 520, to: 180, dur: 0.09, gain: 0.16 });
  },
};

export const waterSkip: SfxDef = {
  maxSec: 0.2,
  play: (v) => {
    v.noise({ dur: 0.16, gain: 0.7, filter: { type: 'bandpass', from: 1200, to: 3600, q: 2 }, sweepSec: 0.12 });
    v.noise({ dur: 0.08, gain: 0.4, filter: { type: 'lowpass', from: 1500 } });
  },
};

export const land: SfxDef = {
  maxSec: 0.1,
  play: (v, p) => {
    const k = Math.min(Math.max(p.intensity, 0), 1);
    v.tone({ type: 'sine', from: 180 + 80 * k, to: 80, dur: 0.08, gain: 0.08 + 0.22 * k });
    // 小型スピーカーでも聞こえる中域の打面。
    v.noise({ dur: 0.09, gain: 0.3 + 0.4 * k, floor01: 0.05, filter: { type: 'bandpass', from: 700, q: 1 } });
  },
};

export const splash: SfxDef = {
  maxSec: 0.4,
  play: (v) => {
    v.noise({ dur: 0.35, gain: 0.3, filter: { type: 'lowpass', from: 3000, to: 400 } });
    v.tone({ type: 'sine', from: 400, to: 150, dur: 0.1, gain: 0.2 });
  },
};

export const recover: SfxDef = {
  maxSec: 0.15,
  play: (v) => {
    v.tone({ type: 'triangle', from: scaleFreq(880, YO_SCALE, 0), dur: 0.07, gain: 0.22, floor01: 0.12 });
    v.tone({ start: 0.07, type: 'triangle', from: scaleFreq(880, YO_SCALE, 2), dur: 0.07, gain: 0.22, floor01: 0.12 });
  },
};
