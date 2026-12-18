import { describe, expect, it } from 'vitest';
import type { BotLevel } from '../sim/types';
import { incomingDash, pickEvadeKind } from './evade';
import { coneIsland, makeScene, playerOf, runBots } from './botFixtures.test';
import type { RoundState } from '../sim/types';

const SEEDS = 200;

/** 平らな島で、攻撃側 (id1) が victim (id0 の bot) へ向けて最初のステップからダッシュする。 */
function dashAt(level: BotLevel, seed: number, distance: number): { hit: boolean; start: RoundState } {
  const island = coneIsland(40, 0.5);   // ほぼ平ら: 全域が水位 1.44 より上
  const flat = { ...island, heights: island.heights.map(() => 0.5) };
  const start = makeScene(flat, { 0: { x: distance, z: 0, over: { facing: Math.PI / 2 } }, 1: { x: 0, z: 0, over: { facing: -Math.PI / 2 } } });
  const run = runBots(start, { 0: { level, style: 'rusher', seed } }, 45, {
    others: (id, step) => (id === 1 ? { moveX: 1, moveZ: 0, dash: step === 0 } : {}),
  });
  return { hit: run.events.some((e) => e.type === 'dashHit' && e.victim === 0), start };
}

function hitRate(level: BotLevel, distance: number): number {
  let hits = 0;
  for (let seed = 1; seed <= SEEDS; seed++) if (dashAt(level, seed * 7919, distance).hit) hits++;
  return hits / SEEDS;
}

describe('回避 (反応)', () => {
  it('3.2u からまっすぐ来るダッシュの被弾率: つよいは 40〜70%', () => {
    const rate = hitRate('hard', 3.2);
    expect(rate).toBeGreaterThanOrEqual(0.4);
    expect(rate).toBeLessThanOrEqual(0.7);
  }, 60_000);

  it('3.2u からまっすぐ来るダッシュの被弾率: よわいは 85% 以上', () => {
    expect(hitRate('easy', 3.2)).toBeGreaterThanOrEqual(0.85);
  }, 60_000);

  it('よわいよりふつう、ふつうよりつよいの方が当たりにくい', () => {
    const easy = hitRate('easy', 3.2);
    const normal = hitRate('normal', 3.2);
    const hard = hitRate('hard', 3.2);
    expect(hard).toBeLessThan(normal + 1e-9);
    expect(normal).toBeLessThan(easy + 1e-9);
  }, 60_000);
});

describe('回避 (予測)', () => {
  function preemptSeeds(level: BotLevel): number {
    const flat = { ...coneIsland(40, 0.5), heights: coneIsland(40, 0.5).heights.map(() => 0.5) };
    let seeds = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      // 敵は 4.8u 離れてこちら (+x 側) を向く。ダッシュはしない。
      const start = makeScene(flat, { 0: { x: 4.8, z: 0 }, 1: { x: 0, z: 0, over: { facing: -Math.PI / 2 } } });
      const run = runBots(start, { 0: { level, style: 'rusher', seed: seed * 31 } }, 30);
      if (run.intents.get(0)?.includes('preempt')) seeds++;
    }
    return seeds;
  }

  it('つよいは、4.8u でこちらを向いた敵に対し、ダッシュ前に横へ動き出すことがある', () => {
    expect(preemptSeeds('hard')).toBeGreaterThan(0);
  });

  it('よわいは予測回避をしない', () => {
    expect(preemptSeeds('easy')).toBe(0);
  });
});

describe('evade の部品', () => {
  const flat = { ...coneIsland(40, 0.5), heights: coneIsland(40, 0.5).heights.map(() => 0.5) };

  it('incomingDash: 自分に向かうダッシュだけを拾う', () => {
    const scene = makeScene(flat, {
      0: { x: 3, z: 0 }, 1: { x: 0, z: 0, over: { action: 'dash', dashDirX: 1, dashDirZ: 0 } },
      2: { x: 0, z: 6, over: { action: 'dash', dashDirX: 1, dashDirZ: 0 } },
    });
    const me = playerOf(scene, 0);
    expect(incomingDash(playerOf(scene, 1), me)?.along).toBeCloseTo(3);
    expect(incomingDash(playerOf(scene, 2), me)).toBeNull();
  });

  it('pickEvadeKind: 当たるまでの時間で手段を変える', () => {
    const at = (d: number): RoundState => makeScene(flat, { 0: { x: d, z: 0 }, 1: { x: 0, z: 0, over: { action: 'dash', dashDirX: 1, dashDirZ: 0 } } });
    expect(pickEvadeKind(at(5), playerOf(at(5), 0))).toBe('burst');
    expect(pickEvadeKind(at(3.2), playerOf(at(3.2), 0))).toBe('dash');
    const noCd = makeScene(flat, { 0: { x: 3.2, z: 0, over: { dashCd: 0.5 } }, 1: { x: 0, z: 0, over: { action: 'dash', dashDirX: 1, dashDirZ: 0 } } });
    expect(pickEvadeKind(noCd, playerOf(noCd, 0))).toBe('step');
  });
});
