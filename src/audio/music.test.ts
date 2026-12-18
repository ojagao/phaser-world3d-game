import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MusicIntensity } from '../contracts/audio';
import { buildGraph } from './engine';
import { createMusic } from './music';
import { FakeContext, asAudioContext } from './fakeContext.testutil';

afterEach(() => { vi.useRealTimers(); });

function sourcesFor(intensity: Partial<MusicIntensity>, mode: 'battle' | 'menu' = 'battle'): number {
  const ctx = new FakeContext();
  const music = createMusic(buildGraph(asAudioContext(ctx)));
  vi.useFakeTimers();
  music.setIntensity({ tideStage: 0, suddenDeath: false, fog: false, humansInWater01: 0, roundOver: false, preFight: false, ...intensity });
  music.setMode(mode, 11);
  for (let i = 0; i < 80; i++) { ctx.currentTime += 0.1; music.tick(); }   // 8 秒 = 数小節
  music.dispose();
  return ctx.sources().length;
}

describe('music scheduler', () => {
  it('潮の段が上がるほど予約されるソースが増える', () => {
    const counts = [0, 1, 2, 3, 4].map((tideStage) => sourcesFor({ tideStage }));
    // 潮 1 段 (撥弦が全部鳴る + ハイハット) → 2 段は同じ層。0→1、2→3 (笛)、3→4 (フィル) で増える。
    expect(counts[1]!).toBeGreaterThan(counts[0]!);
    expect(counts[2]!).toBeGreaterThanOrEqual(counts[1]!);
    expect(counts[3]!).toBeGreaterThan(counts[2]!);
    expect(counts[4]!).toBeGreaterThan(counts[3]!);
  });
  it('サドンデスは鐘が入り、さらに増える', () => {
    expect(sourcesFor({ tideStage: 4, suddenDeath: true })).toBeGreaterThan(sourcesFor({ tideStage: 4 }));
  });
  it('ラウンド終了はベースの根音だけ (戦闘より少ない)', () => {
    expect(sourcesFor({ tideStage: 4, roundOver: true, preFight: false })).toBeLessThan(sourcesFor({ tideStage: 4 }));
  });
  it('スコア発表 (roundOver から roundEnd 秒後) は撥弦と笛の triangle が鳴る', () => {
    const ctx = new FakeContext();
    const music = createMusic(buildGraph(asAudioContext(ctx)));
    vi.useFakeTimers();
    music.setMode('battle', 11);
    music.setIntensity({ tideStage: 4, suddenDeath: false, fog: false, humansInWater01: 0, roundOver: true, preFight: false });
    for (let i = 0; i < 20; i++) { ctx.currentTime += 0.1; music.tick(); }
    const before = ctx.sources().length;
    for (let i = 0; i < 40; i++) { ctx.currentTime += 0.1; music.tick(); }
    const added = ctx.sources().slice(before);
    music.dispose();
    expect(added.some((n) => n.kind === 'osc' && n.type === 'triangle')).toBe(true);
  });
  it('roundOver が false に戻ると決着の演出中の経過時間が解除される', () => {
    const ctx = new FakeContext();
    const music = createMusic(buildGraph(asAudioContext(ctx)));
    vi.useFakeTimers();
    music.setMode('battle', 11);
    const over = { tideStage: 0, suddenDeath: false, fog: false, humansInWater01: 0, roundOver: true, preFight: false };
    music.setIntensity(over);
    ctx.currentTime += 5;
    music.setIntensity({ ...over, roundOver: false, preFight: false });
    music.setIntensity(over);
    const before = ctx.sources().length;
    ctx.currentTime += 0.1; music.tick();
    music.dispose();
    // 再び roundOver になった直後は決着の演出 (ベースの根音の triangle 1 本だけ。笛の sine も撥弦も無い)
    const added = ctx.sources().slice(before);
    expect(added.some((n) => n.type === 'sine')).toBe(false);
    expect(added.filter((n) => n.type === 'triangle')).toHaveLength(1);
  });
  it('off では何も予約しない', () => {
    const ctx = new FakeContext();
    const music = createMusic(buildGraph(asAudioContext(ctx)));
    ctx.currentTime = 1;
    music.tick();
    expect(ctx.sources()).toHaveLength(0);
    music.dispose();
  });
});

