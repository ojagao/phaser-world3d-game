// BGM のパターン生成とレイヤーの決定 (純粋)。
import { clamp } from '../shared/math';
import { nextInt, seedRng } from '../shared/rng';
import { FLOW_TIMING } from '../config/flow';
import type { MusicIntensity, MusicMode } from '../contracts/audio';
import { IN_SCALE, YO_SCALE } from './scale';

export interface MusicPattern {
  readonly steps: number;
  readonly drum: readonly number[];
  readonly hat: readonly number[];
  readonly bass: readonly (number | null)[];
  readonly pluck: readonly (number | null)[];
  readonly flute: readonly (number | null)[];
}

export interface ActiveLayers {
  readonly drum: boolean; readonly hat: boolean; readonly bass: boolean; readonly pluck: boolean;
  readonly flute: boolean; readonly drumFill: boolean; readonly bell: boolean;
  /** 撥弦を 1 つおきにする (潮 0 段)。 */
  readonly pluckSparse: boolean;
  /** ベースを小節の頭の根音だけにする (潮 0 段)。 */
  readonly bassRootOnly: boolean;
  /** ラウンド開始の演出中。撥弦は拍頭だけ、笛は小さくする (太鼓は入れない)。 */
  readonly preFight: boolean;
  readonly bpm: number; readonly scale: readonly number[]; readonly lowpassHz: number;
}

export const PATTERN_STEPS = 128;
/** 旋律に使う度数の範囲 (根音から見た音階上の度数。0 = 根音、5 = 1オクターブ上)。 */
export const DEGREE_MIN = -8;
export const DEGREE_MAX = 12;

const BAR = 16;
/** ベースを旋律より下げる度数。 */
const BASS_DROP = 5;
const BARS = PATTERN_STEPS / BAR;
const UNIT_STEPS = 32;
const MOTIF_NOTES = 8;
const MIN_DISTINCT_NOTES = 4;
const MAX_REDRAWS = 8;
const FALLBACK_MOTIF: readonly number[] = [0, 2, 1, 3, 2, 4, 3, 5];
/** 2 小節ごとの根音の度数 (8 小節で 1 周)。 */
const PROGRESSION: readonly number[] = [0, 0, -2, -1];
const DRUM_BAR = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0];
const DRUM_FILL_BAR = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1, 1, 1];
const HAT_BAR = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0];
/** 8音を 8 ステップの 16分のうち、どのステップで鳴らすか (1 フレーズ = 8 ステップ)。 */
const PHRASE_STEPS = 8;
/** モチーフ 8 音のうち休符にする数 (25%)。拍頭 (i%4===0) は休符にしない。 */
const MOTIF_RESTS = 2;
const SEED_SHIFT = 0x9e3779b9;

const LOWPASS = { open: 12000, fog: 3000, water: 300 } as const;
const BPM = { menu: 80, battle: 112, sudden: 132, result: 92 } as const;

const distinctCount = (notes: readonly number[]): number => new Set(notes).size;

function walkOnce(seed: number): readonly number[] {
  let rng = seedRng(seed);
  let degree: number;
  [degree, rng] = nextInt(rng, 0, 5);
  const notes: number[] = [];
  for (let i = 0; i < MOTIF_NOTES; i++) {
    let step: number;
    [step, rng] = nextInt(rng, -2, 3);
    if (step === 0) {
      let up: number;
      [up, rng] = nextInt(rng, 0, 2);
      step = up === 0 ? -1 : 1;
    }
    degree = clamp(degree + step, 0, 7);
    notes.push(degree);
  }
  return notes;
}

/** 音階上のランダムウォークで 8 音のモチーフを作る。異なる音が 4 種類未満なら種をずらして引き直す。 */
export function walkMotif(seed: number): readonly number[] {
  for (let attempt = 0; attempt <= MAX_REDRAWS; attempt++) {
    const notes = walkOnce((seed + Math.imul(attempt, SEED_SHIFT)) >>> 0);
    if (distinctCount(notes) >= MIN_DISTINCT_NOTES) return notes;
  }
  return FALLBACK_MOTIF;
}

/** モチーフの 8 音から、拍頭を除く 2 音を種付きで休符にする。 */
function layOutPhrase(motif: readonly number[], seed: number): (number | null)[] {
  let rng = seedRng(seed ^ 0x5bd1e995);
  const candidates = motif.slice(0, PHRASE_STEPS).map((_, i) => i).filter((i) => i % 4 !== 0);
  const rests = new Set<number>();
  while (rests.size < MOTIF_RESTS) {
    let pick: number;
    [pick, rng] = nextInt(rng, 0, candidates.length);
    rests.add(candidates[pick]!);
  }
  return motif.slice(0, PHRASE_STEPS).map((n, i) => (rests.has(i) ? null : n));
}

const shift = (n: number | null, by: number): number | null => (n === null ? null : clamp(n + by, DEGREE_MIN, DEGREE_MAX));

function bassBar(by: number): (number | null)[] {
  const bar: (number | null)[] = new Array(BAR).fill(null);
  // 1 オクターブ内で移調してから、5 度数下げて低い音域に置く (下限で切られない)。
  bar[0] = shift(by - BASS_DROP, 0);       // 根音
  bar[8] = shift(3 + by - BASS_DROP, 0);   // 5度
  return bar;
}

