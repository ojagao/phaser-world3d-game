import { describe, expect, it } from 'vitest';
import { buildGraph } from './engine';
import { FakeContext, FakeNode, asAudioContext } from './fakeContext.testutil';
import { createVoice } from './voices';

function setup() {
  const ctx = new FakeContext();
  const graph = buildGraph(asAudioContext(ctx));
  const out = ctx.createGain();
  const voice = createVoice(graph, out as unknown as AudioNode, 0, () => undefined);
  return { ctx, voice };
}

const envs = (ctx: FakeContext): FakeNode[] => ctx.nodes.filter((n) => n.kind === 'gain' && n.gain.calls.length > 0 && n.gain.value !== 1.0);

describe('Voice.kill', () => {
  it('予約済みの包絡線を取り消し、0 へ直線で絞る', () => {
    const { ctx, voice } = setup();
    voice.tone({ type: 'sine', from: 100, dur: 0.5, gain: 0.5 });
    ctx.currentTime = 0.1;
    voice.kill(0.06);
    const env = envs(ctx).find((n) => n.gain.calls.some((c) => c.kind === 'cancel'));
    expect(env).toBeDefined();
    const calls = env!.gain.calls;
    const cancelAt = calls.findIndex((c) => c.kind === 'cancel');
    const last = calls[calls.length - 1]!;
    expect(cancelAt).toBeGreaterThan(0);
    expect(last).toMatchObject({ kind: 'lin', v: 0 });
    expect(last.t).toBeCloseTo(0.16);
  });
  it('ソースは now + fadeSec で止める', () => {
    const { ctx, voice } = setup();
    voice.noise({ start: 0.3, dur: 0.2, gain: 0.5 });
    ctx.currentTime = 0.1;
    voice.kill(0.06);
    expect(ctx.sources()[0]!.stoppedAt).toBeCloseTo(0.16);
  });
});

describe('Voice.kill の開始前 env', () => {
  it('包絡線の始まる前の gain は 0 で作られ、kill 後も 0 のまま鳴らない', () => {
    const { ctx, voice } = setup();
    voice.noise({ start: 0.3, dur: 0.2, gain: 0.5 });
    const env = ctx.nodes.find((n) => n.kind === 'gain' && n.gain.calls.length > 0)!;
    expect(env.gain.calls[0]).toMatchObject({ kind: 'set', t: 0.3 });
    ctx.currentTime = 0.1;
    voice.kill(0.06);
    const calls = env.gain.calls;
    expect(calls[calls.length - 1]).toMatchObject({ kind: 'set', v: 0, t: 0.1 });
    expect(calls.some((c) => c.kind === 'cancel' && c.t === 0.1)).toBe(true);
    expect(env.gain.value).toBe(0);
  });
  it('開始済みの env は今の値から 0 へ絞られる (開始前のものとは別扱い)', () => {
    const { ctx, voice } = setup();
    voice.tone({ type: 'sine', from: 100, dur: 0.5, gain: 0.5 });
    voice.tone({ start: 0.4, type: 'sine', from: 100, dur: 0.5, gain: 0.5 });
    ctx.currentTime = 0.1;
    voice.kill(0.06);
    const [started, pending] = ctx.nodes.filter((n) => n.kind === 'gain' && n.gain.calls.length > 0);
    expect(started!.gain.calls.at(-1)).toMatchObject({ kind: 'lin', v: 0 });
    expect(pending!.gain.calls.at(-1)).toMatchObject({ kind: 'set', v: 0 });
  });
});

describe('attack の上限', () => {
  const rampPeak = (spec: { dur: number; attack: number; release?: number }): number => {
    const { ctx, voice } = setup();
    voice.tone({ type: 'sine', from: 100, gain: 0.2, ...spec });
    const calls = ctx.nodes.find((n) => n.kind === 'gain' && n.gain.calls.length > 0)!.gain.calls;
    return calls.find((c) => c.kind === 'lin')!.t;
  };
  it('release 指定なら dur − release まで attack を伸ばせる (meteorWarn は 1.9 秒)', () => {
    expect(rampPeak({ dur: 2.2, attack: 1.9, release: 0.12 })).toBeCloseTo(1.9);
  });
  it('release 無指定は従来どおり dur の半分で頭打ち', () => {
    expect(rampPeak({ dur: 1, attack: 0.9 })).toBeCloseTo(0.5);
  });
  it('attack は dur − release を超えない', () => {
    expect(rampPeak({ dur: 1, attack: 0.95, release: 0.3 })).toBeCloseTo(0.7);
  });
});

describe('floor01', () => {
  it('指定すると peak × floor01 まで減衰し、最後の 15ms で 0 へ落とす', () => {
    const { ctx, voice } = setup();
    voice.tone({ type: 'sine', from: 100, dur: 1, gain: 0.4, attack: 0.01, floor01: 0.01 });
    const calls = envs(ctx)[0]!.gain.calls;
    const exp = calls.find((c) => c.kind === 'exp')!;
    expect(exp.v).toBeCloseTo(0.004);
    expect(exp.t).toBeCloseTo(0.985);
    expect(calls[calls.length - 1]).toMatchObject({ kind: 'lin', v: 0, t: 1 });
  });
  it('無指定なら従来どおり 0.0001 の絶対値まで', () => {
    const { ctx, voice } = setup();
    voice.tone({ type: 'sine', from: 100, dur: 1, gain: 0.4 });
    const calls = envs(ctx)[0]!.gain.calls;
    expect(calls[calls.length - 1]).toMatchObject({ kind: 'exp', v: 0.0001, t: 1 });
  });
});

describe('最終段', () => {
  it('コンプレッサー → 1.0 倍 → リミッター → 天井 (ウェーブシェイパー) → destination', () => {
    const ctx = new FakeContext();
    buildGraph(asAudioContext(ctx));
    const comps = ctx.nodes.filter((n) => n.kind === 'comp');
    expect(comps).toHaveLength(2);
    const [comp, limiter] = comps as [FakeNode, FakeNode];
    const trim = comp.connections[0]!;
    expect(trim.kind).toBe('gain');
    expect(trim.gain.value).toBe(1.0);
    expect(trim.connections).toContain(limiter);
    const shaper = limiter.connections[0]!;
    expect(shaper.kind).toBe('shaper');
    expect(shaper.connections).toContain(ctx.destination);
    expect(limiter.connections).not.toContain(ctx.destination);
    expect(Math.max(...(shaper.curve as Float32Array))).toBeLessThan(1);
    expect(limiter.threshold.value).toBe(-3);
    expect(limiter.ratio.value).toBe(20);
  });
});