describe('preFight と prime', () => {
  const idle = { tideStage: 4, suddenDeath: false, fog: false, humansInWater01: 0, roundOver: false, preFight: false };
  const isKick = (n: { type: string; frequency: { calls: { v: number }[] } }): boolean => n.type === 'sine' && n.frequency.calls[0]?.v === 110;
  it('preFight の間は太鼓 (110Hz の sine) が予約されず、笛 (sine) は鳴り、true → false で小節の頭へ戻って 0.02 秒後から鳴る', () => {
    const ctx = new FakeContext();
    const music = createMusic(buildGraph(asAudioContext(ctx)));
    vi.useFakeTimers();
    ctx.currentTime = 10;
    music.setIntensity({ ...idle, preFight: true });
    music.setMode('battle', 11);
    for (let i = 0; i < 40; i++) { ctx.currentTime += 0.1; music.tick(); }
    expect(ctx.sources().some(isKick)).toBe(false);
    expect(ctx.sources().some((n) => n.type === 'sine')).toBe(true);
    expect(ctx.sources().some((n) => n.type === 'triangle')).toBe(true);
    const before = ctx.sources().length;
    ctx.currentTime += 0.013;
    const go = ctx.currentTime;
    music.setIntensity(idle);
    music.tick();
    const added = ctx.sources().slice(before);
    music.dispose();
    const kick = added.find(isKick);
    expect(kick).toBeDefined();
    expect(kick!.startedAt!).toBeCloseTo(go + 0.02, 6);
  });
  it('preFight の笛は通常 (gain 0.1) より小さく、撥弦は拍頭だけ', () => {
    const run = (preFight: boolean) => {
      const ctx = new FakeContext();
      const music = createMusic(buildGraph(asAudioContext(ctx)));
      vi.useFakeTimers();
      music.setIntensity({ ...idle, tideStage: 3, preFight });
      music.setMode('battle', 11);
      for (let i = 0; i < 40; i++) { ctx.currentTime += 0.1; music.tick(); }
      music.dispose();
      const peaks = (type: string) => ctx.nodes.filter((n) => n.kind === 'osc' && n.type === type).length;
      return { sines: peaks('sine'), triangles: peaks('triangle') };
    };
    const pre = run(true);
    expect(pre.sines).toBeGreaterThan(0);
    expect(pre.triangles).toBeLessThan(run(false).triangles);
  });
  it('prime(sec) は tick より先まで予約し、隙間なく続く', () => {
    const ctx = new FakeContext();
    const music = createMusic(buildGraph(asAudioContext(ctx)));
    vi.useFakeTimers();
    music.setMode('battle', 11);
    ctx.currentTime = 1;
    music.tick();
    const tickMax = Math.max(...ctx.sources().map((n) => n.startedAt!));
    music.prime(2);
    const primeMax = Math.max(...ctx.sources().map((n) => n.startedAt!));
    music.dispose();
    expect(tickMax).toBeLessThan(1.3);
    expect(primeMax).toBeGreaterThan(2.5);
    expect(primeMax).toBeLessThan(3.1);
  });
});

describe('頭出しし直したベースの重複', () => {
  it('preFight が終わって小節頭へ戻るとき、直前に予約した小節頭のベースが 0.3 秒以内なら 2 回鳴らさない', () => {
    const ctx = new FakeContext();
    const music = createMusic(buildGraph(asAudioContext(ctx)));
    vi.useFakeTimers();
    ctx.currentTime = 10;
    const idle = { tideStage: 4, suddenDeath: false, fog: false, humansInWater01: 0, roundOver: false, preFight: false };
    music.setIntensity({ ...idle, preFight: true });
    music.setMode('battle', 11);
    while (ctx.currentTime < 14.2) { ctx.currentTime += 0.1; music.tick(); }
    const bassTimes = (): number[] => ctx.sources().filter((n) => n.type === 'triangle' && (n.frequency.calls[0]?.v ?? 1e9) < 300).map((n) => n.startedAt!).sort((a, b) => a - b);
    const go = ctx.currentTime;
    const reserved = bassTimes().filter((x) => x > go && x < go + 0.3);
    expect(reserved.length).toBeGreaterThan(0);
    music.setIntensity(idle);
    music.tick();
    music.dispose();
    expect(bassTimes().some((x) => Math.abs(x - (go + 0.02)) < 1e-6)).toBe(false);
  });
});
