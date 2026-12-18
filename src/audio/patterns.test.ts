import { describe, expect, it } from 'vitest';
import { activeLayers, buildPattern, DEGREE_MAX, DEGREE_MIN, lowpassTarget, walkMotif } from './patterns';
import { FLOW_TIMING } from '../config/flow';
import { IN_SCALE, YO_SCALE } from './scale';
import type { MusicIntensity } from '../contracts/audio';

const base: MusicIntensity = { tideStage: 0, suddenDeath: false, fog: false, humansInWater01: 0, roundOver: false, preFight: false };

describe('buildPattern', () => {
  it('同じ種から同じパターン', () => {
    expect(buildPattern(42, 'battle')).toEqual(buildPattern(42, 'battle'));
  });
  it('種が違えば旋律が変わる', () => {
    expect(buildPattern(1, 'battle').pluck).not.toEqual(buildPattern(2, 'battle').pluck);
  });
  it('長さは128 (8 小節)', () => {
    for (const mode of ['menu', 'battle', 'result'] as const) {
      const p = buildPattern(7, mode);
      expect(p.steps).toBe(128);
      for (const k of ['drum', 'hat', 'bass', 'pluck', 'flute'] as const) expect(p[k]).toHaveLength(128);
    }
  });
  it('旋律の音 (度数) が音階内で、整数', () => {
    const p = buildPattern(99, 'battle');
    const notes = [...p.pluck, ...p.flute, ...p.bass].filter((n): n is number => n !== null);
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) {
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(DEGREE_MIN);
      expect(n).toBeLessThanOrEqual(DEGREE_MAX);
    }
  });
  it('太鼓は x...x...x..x.x.. の並びで、4 と 8 小節目の後半 (12〜15) はフィル', () => {
    const p = buildPattern(3, 'battle');
    const bar = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0];
    for (const k of [0, 1, 2, 4, 5, 6]) expect(p.drum.slice(k * 16, k * 16 + 16)).toEqual(bar);
    for (const k of [3, 7]) expect(p.drum.slice(k * 16 + 12, k * 16 + 16)).toEqual([1, 1, 1, 1]);
  });
  it('A A B A: 8音のモチーフが繰り返される (各 2 小節の中で 1,2,4 番目が同じ)', () => {
    const p = buildPattern(5, 'battle');
    const q = (i: number): readonly (number | null)[] => p.pluck.slice(i * 8, i * 8 + 8);
    expect(q(0)).toEqual(q(1));
    expect(q(0)).toEqual(q(3));
    expect(q(4)).toEqual(q(5));
  });
  it('根音の進行 [0, 0, -2, -1]: 2 小節ごとにベースが移調される', () => {
    const p = buildPattern(5, 'battle');
    const root = (bar: number): number | null => p.bass[bar * 16] ?? null;
    expect(root(0)).toBe(-5);
    expect(p.bass[2 * 16 + 8]).toBe(-2);   // 3〜4 小節目は 0
    expect(root(4)).toBe(-7);              // 下限で切られず、そのまま下がる
    expect(p.bass[4 * 16 + 8]).toBe(-4);
    expect(p.bass[6 * 16 + 8]).toBe(-3);
  });
  it('bass の 64 / 96 ステップ目は 0 ステップ目と異なり、差が PROGRESSION (-2, -1) と一致する', () => {
    for (const seed of [1, 5, 99]) {
      const { bass } = buildPattern(seed, 'battle');
      expect(bass[64]).not.toBe(bass[0]);
      expect(bass[96]).not.toBe(bass[0]);
      expect(bass[64]! - bass[0]!).toBe(-2);
      expect(bass[96]! - bass[0]!).toBe(-1);
      expect(bass[72]! - bass[8]!).toBe(-2);
      expect(Math.min(...bass.filter((n): n is number => n !== null))).toBeGreaterThanOrEqual(DEGREE_MIN);
    }
  });
  it('種 1〜2000 のすべてで、モチーフの異なる音が 4 種類以上、笛の 4 音は全部同じでない', () => {
    for (let seed = 1; seed <= 2000; seed++) {
      expect(new Set(walkMotif(seed)).size).toBeGreaterThanOrEqual(4);
      const flute = buildPattern(seed, 'battle').flute.slice(0, 32).filter((n): n is number => n !== null);
      expect(flute).toHaveLength(4);
      expect(new Set(flute).size).toBeGreaterThan(1);
    }
  });
  it('撥弦: 拍頭は必ず鳴り、全体の 15〜35% が休符', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { pluck } = buildPattern(seed, 'battle');
      for (let i = 0; i < pluck.length; i += 4) expect(pluck[i]).not.toBeNull();
      const rests = pluck.filter((n) => n === null).length / pluck.length;
      expect(rests).toBeGreaterThanOrEqual(0.15);
      expect(rests).toBeLessThanOrEqual(0.35);
    }
  });
  it('メニューは撥弦が 1 つおき', () => {
    const { pluck } = buildPattern(8, 'menu');
    for (let i = 1; i < pluck.length; i += 2) expect(pluck[i]).toBeNull();
  });
  it('同じ種で同じ結果 (全モード)', () => {
    for (const mode of ['menu', 'battle', 'result'] as const) expect(buildPattern(77, mode)).toEqual(buildPattern(77, mode));
  });
});