/** 笛の 4 音 (0, 8, 16, 24 ステップ)。全部同じなら 2 音目を +2、4 音目を −1。 */
function fluteNotes(motif: readonly number[]): readonly [number, number, number, number] {
  const n: [number, number, number, number] = [motif[0]! + 5, motif[3]! + 5, motif[0]! + 5, motif[7]! + 5];
  if (n.every((x) => x === n[0])) { n[1] += 2; n[3] -= 1; }
  return n;
}

function fluteUnit(motif: readonly number[], by: number): (number | null)[] {
  const line: (number | null)[] = new Array(UNIT_STEPS).fill(null);
  fluteNotes(motif).forEach((n, k) => { line[k * 8] = shift(n, by); });
  return line;
}

/** 同じ種・同じモードから同じパターン。8 小節。モチーフは A A B A を 2 小節ごとの根音で移調して 4 周。 */
export function buildPattern(seed: number, mode: MusicMode): MusicPattern {
  const a = walkMotif(seed);
  const b = walkMotif(seed ^ SEED_SHIFT);
  const phraseA = layOutPhrase(a, seed);
  const phraseB = layOutPhrase(b, seed ^ SEED_SHIFT);
  const sparse = mode === 'menu';
  const unitPluck = (by: number): (number | null)[] =>
    [phraseA, phraseA, phraseB, phraseA].flat().map((n) => shift(n, by));
  const pluck = PROGRESSION.flatMap(unitPluck).map((n, i) => (sparse && i % 2 === 1 ? null : n));
  const bars = (f: (barIndex: number) => readonly number[]): number[] => Array.from({ length: BARS }, (_, k) => f(k)).flat();
  const isFill = (k: number): boolean => k % 4 === 3;
  return {
    steps: PATTERN_STEPS,
    drum: bars((k) => (isFill(k) ? DRUM_FILL_BAR : DRUM_BAR)),
    hat: bars(() => HAT_BAR),
    bass: Array.from({ length: BARS }, (_, k) => bassBar(PROGRESSION[Math.floor(k / 2)]!)).flat(),
    pluck,
    flute: PROGRESSION.flatMap((by) => fluteUnit(a, by)),
  };
}

const NONE = { drum: false, hat: false, bass: false, pluck: false, flute: false, drumFill: false, bell: false, pluckSparse: false, bassRootOnly: false, preFight: false } as const;

/** BGM ローパスの目標。霧で 3kHz。水中の人間の割合 w で 12kHz → 300Hz へ (対数補間、w の 4 乗根の重みで 1 人でも聞こえる。4 人中 1 人で約 884Hz、2 人中 1 人で約 540Hz、全員で 300Hz)。低いほうを採る。 */
export function lowpassTarget(fog: boolean, humansInWater01: number): number {
  const w = clamp(humansInWater01, 0, 1);
  const water = LOWPASS.open * (LOWPASS.water / LOWPASS.open) ** (w <= 0 ? 0 : w ** 0.25);
  return Math.min(fog ? LOWPASS.fog : LOWPASS.open, water);
}

/** モードと状況から、鳴らすレイヤー、テンポ、音階、ローパスを決める。 */
export function activeLayers(mode: MusicMode, p: MusicIntensity, roundOverSec = 0): ActiveLayers {
  const lowpassHz = lowpassTarget(p.fog, p.humansInWater01);
  switch (mode) {
    case 'off':
      return { ...NONE, bpm: BPM.battle, scale: YO_SCALE, lowpassHz };
    case 'menu':
      return { ...NONE, pluck: true, flute: true, bpm: BPM.menu, scale: YO_SCALE, lowpassHz };
    case 'result':
      return { ...NONE, pluck: true, flute: true, bpm: BPM.result, scale: YO_SCALE, lowpassHz };
    case 'battle':
      return battleLayers(p, lowpassHz, roundOverSec);
  }
}

function battleLayers(p: MusicIntensity, lowpassHz: number, roundOverSec: number): ActiveLayers {
  // ラウンド開始の演出中: ベースの根音と、小さな笛・拍頭の撥弦 (カウントダウンの太鼓と重ねない)。
  if (p.preFight) return { ...NONE, bass: true, bassRootOnly: true, flute: true, pluck: true, pluckSparse: true, preFight: true, bpm: BPM.battle, scale: YO_SCALE, lowpassHz };
  if (p.roundOver) {
    // 決着の演出のあいだはベースの根音だけ (勝ちの音と花火に低音を譲る)。スコア発表に入ったら撥弦と笛 (太鼓なし、結果の BPM)。
    if (roundOverSec >= FLOW_TIMING.roundEnd) return { ...NONE, pluck: true, flute: true, bpm: BPM.result, scale: YO_SCALE, lowpassHz };
    return { ...NONE, bass: true, bassRootOnly: true, bpm: BPM.battle, scale: YO_SCALE, lowpassHz };
  }
  if (p.suddenDeath) {
    return { ...NONE, drum: true, hat: true, bass: true, pluck: true, flute: true, drumFill: true, bell: true, bpm: BPM.sudden, scale: IN_SCALE, lowpassHz };
  }
  const s = p.tideStage;
  return {
    drum: true, hat: s >= 1, bass: true, pluck: true, flute: s >= 3, drumFill: s >= 4, bell: false,
    pluckSparse: s < 1, bassRootOnly: s < 1, preFight: false,
    bpm: BPM.battle, scale: YO_SCALE, lowpassHz,
  };
}
