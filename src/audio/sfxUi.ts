// メニューと進行の効果音。
import { YO_SCALE, scaleFreq } from './scale';
import type { SfxDef, Voice } from './voices';

/** 減衰の終点を床 (peak の 12%) で止める。既定の絶対値 0.0001 までの指数減衰だと、短い音は立ち上がってすぐ BGM に埋もれる。 */
const TRI_FLOOR01 = 0.12;
const tri = (v: Voice, start: number, from: number, to: number | undefined, dur: number, gain: number): void =>
  v.tone({ start, type: 'triangle', from, ...(to === undefined ? {} : { to }), dur, gain, floor01: TRI_FLOOR01 });

export const uiMove: SfxDef = { maxSec: 0.05, play: (v) => tri(v, 0, 660, undefined, 0.05, 0.22) };
export const uiConfirm: SfxDef = { maxSec: 0.1, play: (v) => tri(v, 0, 880, 1320, 0.08, 0.22) };
export const uiCancel: SfxDef = { maxSec: 0.1, play: (v) => tri(v, 0, 440, 330, 0.08, 0.24) };
export const pause: SfxDef = { maxSec: 0.12, play: (v) => tri(v, 0, 520, 390, 0.1, 0.24) };

export const join: SfxDef = {
  maxSec: 0.25,
  play: (v) => {
    tri(v, 0, scaleFreq(440, YO_SCALE, 0), undefined, 0.07, 0.2);
    tri(v, 0.07, scaleFreq(440, YO_SCALE, 2), undefined, 0.1, 0.2);
  },
};

export const ready: SfxDef = {
  maxSec: 0.3,
  play: (v) => {
    for (let i = 0; i < 3; i++) tri(v, i * 0.07, scaleFreq(440, YO_SCALE, i * 2), undefined, 0.08, 0.2);
  },
};

/** 太鼓の1打。 */
/** snap = 打面のノイズの強さ (小型スピーカーで聞こえる成分)。 */
function drumHit(v: Voice, start: number, gain: number, snap = 0.2): void {
  v.tone({ start, type: 'sine', from: 140, to: 60, dur: 0.15, gain: 0.5 * gain });
  v.noise({ start, dur: 0.05, gain: snap * gain, filter: { type: 'bandpass', from: 1800, q: 1 } });
}

export const countdown: SfxDef = { maxSec: 0.2, play: (v) => drumHit(v, 0, 1, 0.7) };

export const go: SfxDef = {
  maxSec: 0.5,
  play: (v) => {
    drumHit(v, 0, 1.4);
    for (const degree of [0, 2, 4]) {
      v.tone({ type: 'triangle', from: scaleFreq(293.66, YO_SCALE, degree), dur: 0.4, gain: 0.12, attack: 0.01 });
    }
  },
};

export const roundWin: SfxDef = {
  maxSec: 1.2,
  play: (v) => {
    for (let i = 0; i < 6; i++) tri(v, i * 0.08, scaleFreq(440, YO_SCALE, i), undefined, 0.12, 0.18);
    for (let i = 0; i < 3; i++) drumHit(v, 0.55 + i * 0.15, 0.9);
  },
};

export const roundLose: SfxDef = {
  maxSec: 0.8,
  play: (v) => {
    for (let i = 0; i < 3; i++) tri(v, i * 0.14, scaleFreq(880, YO_SCALE, [4, 2, 0][i]!), undefined, 0.14, 0.18);
    drumHit(v, 0.45, 0.8);
  },
};

export const lanternFloat: SfxDef = {
  maxSec: 0.7,
  play: (v, p) => {
    const freq = scaleFreq(880, YO_SCALE, Math.max(0, Math.round(p.pitchStep)));
    v.tone({ type: 'sine', from: freq, dur: 0.65, gain: 0.18, attack: 0.05, release: 0.6, floor01: 0.03 });
  },
};

export const matchWin: SfxDef = {
  maxSec: 2,
  play: (v) => {
    for (let i = 0; i < 5; i++) tri(v, i * 0.1, scaleFreq(440, YO_SCALE, i), undefined, 0.14, 0.18);
    for (const degree of [0, 2, 4]) {
      v.tone({ start: 0.5, type: 'triangle', from: scaleFreq(293.66, YO_SCALE, degree), dur: 1.5, gain: 0.12, attack: 0.05, release: 0.8 });
    }
  },
};

/** ひとり旅の敗退・全員脱落の結果画面: 陽音階の下降 4 音のあと、D3 + A3 の持続音。 */
export const matchLose: SfxDef = {
  maxSec: 2,
  play: (v) => {
    [4, 2, 0, -1].forEach((degree, i) => tri(v, i * 0.2, scaleFreq(880, YO_SCALE, degree), undefined, 0.2, 0.2));
    for (const hz of [146.83, 220]) {
      v.tone({ start: 0.8, type: 'triangle', from: hz, dur: 1.2, gain: 0.1, attack: 0.05, release: 0.8 });
    }
  },
};

/** 新記録: 陽音階の上昇 4 音 (880 から) と、高い 1760Hz のサイン。 */
export const record: SfxDef = {
  maxSec: 0.8,
  play: (v) => {
    [0, 2, 4, 5].forEach((degree, i) => tri(v, i * 0.1, scaleFreq(880, YO_SCALE, degree), undefined, 0.12, 0.2));
    v.tone({ start: 0.3, type: 'sine', from: 1760, dur: 0.4, gain: 0.12, attack: 0.02, release: 0.3, floor01: 0.03 });
  },
};
