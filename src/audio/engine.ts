// AudioContext の生成 (unlock の中だけ)、バスとコンプレッサーの配線、再開の再試行。
import { clamp } from '../shared/math';
import { ceilingCurve } from './ceiling';

export const BUS = { se: 0.8, bgm: 0.8 } as const;
export const SCREEN_W = 1280;
const NOISE_SEC = 3;
/** BGM ローパスの Q (dB)。既定 1dB のままだとカットオフ付近が 2 段で約 2dB 持ち上がる。 */
const LOWPASS_Q_DB = -3;

export interface Graph {
  readonly ctx: AudioContext;
  /** 効果音全体のバス。worldBus と uiBus がここへ合流する。 */
  readonly seBus: GainNode;
  /** ゲーム内の効果音。ポーズ中は無音にする。 */
  readonly worldBus: GainNode;
  /** メニューと進行の効果音 (ポーズ中も鳴る)。 */
  readonly uiBus: GainNode;
  readonly bgmBus: GainNode;
  /** BGM ローパス (2 段直列 = 24dB/oct)。周波数は両方に同じ値を設定する。 */
  readonly bgmLowpass: BiquadFilterNode;
  readonly bgmLowpass2: BiquadFilterNode;
  readonly noise: AudioBuffer;
}

/** 発生位置の画面 x (px) から定位 (-1〜1)。 */
export function panFromScreenX(sx: number): number {
  return clamp((sx / SCREEN_W - 0.5) * 1.6, -1, 1);
}

export function makeNoise(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * NOISE_SEC);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x2f6e2b1;
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 4294967296) * 2 - 1;
  }
  return buffer;
}

/** (世界 / UI バス → SE バス) / BGM バス → BGM ローパス 2 段 → コンプレッサー → 1.0 倍 → リミッター → 天井 → destination。 */
export function buildGraph(ctx: AudioContext): Graph {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 20;
  comp.ratio.value = 6;
  comp.attack.value = 0.003;
  comp.release.value = 0.25;
  const seBus = ctx.createGain();
  seBus.connect(comp);
  const bgmLowpass2 = ctx.createBiquadFilter();
  bgmLowpass2.type = 'lowpass';
  bgmLowpass2.frequency.value = 12000;
  bgmLowpass2.Q.value = LOWPASS_Q_DB;
  bgmLowpass2.connect(comp);
  const bgmLowpass = ctx.createBiquadFilter();
  bgmLowpass.type = 'lowpass';
  bgmLowpass.frequency.value = 12000;
  bgmLowpass.Q.value = LOWPASS_Q_DB;
  bgmLowpass.connect(bgmLowpass2);
  const bgmBus = ctx.createGain();
  bgmBus.connect(bgmLowpass);
  const trim = ctx.createGain();
  trim.gain.value = 1.0;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.1;
  comp.connect(trim);
  trim.connect(limiter);
  // リミッターの立ち上がり (attack 1ms) を抜けた山も 1.0 を超えないよう、最後に天井をかける。
  const ceiling = ctx.createWaveShaper();
  ceiling.curve = ceilingCurve();
  limiter.connect(ceiling);
  ceiling.connect(ctx.destination);

  const worldBus = ctx.createGain();
  worldBus.connect(seBus);
  const uiBus = ctx.createGain();
  uiBus.connect(seBus);

  return { ctx, seBus, worldBus, uiBus, bgmBus, bgmLowpass, bgmLowpass2, noise: makeNoise(ctx) };
}

export interface ContextHost {
  /** 初めて呼ばれたときだけ AudioContext を作る。何度呼んでもよく、例外を出さない。 */
  unlock(): void;
  isRunning(): boolean;
  graph(): Graph | null;
  /** タブ非表示: suspend する。false で再開を試みる。 */
  setHidden(hidden: boolean): void;
  dispose(): void;
}

export function createContextHost(
  createContext: (() => AudioContext) | null,
  onReady: (graph: Graph) => void,
): ContextHost {
  let current: Graph | null = null;
  let hidden = false;

  const tryResume = (ctx: AudioContext): void => {
    if (hidden || ctx.state === 'running') return;
    try {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      /* 次の unlock で再試行する */
    }
  };

  return {
    unlock() {
      if (createContext === null) return;
      if (current === null) {
        try {
          const ctx = createContext();
          current = buildGraph(ctx);
          onReady(current);
        } catch {
          current = null;
          return;
        }
      }
      tryResume(current.ctx);
    },
    isRunning: () => current !== null && current.ctx.state === 'running',
    graph: () => current,
    setHidden(value) {
      hidden = value;
      if (current === null) return;
      try {
        const p = value ? current.ctx.suspend() : current.ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      } catch {
        /* 無視 */
      }
    },
    dispose() {
      const g = current;
      current = null;
      if (g === null) return;
      try {
        const p = g.ctx.close();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      } catch {
        /* 無視 */
      }
    },
  };
}
