import { describe, expect, it } from 'vitest';
import { buildGraph } from './engine';
import { FakeContext, asAudioContext } from './fakeContext.testutil';
import { SFX } from './sfx';
import { createVoice } from './voices';

function triangles(id: 'roundLose') {
  const ctx = new FakeContext();
  const graph = buildGraph(asAudioContext(ctx));
  const v = createVoice(graph, ctx.createGain() as unknown as AudioNode, 0, () => undefined);
  SFX[id].play(v, { intensity: 1, pitchStep: 0 });
  return ctx.sources().filter((n) => n.type === 'triangle');
}

describe('roundLose', () => {
  it('登録されていて maxSec は 0.8', () => {
    expect(SFX.roundLose).toBeDefined();
    expect(SFX.roundLose.maxSec).toBe(0.8);
  });
  it('三角波の 3 音が下降する (最初の音 > 最後の音)', () => {
    const hz = triangles('roundLose').map((n) => n.frequency.calls[0]!.v);
    expect(hz).toHaveLength(3);
    expect(hz[0]).toBeCloseTo(880 * 2 ** (9 / 12), 6);
    expect(hz[0]!).toBeGreaterThan(hz[2]!);
    expect(hz[0]!).toBeGreaterThan(hz[1]!);
    expect(hz[1]!).toBeGreaterThan(hz[2]!);
    expect(hz[2]).toBeCloseTo(880, 6);
  });
  it('終わりに太鼓の 1 打 (sine) が 0.45 秒で入り、0.8 秒以内に収まる', () => {
    const ctx = new FakeContext();
    const graph = buildGraph(asAudioContext(ctx));
    const v = createVoice(graph, ctx.createGain() as unknown as AudioNode, 0, () => undefined);
    SFX.roundLose.play(v, { intensity: 1, pitchStep: 0 });
    const drum = ctx.sources().filter((n) => n.type === 'sine');
    expect(drum).toHaveLength(1);
    for (const s of ctx.sources()) expect(s.stoppedAt!).toBeLessThanOrEqual(0.8);
  });
});

function play(id: 'matchLose' | 'record') {
  const ctx = new FakeContext();
  const graph = buildGraph(asAudioContext(ctx));
  const v = createVoice(graph, ctx.createGain() as unknown as AudioNode, 0, () => undefined);
  SFX[id].play(v, { intensity: 1, pitchStep: 0 });
  return ctx.sources();
}

describe('matchLose', () => {
  it('登録されていて、roundLose とは別の音 (maxSec 2)', () => {
    expect(SFX.matchLose).toBeDefined();
    expect(SFX.matchLose).not.toBe(SFX.roundLose);
    expect(SFX.matchLose.maxSec).toBe(2);
  });
  it('880 の陽音階 [4,2,0,-1] を 0.2 秒おきに下降し、D3 + A3 の持続音が 0.8 秒から 2 秒まで続く', () => {
    const src = play('matchLose');
    const steps = src.filter((n) => n.type === 'triangle' && n.startedAt! < 0.8);
    const hz = steps.map((n) => n.frequency.calls[0]!.v);
    expect(hz).toHaveLength(4);
    for (let i = 1; i < hz.length; i++) expect(hz[i]!).toBeLessThan(hz[i - 1]!);
    expect(steps.map((n) => n.startedAt)).toEqual([0, 0.2, 0.4, 0.6].map((t) => expect.closeTo(t, 6)));
    const held = src.filter((n) => n.startedAt === 0.8);
    expect(held.map((n) => n.frequency.calls[0]!.v).sort((a, b) => a - b)).toEqual([146.83, 220]);
    for (const s of src) expect(s.stoppedAt!).toBeLessThanOrEqual(2 + 1e-9);
  });
});

describe('record', () => {
  it('登録されていて、880 の陽音階 0,2,4,5 の上昇 4 音 + 1760Hz のサイン', () => {
    expect(SFX.record.maxSec).toBeLessThanOrEqual(2);
    const src = play('record');
    const tri = src.filter((n) => n.type === 'triangle').map((n) => n.frequency.calls[0]!.v);
    expect(tri).toHaveLength(4);
    for (let i = 1; i < tri.length; i++) expect(tri[i]!).toBeGreaterThan(tri[i - 1]!);
    expect(tri[0]).toBeCloseTo(880, 6);
    const sine = src.filter((n) => n.type === 'sine');
    expect(sine).toHaveLength(1);
    expect(sine[0]!.frequency.calls[0]!.v).toBe(1760);
    for (const s of src) expect(s.stoppedAt!).toBeLessThanOrEqual(SFX.record.maxSec + 1e-9);
  });
});

describe('短い UI 音は床付きの包絡線 (BGM に埋もれない)', () => {
  it('uiMove の gain は 0.22、床は peak の 12%', () => {
    const ctx = new FakeContext();
    const graph = buildGraph(asAudioContext(ctx));
    const v = createVoice(graph, ctx.createGain() as unknown as AudioNode, 0, () => undefined);
    SFX.uiMove.play(v, { intensity: 1, pitchStep: 0 });
    const env = ctx.nodes.find((n) => n.kind === 'gain' && n.gain.calls.some((c) => c.kind === 'exp'))!;
    const exp = env.gain.calls.find((c) => c.kind === 'exp')!;
    expect(exp.v).toBeCloseTo(0.22 * 0.12, 6);
  });
});
