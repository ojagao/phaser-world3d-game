// 書き出した波形の測定 (純粋)。ピーク、短時間 RMS、鳴り終える秒、スペクトル重心。

export interface SfxStats {
  readonly peak: number;
  /** 50ms 窓の RMS の最大 (聞こえの大きさの目安)。 */
  readonly rms: number;
  /** 絶対値が SILENCE_LEVEL を超えた最後の時刻 (秒)。 */
  readonly endSec: number;
  readonly centroidHz: number;
}

export const SILENCE_LEVEL = 0.001;
const RMS_WINDOW_SEC = 0.05;
const FFT_SIZE = 4096;

export function peakOf(x: Float32Array): number {
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]!));
  return m;
}

/** windowSec 窓 (半窓ずつ送る) の RMS の最大。 */
export function shortRmsMax(x: Float32Array, sampleRate: number, windowSec: number): number {
  const w = Math.max(1, Math.round(sampleRate * windowSec));
  const hop = Math.max(1, Math.floor(w / 2));
  let best = 0;
  for (let s = 0; s < x.length; s += hop) {
    const e = Math.min(x.length, s + w);
    let sum = 0;
    for (let i = s; i < e; i++) sum += x[i]! * x[i]!;
    best = Math.max(best, Math.sqrt(sum / w));
    if (e === x.length) break;
  }
  return best;
}

export function endSec(x: Float32Array, sampleRate: number, level: number): number {
  for (let i = x.length - 1; i >= 0; i--) if (Math.abs(x[i]!) > level) return (i + 1) / sampleRate;
  return 0;
}

/** 実数列の FFT (反復版)。re / im を上書きする (作業用の配列)。 */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b]! * wr - im[b]! * wi;
        const xi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - xr; im[b] = im[a]! - xi;
        re[a] = re[a]! + xr; im[a] = im[a]! + xi;
      }
    }
  }
}

/** パワーで重みづけした周波数の平均。全体を FFT_SIZE の窓 (ハン窓、半窓ずつ送る) に分けてパワーを足す。 */
export function spectralCentroid(x: Float32Array, sampleRate: number): number {
  const power = new Float64Array(FFT_SIZE / 2);
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  for (let s = 0; s < Math.max(1, x.length - FFT_SIZE / 2); s += FFT_SIZE / 2) {
    for (let i = 0; i < FFT_SIZE; i++) {
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1));
      re[i] = (x[s + i] ?? 0) * hann;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 1; k < FFT_SIZE / 2; k++) power[k] = power[k]! + re[k]! * re[k]! + im[k]! * im[k]!;
  }
  let num = 0;
  let den = 0;
  for (let k = 1; k < FFT_SIZE / 2; k++) {
    num += ((k * sampleRate) / FFT_SIZE) * power[k]!;
    den += power[k]!;
  }
  return den > 0 ? num / den : 0;
}

export function analyze(x: Float32Array, sampleRate: number): SfxStats {
  return {
    peak: peakOf(x),
    rms: shortRmsMax(x, sampleRate, RMS_WINDOW_SEC),
    endSec: endSec(x, sampleRate, SILENCE_LEVEL),
    centroidHz: spectralCentroid(x, sampleRate),
  };
}
