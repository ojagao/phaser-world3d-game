// 島の全数検査 (設計書 F-3 改訂4)。3種 × 種0〜49。`npm run test:stats` でだけ実行する。
import { describe, expect, it } from 'vitest';
import type { IslandData, IslandKind } from '../types';
import { generateIsland, inspectIsland } from './index';

const KINDS: readonly IslandKind[] = ['twin', 'crescent', 'atoll'];
const SEEDS = Array.from({ length: 50 }, (_, i) => i);

interface Sample { readonly seed: number; readonly island: IslandData; readonly ms: number }

function hashHeights(island: IslandData): string {
  let h = 2166136261;
  for (const v of island.heights) {
    h = Math.imul(h ^ Math.round(v * 1e6), 16777619) >>> 0;
  }
  return `${island.seed}:${h}`;
}

function generateAll(kind: IslandKind): Sample[] {
  return SEEDS.map((seed) => {
    const t0 = performance.now();
    const island = generateIsland(kind, seed);
    return { seed, island, ms: performance.now() - t0 };
  });
}

describe.each(KINDS)('島の全数検査: %s', (kind) => {
  const samples = generateAll(kind);

  it('種0〜49がすべて検証に通る', () => {
    const failed = samples
      .map((s) => ({ seed: s.seed, rep: inspectIsland(s.island) }))
      .filter((s) => !s.rep.ok)
      .map((s) => `${kind}:${s.seed} ${s.rep.reasons.join(' / ')}`);
    expect(failed).toEqual([]);
  });

  it('種と heights の組が40通り以上ある (やり直しで同じ島に集まらない)', () => {
    const hashes = new Set(samples.map((s) => hashHeights(s.island)));
    const seeds = new Set(samples.map((s) => s.island.seed));
    console.info(`${kind}: 異なる heights ${hashes.size} / 異なる seed ${seeds.size}`);
    expect(hashes.size).toBeGreaterThanOrEqual(40);
    expect(seeds.size).toBeGreaterThanOrEqual(40);
  });

  it('generateIsland は平均1.5秒以下、最悪6秒以下', () => {
    const mean = samples.reduce((a, s) => a + s.ms, 0) / samples.length;
    const worst = Math.max(...samples.map((s) => s.ms));
    console.info(`${kind}: 平均 ${mean.toFixed(0)}ms / 最悪 ${worst.toFixed(0)}ms`);
    expect(mean).toBeLessThanOrEqual(1500);
    expect(worst).toBeLessThanOrEqual(6000);
  });
});
