// 実ブラウザの OfflineAudioContext で効果音と BGM を書き出して測る (e2e/audioMeasure.spec.ts から読み込む)。
// 製品のコードからは使わない。AudioContext を引数で受け取れる合成の関数 (createVoice / createMusic / buildGraph) をそのまま使う。
import type { MusicIntensity, SfxId } from '../contracts/audio';
import { analyze, peakOf, type SfxStats } from './analysis';
import { BUS, buildGraph, makeNoise } from './engine';
import { createMusic } from './music';
import { SFX, maxSecFor } from './sfx';
import { createVoice, type SfxParams } from './voices';

export const MEASURE_RATE = 44100;
/** 鳴り終わりの余韻を見る余白 (秒)。 */
const TAIL_SEC = 0.4;

export interface SfxMeasure extends SfxStats {
  readonly id: SfxId;
  readonly maxSec: number;
}

const DEFAULT_PARAMS: SfxParams = { intensity: 1, pitchStep: 0 };

async function render(ctx: OfflineAudioContext): Promise<Float32Array> {
  const buf = await ctx.startRendering();
  return buf.getChannelData(0);
}

/** 効果音 1 つを、バスもコンプレッサーも通さず destination へ直接書き出した波形 (合成そのものの大きさ)。 */
export async function renderSfxRaw(id: SfxId, params: Partial<SfxParams> = {}): Promise<Float32Array> {
  const def = SFX[id];
  const sec = Math.min(def.maxSec, maxSecFor(id)) + TAIL_SEC;
  const ctx = new OfflineAudioContext(1, Math.ceil(MEASURE_RATE * sec), MEASURE_RATE);
  const voice = createVoice({ ctx: ctx as unknown as AudioContext, noise: makeNoise(ctx as unknown as AudioContext) }, ctx.destination, 0, () => undefined);
  def.play(voice, { ...DEFAULT_PARAMS, ...params });
  voice.seal();
  return render(ctx);
}

export async function measureSfx(id: SfxId, params: Partial<SfxParams> = {}): Promise<SfxMeasure> {
  const x = await renderSfxRaw(id, params);
  return { id, maxSec: Math.min(SFX[id].maxSec, maxSecFor(id)), ...analyze(x, MEASURE_RATE) };
}

export async function measureAllSfx(): Promise<readonly SfxMeasure[]> {
  const out: SfxMeasure[] = [];
  for (const id of Object.keys(SFX) as SfxId[]) out.push(await measureSfx(id));
  return out;
}

export interface MixSpec {
  /** 同時に鳴らす効果音 (開始秒つき)。 */
  readonly sfx: readonly { readonly id: SfxId; readonly at: number; readonly params?: Partial<SfxParams> }[];
  readonly intensity: MusicIntensity;
  readonly bgmVolume: number;
  readonly seVolume: number;
  readonly seconds: number;
}

export interface MixMeasure { readonly peak: number; readonly rms: number }

/** 製品と同じ配線 (バス → コンプレッサー → リミッター) に BGM と効果音を流し、destination の山を測る。 */
export async function measureMix(spec: MixSpec): Promise<MixMeasure> {
  const ctx = new OfflineAudioContext(1, Math.ceil(MEASURE_RATE * spec.seconds), MEASURE_RATE);
  const g = buildGraph(ctx as unknown as AudioContext);
  g.seBus.gain.value = spec.seVolume * BUS.se;
  g.bgmBus.gain.value = spec.bgmVolume * BUS.bgm;
  const music = createMusic(g);
  music.setIntensity(spec.intensity);
  music.setMode('battle', 7);
  music.prime(spec.seconds);
  music.setHidden(true);   // 先読みのタイマーだけ止める (予約済みの音は残る)
  for (const s of spec.sfx) {
    const def = SFX[s.id];
    const v = createVoice(g, g.worldBus, s.at, () => undefined);
    def.play(v, { ...DEFAULT_PARAMS, ...s.params });
    v.seal();
  }
  const x = await render(ctx);
  const a = analyze(x, MEASURE_RATE);
  return { peak: peakOf(x), rms: a.rms };
}

/** 試合の山場: 奥義の発動 + 爆発 + 潮の鐘が同時 (山場のあと 0.15 秒に打撃と爆ぜも重ねる)。 */
export const CLIMAX_SFX: MixSpec['sfx'] = [
  { id: 'superRelease', at: 2 }, { id: 'explosion', at: 2 }, { id: 'bell', at: 2 },
  { id: 'burst', at: 2.15 }, { id: 'hit', at: 2.15, params: { intensity: 1.5 } },
];

export const BATTLE_PEAK_INTENSITY: MusicIntensity = { tideStage: 3, suddenDeath: true, fog: false, humansInWater01: 1, roundOver: false, preFight: false };

/** もっと重ねた最悪の山場: 上に加えて、鐘の連打、潮、サドンデス、花火、消火まで同時。 */
export const STRESS_SFX: MixSpec['sfx'] = [
  ...CLIMAX_SFX,
  { id: 'suddenDeath', at: 2 }, { id: 'tideRise', at: 1.9 }, { id: 'firework', at: 2.05 }, { id: 'extinguish', at: 2.1 },
  { id: 'go', at: 2.1 }, { id: 'clash', at: 2.2 }, { id: 'bonfireOut', at: 2.2 },
];
