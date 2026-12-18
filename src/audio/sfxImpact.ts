// 打撃と爆発の効果音。
import { YO_SCALE, scaleFreq } from './scale';
import type { SfxDef, Voice } from './voices';

/** 当たりの強さ (feelRouter は 1〜1.5 を渡す) を 0〜1 に。1 未満の経路 (タイトル背景など) は 0。 */
const strength = (intensity: number): number => Math.min(Math.max((intensity - 1) / 0.5, 0), 1);

function thud(v: Voice, intensity: number, pitchStep: number): void {
  const k = strength(intensity);
  const from = 220 * Math.min((1 + 0.5 * k) * scaleFreq(1, YO_SCALE, pitchStep), 4);
  v.tone({ type: 'sine', from, to: 70, dur: 0.1 + 0.06 * k, gain: 0.3 + 0.18 * k });
  v.noise({ dur: 0.04, gain: 0.12 + 0.15 * k, filter: { type: 'highpass', from: 2000 } });
  if (k > 0.7) v.tone({ type: 'sine', from: 90, to: 45, dur: 0.18, gain: 0.12 * k });
}

export const hit: SfxDef = { maxSec: 0.2, play: (v, p) => thud(v, p.intensity, p.pitchStep) };

export const clash: SfxDef = {
  maxSec: 0.3,
  play: (v) => {
    v.fm({ carrier: 620, ratio: 1.41, indexFrom: 6, indexTo: 0.01, dur: 0.25, gain: 0.3 });
    v.noise({ dur: 0.05, gain: 0.2, filter: { type: 'highpass', from: 3000 } });
  },
};

export const burst: SfxDef = {
  maxSec: 0.35,
  play: (v, p) => {
    const k = Math.min(Math.max(p.intensity, 0), 1);
    v.tone({ type: 'sine', from: 90, to: 40, dur: 0.25, gain: 0.3 + 0.18 * k });
    v.noise({ dur: 0.3, gain: 0.2 + 0.2 * k, filter: { type: 'lowpass', from: 1800, to: 300 } });
    v.tone({ type: 'triangle', from: 260, to: 90, dur: 0.18, gain: 0.15 + 0.15 * k });
  },
};

export const extinguish: SfxDef = {
  maxSec: 0.5,
  play: (v) => {
    // 水を浴びて消える: 低めの水音 (ローパスで下がる) と沈む音、ごく短い 「ジュッ」。snuff (息の風切り) より明らかに低い帯域。
    v.noise({ dur: 0.5, gain: 0.3, filter: { type: 'lowpass', from: 2400, to: 300 } });
    v.tone({ type: 'sine', from: 300, to: 80, dur: 0.4, gain: 0.3 });
    v.noise({ dur: 0.12, gain: 0.05, filter: { type: 'highpass', from: 4000 } });
  },
};

export const bonfireOut: SfxDef = {
  maxSec: 0.8,
  play: (v) => {
    v.noise({ dur: 0.8, gain: 0.3, filter: { type: 'highpass', from: 2200 } });
    v.tone({ type: 'sine', from: 200, to: 50, dur: 0.7, gain: 0.3 });
  },
};

/** 爆発。light = 花火用の軽い版。 */
export function explosionVoice(v: Voice, start: number, light: boolean): void {
  const g = light ? 0.55 : 1;
  v.noise({ start, dur: light ? 0.45 : 0.6, gain: 0.45 * g, filter: { type: 'lowpass', from: 4000, to: 200 } });
  v.tone({ start, type: 'sine', from: 70, to: 30, dur: light ? 0.35 : 0.5, gain: 0.5 * g });
  for (let i = 0; i < 6; i++) {
    v.noise({ start: start + 0.05 + i * 0.03, dur: 0.02, gain: 0.12 * g, filter: { type: 'highpass', from: 5000 } });
  }
}

export const explosion: SfxDef = { maxSec: 0.7, play: (v) => explosionVoice(v, 0, false) };

export const firework: SfxDef = {
  maxSec: 1,
  play: (v) => {
    v.tone({ type: 'sine', from: 400, to: 1200, dur: 0.3, gain: 0.2 });
    explosionVoice(v, 0.3, true);
  },
};
