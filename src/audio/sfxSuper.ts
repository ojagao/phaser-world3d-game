// 改訂9 (灯気と奥義) の効果音。火種、段上がり、奥義の構えと発動、吹き消し、風前の灯。
import { YO_SCALE, scaleFreq } from './scale';
import { bellVoice } from './sfxWorld';
import type { SfxDef } from './voices';

/** 灯気が高いほど高い音: pitchStep (0〜) を陽音階の度数にし、上は 2 オクターブで止める。 */
const MAX_DEGREE = 10;
const clampStep = (step: number): number => Math.min(Math.max(Math.round(step), 0), MAX_DEGREE);

export const emberPickup: SfxDef = {
  maxSec: 0.25,
  play: (v, p) => {
    const f = scaleFreq(660, YO_SCALE, clampStep(p.pitchStep));
    v.tone({ type: 'sine', from: f, dur: 0.09, gain: 0.2, floor01: 0.1 });
    v.tone({ start: 0.05, type: 'sine', from: f * 1.5, dur: 0.12, gain: 0.14, floor01: 0.05 });
    v.noise({ dur: 0.03, gain: 0.05, filter: { type: 'highpass', from: 5000 } });
  },
};

export const emberBig: SfxDef = {
  maxSec: 0.7,
  play: (v) => {
    [523, 784, 1046].forEach((hz, i) => v.tone({ start: i * 0.07, type: 'sine', from: hz, dur: 0.45, gain: 0.22, attack: 0.006, floor01: 0.02 }));
    v.noise({ dur: 0.05, gain: 0.06, filter: { type: 'highpass', from: 5000 } });
  },
};

export const emberWarn: SfxDef = {
  maxSec: 0.4,
  play: (v) => {
    v.tone({ type: 'triangle', from: 440, to: 740, dur: 0.3, gain: 0.14, attack: 0.15, release: 0.1 });
    v.tone({ start: 0.12, type: 'sine', from: 1480, dur: 0.2, gain: 0.07, floor01: 0.1 });
  },
};

export const chargeLevelUp: SfxDef = {
  maxSec: 0.4,
  play: (v) => {
    [660, 880, 1320].forEach((hz, i) => v.tone({ start: i * 0.07, type: 'triangle', from: hz, dur: 0.16, gain: 0.22, floor01: 0.08 }));
    v.noise({ start: 0.14, dur: 0.1, gain: 0.07, filter: { type: 'highpass', from: 6000 } });
  },
};

export const superReady: SfxDef = {
  maxSec: 1,
  play: (v) => {
    bellVoice(v, 0, 0.4, 0.6);
    v.tone({ start: 0.05, type: 'sine', from: 1568, dur: 0.6, gain: 0.1, vibHz: 9, vibDepth: 20, floor01: 0.05 });
  },
};

/** 0.45 秒で一番上まで上がり切る (sweepSec = dur)。 */
export const WINDUP_SEC = 0.45;

export const superWindup: SfxDef = {
  maxSec: WINDUP_SEC,
  play: (v) => {
    v.tone({ type: 'sawtooth', from: 70, to: 700, dur: WINDUP_SEC, gain: 0.16, attack: 0.4, release: 0.04, filter: { type: 'lowpass', from: 200, to: 2400 } });
    v.tone({ type: 'sine', from: 110, to: 880, dur: WINDUP_SEC, gain: 0.22, attack: 0.4, release: 0.04 });
    v.noise({ dur: WINDUP_SEC, gain: 0.1, attack: 0.4, release: 0.04, filter: { type: 'bandpass', from: 400, to: 4000, q: 1.2 } });
  },
};

/** 全効果音でいちばん大きい。同時に鳴る山の合計は 1.37 (爆発は 0.95)。 */
export const superRelease: SfxDef = {
  maxSec: 1,
  play: (v) => {
    v.noise({ dur: 0.85, gain: 0.5, filter: { type: 'lowpass', from: 5000, to: 150 } });
    v.tone({ type: 'sine', from: 80, to: 28, dur: 0.8, gain: 0.5 });
    v.tone({ start: 0.03, type: 'sine', from: 55, to: 25, dur: 0.9, gain: 0.25, attack: 0.02 });
    v.noise({ dur: 0.06, gain: 0.12, filter: { type: 'highpass', from: 3000 } });
    v.tone({ start: 0.08, type: 'sawtooth', from: 900, to: 200, dur: 0.4, gain: 0.08, filter: { type: 'lowpass', from: 3000, to: 400 } });
  },
};

export const superCancel: SfxDef = {
  maxSec: 0.35,
  play: (v) => {
    v.tone({ type: 'sine', from: 620, to: 120, dur: 0.3, gain: 0.24, floor01: 0.02 });
    v.tone({ type: 'square', from: 310, to: 60, dur: 0.25, gain: 0.07, filter: { type: 'lowpass', from: 1200, to: 200 } });
    v.noise({ dur: 0.25, gain: 0.08, filter: { type: 'bandpass', from: 2400, to: 500, q: 1 } });
  },
};

/** 「ふっ」と息で消す。水の音 (低い唸りと泡) ではなく、短い息の風切り音だけ。 */
export const snuff: SfxDef = {
  maxSec: 0.3,
  play: (v) => {
    v.noise({ dur: 0.22, gain: 0.3, attack: 0.03, filter: { type: 'bandpass', from: 2200, to: 900, q: 0.9 } });
    v.noise({ start: 0.02, dur: 0.1, gain: 0.07, attack: 0.02, filter: { type: 'highpass', from: 5500 } });
    v.tone({ type: 'sine', from: 420, to: 250, dur: 0.12, gain: 0.06 });
  },
};

/** 風前の灯に入った瞬間の、下がっていく 1 回だけの音 (音を重ねて繰り返さない)。 */
export const lowFlame: SfxDef = {
  maxSec: 0.45,
  play: (v) => {
    v.tone({ type: 'triangle', from: 220, to: 131, dur: 0.4, gain: 0.2, attack: 0.02, floor01: 0.05 });
    v.noise({ dur: 0.3, gain: 0.04, attack: 0.05, filter: { type: 'bandpass', from: 1500, to: 500, q: 1 } });
  },
};
