import { describe, expect, it } from 'vitest';
import { buildGraph } from './engine';
import { FakeContext, FakeNode, asAudioContext } from './fakeContext.testutil';
import { SFX } from './sfx';
import { createVoice } from './voices';

function play(id: 'hit' | 'land', intensity: number): FakeNode[] {
  const ctx = new FakeContext();
  const graph = buildGraph(asAudioContext(ctx));
  const v = createVoice(graph, ctx.createGain() as unknown as AudioNode, 0, () => undefined);
  SFX[id].play(v, { intensity, pitchStep: 0 });
  return ctx.sources();
}

const startHz = (n: FakeNode): number => n.frequency.calls[0]!.v;
const sines = (nodes: FakeNode[]): FakeNode[] => nodes.filter((n) => n.kind === 'osc' && n.type === 'sine');

describe('hit の強さ', () => {
  it('intensity 1.5 の開始周波数は 1.0 の 1.5 倍', () => {
    expect(startHz(sines(play('hit', 1.5))[0]!) / startHz(sines(play('hit', 1))[0]!)).toBeCloseTo(1.5);
  });
  it('1 未満は 1 と同じ (k = 0)。強い当たりだけ胴鳴りが足される', () => {
    expect(play('hit', 0.3)).toHaveLength(play('hit', 1).length);
    expect(play('hit', 1.5).length).toBe(play('hit', 1).length + 1);
    expect(play('hit', 1.25).length).toBe(play('hit', 1).length);
  });
});

describe('land', () => {
  it('intensity で開始周波数が変わる', () => {
    expect(startHz(play('land', 1)[0]!)).toBeCloseTo(260);
    expect(startHz(play('land', 0)[0]!)).toBeCloseTo(180);
    expect(startHz(play('land', 5)[0]!)).toBeCloseTo(260);
  });
  it('中域のノイズ (700Hz バンドパス) が足されている', () => {
    const noise = play('land', 1).filter((n) => n.kind === 'buffer');
    expect(noise).toHaveLength(1);
  });
});
