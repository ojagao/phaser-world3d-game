import { describe, expect, it, vi } from 'vitest';
import type { Runtime } from './runtime';

vi.mock('../app/session', () => ({
  createSession: vi.fn(),
  fastForwardSession: vi.fn((_deps: unknown, session: unknown) => ({ session, eventCounts: {}, ended: false })),
}));

import { executeStart } from './sessionControl';

function fakeAudio() {
  const calls: string[] = [];
  const audio = {
    setMusicIntensity: vi.fn((p: { preFight: boolean }) => { calls.push(`intensity:${p.preFight}`); }),
    primeMusic: vi.fn(() => { calls.push('prime'); }),
  };
  return { audio, calls };
}

describe('executeStart', () => {
  it('タイトル背景でないときは、primeMusic の前に preFight の強度を渡す', () => {
    const { audio, calls } = fakeAudio();
    const rt = {
      audio, padLostHandled: new Set(['pad0']), dawn: { value: 0, target: 0 },
      stage: { buildIsland: () => { throw new Error('stop'); } },
    } as unknown as Runtime;
    const config = { islandKind: 'round', seed: 1, roundIndex: 0, whim: null } as never;
    expect(() => executeStart(rt, config, false)).toThrow();
    expect(calls.slice(0, 2)).toEqual(['intensity:true', 'prime']);
    expect(rt.padLostHandled.size).toBe(0);
  });
});
