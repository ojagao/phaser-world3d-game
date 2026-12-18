// 1回の判断で読む高さは最大64点、平均の処理時間は 1ms 以下 (F-7 の目安は 0.1ms)。
import { describe, expect, it, vi } from 'vitest';

const counter = vi.hoisted(() => ({ calls: 0 }));

vi.mock('../sim/heightfield', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../sim/heightfield')>();
  return { ...actual, heightAt: (...args: Parameters<typeof actual.heightAt>) => { counter.calls += 1; return actual.heightAt(...args); } };
});

import { stepRound } from '../sim/core';
import { coneIsland, CTX, IDLE, makeScene } from './botFixtures.test';
import { decideBot } from './decide';
import { createBotMemory } from './memory';
import type { BotMemory } from './memory';
import type { PlayerId, PlayerInput, RoundState } from '../sim/types';

function crowded(inWater: boolean): RoundState {
  const island = coneIsland(18);
  return makeScene(island, {
    0: { x: 14.6, z: 0, over: inWater ? { inWater: true, waterSkipReady: true, x: 17 } : {} },
    1: { x: 13, z: 2.5 }, 2: { x: 13.5, z: -2.5 }, 3: { x: 11, z: 0 },
  });
}

/** n ステップ回し、decideBot 1回あたりの高さの読み取り回数の最大値と、平均の処理時間 (ms) を返す。 */
function measure(start: RoundState, steps: number): { readonly maxReads: number; readonly meanMs: number } {
  let state = start;
  let memories = new Map<PlayerId, BotMemory>(([0, 1, 2, 3] as PlayerId[]).map((id) => [id, createBotMemory(id, 'normal', 'rusher', 9)]));
  let maxReads = 0;
  let spent = 0;
  let calls = 0;
  for (let i = 0; i < steps; i++) {
    const inputs: PlayerInput[] = [IDLE, IDLE, IDLE, IDLE];
    const next = new Map<PlayerId, BotMemory>();
    for (const [id, mem] of memories) {
      counter.calls = 0;
      const t0 = performance.now();
      const r = decideBot(mem, state, 1 / 60, CTX);
      spent += performance.now() - t0;
      calls += 1;
      maxReads = Math.max(maxReads, counter.calls);
      inputs[id] = r.input;
      next.set(id, r.memory);
    }
    memories = next;
    state = stepRound(state, inputs, 1 / 60).state;
  }
  return { maxReads, meanMs: spent / calls };
}

describe('判断の予算', () => {
  it('高さの標本は1回の判断で最大64点 (水際の混戦)', () => {
    expect(measure(crowded(false), 300).maxReads).toBeLessThanOrEqual(64);
  });

  it('高さの標本は1回の判断で最大64点 (水中からの脱出)', () => {
    expect(measure(crowded(true), 120).maxReads).toBeLessThanOrEqual(64);
  });

  it('decideBot の平均処理時間は 1ms 以下 (目安は 0.1ms。カバレッジ計測下でも落ちない上限)', () => {
    measure(crowded(false), 60);   // ウォームアップ
    expect(measure(crowded(false), 600).meanMs).toBeLessThanOrEqual(1);
  });
});