describe('activeLayers', () => {
  it('潮の段ごとにレイヤーが増える (戦闘)', () => {
    const l = (n: number) => activeLayers('battle', { ...base, tideStage: n });
    expect(l(0)).toMatchObject({ drum: true, hat: false, bass: true, bassRootOnly: true, pluck: true, pluckSparse: true, flute: false, drumFill: false, bell: false, preFight: false, bpm: 112 });
    expect(l(0)).toMatchObject({ pluckSparse: true });
    expect(l(1)).toMatchObject({ hat: true, bass: true, bassRootOnly: false, pluck: true, pluckSparse: false });
    expect(l(2)).toMatchObject({ pluck: true, pluckSparse: false, flute: false });
    expect(l(3)).toMatchObject({ flute: true, drumFill: false });
    expect(l(4)).toMatchObject({ drumFill: true, bell: false });
  });
  it('サドンデスは bpm132、陰音階、全レイヤー + 鐘', () => {
    const l = activeLayers('battle', { ...base, suddenDeath: true });
    expect(l.bpm).toBe(132);
    expect(l.scale).toEqual(IN_SCALE);
    expect(l).toMatchObject({ drum: true, hat: true, bass: true, pluck: true, flute: true, drumFill: true, bell: true });
  });
  it('通常の戦闘は陽音階', () => {
    expect(activeLayers('battle', base).scale).toEqual(YO_SCALE);
  });
  it('水中の割合でローパスが 12kHz から 300Hz へ (対数補間)', () => {
    expect(activeLayers('battle', base).lowpassHz).toBe(12000);
    expect(activeLayers('battle', { ...base, humansInWater01: 1 }).lowpassHz).toBeCloseTo(300, 6);
    const half = activeLayers('battle', { ...base, humansInWater01: 0.5 }).lowpassHz;
    expect(half).toBeGreaterThan(300);
    expect(half).toBeLessThan(1000);
  });
  it('4 人中 1 人 (w = 0.25) が水中で約 884Hz、2 人中 1 人 (w = 0.5) で約 540Hz', () => {
    expect(lowpassTarget(false, 0.25)).toBeCloseTo(884, -1);
    expect(lowpassTarget(false, 0.5)).toBeCloseTo(540, -1);
    expect(lowpassTarget(false, 0.25)).toBeGreaterThan(lowpassTarget(false, 0.5));
  });
  it('水中が 0 人なら 12kHz のまま、負の割合も 12kHz', () => {
    expect(lowpassTarget(false, 0)).toBe(12000);
    expect(lowpassTarget(false, -0.5)).toBe(12000);
  });
  it('preFight の間は太鼓なし。ベースの根音 + 笛 + 拍頭の撥弦', () => {
    const l = activeLayers('battle', { ...base, tideStage: 4, preFight: true });
    expect(l).toMatchObject({ bass: true, bassRootOnly: true, drum: false, drumFill: false, hat: false, pluck: true, pluckSparse: true, flute: true, bell: false, preFight: true });
    expect(activeLayers('battle', base).drum).toBe(true);
  });
  it('水中の割合は 0〜1 に丸める', () => {
    expect(activeLayers('battle', { ...base, humansInWater01: 5 }).lowpassHz).toBeCloseTo(300, 6);
    expect(activeLayers('battle', { ...base, humansInWater01: -1 }).lowpassHz).toBe(12000);
  });
  it('濃霧は 3kHz', () => {
    expect(activeLayers('battle', { ...base, fog: true }).lowpassHz).toBe(3000);
  });
  it('濃霧でも水中なら 300Hz へ寄る (低いほうを採る)', () => {
    expect(activeLayers('battle', { ...base, fog: true, humansInWater01: 1 }).lowpassHz).toBeCloseTo(300, 6);
    expect(activeLayers('battle', { ...base, fog: true, humansInWater01: 0.1 }).lowpassHz).toBeLessThanOrEqual(3000);
  });
  it('メニュー: 80BPM、笛と撥弦だけ', () => {
    expect(activeLayers('menu', base)).toMatchObject({ bpm: 80, flute: true, pluck: true, drum: false, hat: false, bass: false, bell: false, drumFill: false });
  });
  it('結果: 92BPM、撥弦と笛だけ', () => {
    expect(activeLayers('result', base)).toMatchObject({ bpm: 92, flute: true, pluck: true, drum: false, bass: false });
  });
  it('ラウンド終了の演出中はベースの根音だけ (太鼓なし。勝ちの音と花火に低音を譲る)', () => {
    const over = { ...base, tideStage: 4, suddenDeath: true, roundOver: true };
    const expected = { drum: false, hat: false, bass: true, bassRootOnly: true, pluck: false, flute: false, drumFill: false, bell: false };
    expect(activeLayers('battle', over)).toMatchObject(expected);
    expect(activeLayers('battle', over, FLOW_TIMING.roundEnd - 0.01)).toMatchObject(expected);
  });
  it('ラウンド終了から roundEnd 秒後は、太鼓なしの撥弦 + 笛 (92BPM)', () => {
    const l = activeLayers('battle', { ...base, tideStage: 4, suddenDeath: true, roundOver: true }, FLOW_TIMING.roundEnd);
    expect(l).toMatchObject({ drum: false, hat: false, bass: false, pluck: true, flute: true, bpm: 92, scale: YO_SCALE });
  });
  it('roundOver でなければ経過秒は無視される', () => {
    expect(activeLayers('battle', base, 100).drum).toBe(true);
  });
  it('off は何も鳴らさない', () => {
    const l = activeLayers('off', base);
    expect([l.drum, l.hat, l.bass, l.pluck, l.flute, l.drumFill, l.bell]).toEqual([false, false, false, false, false, false, false]);
  });
});
