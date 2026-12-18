import { describe, expect, it } from 'vitest';
import type { SfxId } from '../contracts/audio';
import { buildGraph } from './engine';
import { FakeContext, FakeNode, asAudioContext } from './fakeContext.testutil';
import { SFX } from './sfx';
import { createVoice } from './voices';

const IDS: readonly SfxId[] = ['emberPickup', 'emberBig', 'emberWarn', 'chargeLevelUp', 'superReady', 'superWindup', 'superRelease', 'superCancel', 'snuff', 'lowFlame'];

function render(id: SfxId, pitchStep = 0): FakeContext {
  const ctx = new FakeContext();
  const graph = buildGraph(asAudioContext(ctx));
  const v = createVoice(graph, ctx.createGain() as unknown as AudioNode, 0, () => undefined);
  SFX[id].play(v, { intensity: 1, pitchStep });
  return ctx;
}

/** 包絡線の山 (最大値) を、同時に鳴っているものだけ足した最悪値 (山が減衰する前を見込んだ保守的な値)。windowSec 内に始まるものに限る。 */
function peakSum(ctx: FakeContext, windowSec = 0.05): number {
  const envs = ctx.nodes.filter((n) => n.kind === 'gain' && n.gain.calls.some((c) => c.kind === 'lin')).map((n) => ({
    from: n.gain.calls[0]!.t, to: Math.max(...n.gain.calls.map((c) => c.t)), peak: Math.max(...n.gain.calls.filter((c) => c.kind === 'lin').map((c) => c.v)),
  }));
  return Math.max(0, ...envs.filter((e) => e.from < windowSec).map((e) => envs.filter((o) => o.from <= e.from && o.to >= e.from).reduce((a, o) => a + o.peak, 0)));
}
const lastStop = (ctx: FakeContext): number => Math.max(...ctx.sources().map((n: FakeNode) => n.stoppedAt ?? 0));
const firstOsc = (ctx: FakeContext): FakeNode => ctx.sources().find((n) => n.kind === 'osc')!;

describe('改訂9 の効果音', () => {
  it('専用の合成が割り当てられ、既存の音の流用ではない', () => {
    const others = new Set(Object.entries(SFX).filter(([k]) => !IDS.includes(k as SfxId)).map(([, d]) => d));
    for (const id of IDS) expect(others.has(SFX[id]), id).toBe(false);
  });
  it('鳴り終える時刻が maxSec 以内', () => {
    for (const id of IDS) expect(lastStop(render(id)), id).toBeLessThanOrEqual(SFX[id].maxSec + 1e-9);
  });
  it('emberPickup は pitchStep が高いほど高い音で、極端な値でも上限がある', () => {
    const hz = (s: number): number => firstOsc(render('emberPickup', s)).frequency.calls[0]!.v;
    expect(hz(0)).toBeLessThan(hz(2));
    expect(hz(2)).toBeLessThan(hz(5));
    expect(hz(10)).toBe(hz(99));
    expect(hz(-3)).toBe(hz(0));
  });
  it('superWindup は 0.45 秒で終わり、周波数の掃引も 0.45 秒で上がり切る', () => {
    const ctx = render('superWindup');
    expect(lastStop(ctx)).toBeCloseTo(0.45, 6);
    const osc = firstOsc(ctx);
    const ramp = osc.frequency.calls.find((c) => c.kind === 'exp')!;
    expect(ramp.t).toBeCloseTo(0.45, 6);
    expect(ramp.v).toBeGreaterThan(osc.frequency.calls[0]!.v * 5);
  });
  it('superRelease は全効果音でいちばん大きく、合計の山は 1.5 以下 (クリップさせない)', () => {
    const rel = peakSum(render('superRelease'));
    for (const id of Object.keys(SFX) as SfxId[]) if (id !== 'superRelease') expect(peakSum(render(id)), id).toBeLessThan(rel);
    expect(rel).toBeLessThanOrEqual(1.5);
  });
  it('snuff は水の音 (extinguish) と違い、低い唸りが無くノイズは中高域のみ', () => {
    const ctx = render('snuff');
    expect(SFX.snuff).not.toBe(SFX.extinguish);
    const filters = ctx.nodes.filter((n) => n.kind === 'filter' && n.frequency.calls.length > 0);
    for (const f of filters) expect(f.frequency.calls[0]!.v).toBeGreaterThanOrEqual(900);
    expect(Math.max(...ctx.sources().map((n) => n.stoppedAt!))).toBeLessThanOrEqual(0.3);
  });
  it('どれも山の合計が 1.5 以下', () => {
    for (const id of IDS) expect(peakSum(render(id)), id).toBeLessThanOrEqual(1.5);
  });
  it('lowFlame は繰り返さない 1 回の音 (音程のあるノードは 1 つで、下がっていく)', () => {
    const osc = render('lowFlame').sources().filter((n) => n.kind === 'osc');
    expect(osc).toHaveLength(1);
    expect(osc[0]!.startedAt).toBe(0);
    const f = osc[0]!.frequency.calls;
    expect(f.find((c) => c.kind === 'exp')!.v).toBeLessThan(f[0]!.v);
  });
});

describe('extinguish は snuff と帯域が違う', () => {
  it('extinguish の本体のノイズは低域寄りのローパス (4kHz 以上のハイパスが主役ではない)', () => {
    const ctx = new FakeContext();
    const graph = buildGraph(asAudioContext(ctx));
    const v = createVoice(graph, ctx.createGain() as unknown as AudioNode, 0, () => undefined);
    const before = ctx.nodes.length;
    SFX.extinguish.play(v, { intensity: 1, pitchStep: 0 });
    const lows = ctx.nodes.slice(before).filter((n) => n.kind === 'filter' && n.type === 'lowpass');
    expect(lows.length).toBeGreaterThanOrEqual(1);
  });
});
