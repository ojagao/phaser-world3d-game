import { describe, expect, it } from 'vitest';
import type { IslandData } from '../sim/types';
import { createIslandStore, type BuiltIsland, type IslandBuilder } from './islandStore';

const fakeIsland = (seed: number): IslandData => ({ kind: 'twin', seed } as unknown as IslandData);
const built = (seed: number): BuiltIsland => ({ island: fakeIsland(seed), terrain: null });

/** 手動で完了させる builder。 */
function manualBuilder(): { readonly builder: IslandBuilder; readonly requests: string[]; finish(seed: number): void; fail(seed: number): void } {
  const waiting = new Map<number, { done: (b: BuiltIsland) => void; failed: () => void }>();
  const requests: string[] = [];
  return {
    requests,
    builder: {
      request(kind, seed, done, failed) { requests.push(`${kind}:${seed}`); waiting.set(seed, { done, failed }); },
    },
    finish: (seed) => { waiting.get(seed)?.done(built(seed)); waiting.delete(seed); },
    fail: (seed) => { waiting.get(seed)?.failed(); waiting.delete(seed); },
  };
}

describe('islandStore', () => {
  it('prefetch は 1 回だけ依頼し、完了するまで pending、完了したら get できる', () => {
    const m = manualBuilder();
    const store = createIslandStore(m.builder, 6);
    store.prefetch('twin', 1);
    store.prefetch('twin', 1);
    expect(m.requests).toEqual(['twin:1']);
    expect(store.isPending('twin', 1)).toBe(true);
    expect(store.get('twin', 1)).toBeNull();
    m.finish(1);
    expect(store.isPending('twin', 1)).toBe(false);
    expect(store.get('twin', 1)?.island.seed).toBe(1);
    store.prefetch('twin', 1);
    expect(m.requests).toHaveLength(1);
  });

  it('builder が無い (Worker の無い環境) ときは何もせず、pending にもならない', () => {
    const store = createIslandStore(null, 6);
    store.prefetch('twin', 1);
    expect(store.isPending('twin', 1)).toBe(false);
    expect(store.get('twin', 1)).toBeNull();
  });

  it('失敗したら pending を外す (呼び出し側は同期の生成へ戻る)。もう一度依頼できる', () => {
    const m = manualBuilder();
    const store = createIslandStore(m.builder, 6);
    store.prefetch('twin', 2);
    m.fail(2);
    expect(store.isPending('twin', 2)).toBe(false);
    expect(store.get('twin', 2)).toBeNull();
    store.prefetch('twin', 2);
    expect(m.requests).toHaveLength(2);
  });

  it('put した島は get できる。上限を超えたら古い順に捨てる (keep は捨てない)', () => {
    const store = createIslandStore(null, 3, ['atoll:99']);
    store.put('atoll', 99, built(99));
    for (let s = 1; s <= 4; s++) store.put('twin', s, built(s));
    expect(store.get('twin', 1)).toBeNull();
    expect(store.get('twin', 2)).not.toBeNull();
    expect(store.get('twin', 4)).not.toBeNull();
    expect(store.get('atoll', 99)).not.toBeNull();
  });

  it('get した島は「最近使った」扱いになり、捨てられにくい', () => {
    const store = createIslandStore(null, 2);
    store.put('twin', 1, built(1));
    store.put('twin', 2, built(2));
    store.get('twin', 1);
    store.put('twin', 3, built(3));
    expect(store.get('twin', 1)).not.toBeNull();
    expect(store.get('twin', 2)).toBeNull();
  });
});
