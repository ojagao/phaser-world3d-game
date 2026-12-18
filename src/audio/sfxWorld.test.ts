import { describe, expect, it } from 'vitest';
import { buildGraph } from './engine';
import { FakeContext, asAudioContext } from './fakeContext.testutil';
import { SFX } from './sfx';
import type { SfxId } from '../contracts/audio';
import { createVoice } from './voices';

function render(id: SfxId, intensity = 1) {
  const ctx = new FakeContext();
  const graph = buildGraph(asAudioContext(ctx));
  const v = createVoice(graph, ctx.createGain() as unknown as AudioNode, 0, () => undefined);
  SFX[id].play(v, { intensity, pitchStep: 0 });
  return ctx;
}

describe('land', () => {
  it('打面のノイズは 0.09 秒で、減衰の床がある (弱い着地でも聞こえる)', () => {
    const ctx = render('land', 0.3);
    const noise = ctx.nodes.find((n) => n.kind === 'buffer')!;
    expect(noise.stoppedAt! - noise.startedAt!).toBeCloseTo(0.09, 6);
    expect(noise.stoppedAt!).toBeLessThanOrEqual(SFX.land.maxSec);
    const env = ctx.nodes.filter((n) => n.kind === 'gain').find((g) => g.gain.calls.some((c) => c.kind === 'lin' && c.v === 0));
    expect(env).toBeDefined();
  });
});

describe('pickup / recover', () => {
  it('基音は 880 (1 オクターブ上)、鳴り終わりは maxSec 以内', () => {
    for (const id of ['pickup', 'recover'] as const) {
      const src = render(id).sources();
      expect(src[0]!.frequency.calls[0]!.v).toBeCloseTo(880, 6);
      for (const s of src) expect(s.stoppedAt!).toBeLessThanOrEqual(SFX[id].maxSec + 1e-9);
    }
  });
});
