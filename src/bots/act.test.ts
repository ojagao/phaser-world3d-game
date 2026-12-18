// 実行 (act) の単体テスト: 詰めるダッシュ。
import { describe, expect, it } from 'vitest';
import type { BotLevel } from '../sim/types';
import type { PlayerState, RoundState } from '../sim/types';
import { act } from './act';
import { coneIsland, CTX, makeScene } from './botFixtures.test';
import { createBotMemory } from './memory';
import type { BotIntent } from './memory';
import { createSampler } from './perception';

const island = coneIsland(18);

function input(scene: RoundState, level: BotLevel, intent: BotIntent) {
  const m = { ...createBotMemory(0, level, 'rusher', 1), intent, targetId: 2 as const, goal: { x: 5, z: 0 } };
  const me = scene.players.find((p) => p.id === 0) as PlayerState;
  return act({ m, state: scene, me, sampler: createSampler(scene.island), ctx: CTX });
}

/** 標的 (2) は人間。 */
const scene2 = (places: Parameters<typeof makeScene>[1], round: Parameters<typeof makeScene>[2] = {}) => makeScene(island, places, round, [2]);

const fleeing = (x: number, vx: number, over: Partial<PlayerState> = {}) => ({ x, z: 0, over: { vx, ...over } });

describe('詰めるダッシュ', () => {
  it('逃げる標的が 3.4〜6.5u にいて、着地点が陸なら標的方向へダッシュする (normal / hard、attack / position)', () => {
    const scene = scene2({ 0: { x: 0, z: 0 }, 2: fleeing(5, 4) });
    for (const level of ['normal', 'hard'] as const) {
      for (const intent of ['attack', 'position'] as const) {
        const i = input(scene, level, intent);
        expect(i.dash).toBe(true);
        expect(i.moveX).toBeGreaterThan(0.9);
      }
    }
  });

  it('着地点が水になるなら出さない', () => {
    const wet = scene2({ 0: { x: 8, z: 0 }, 2: fleeing(13, 4) }, { tide: { ...makeScene(island, { 0: { x: 0, z: 0 } }).tide, level: 3 } });
    expect(input(wet, 'hard', 'attack').dash).toBe(false);
    const dry = scene2({ 0: { x: 8, z: 0 }, 2: fleeing(13, 4) });
    expect(input(dry, 'hard', 'attack').dash).toBe(true);
  });

  it('CPU 同士では出さない (BOT_CHASE.humansOnly)', () => {
    const cpu = makeScene(island, { 0: { x: 0, z: 0 }, 2: fleeing(5, 4) });
    expect(input(cpu, 'hard', 'attack').dash).toBe(false);
  });

  it('easy は出さない', () => {
    const scene = scene2({ 0: { x: 0, z: 0 }, 2: fleeing(5, 4) });
    expect(input(scene, 'easy', 'attack').dash).toBe(false);
  });

  it('標的が離れていない (awaySpeed 未満)、または間合いの外なら出さない', () => {
    expect(input(scene2({ 0: { x: 0, z: 0 }, 2: fleeing(5, 1) }), 'hard', 'attack').dash).toBe(false);
    expect(input(scene2({ 0: { x: 0, z: 0 }, 2: fleeing(5, -4) }), 'hard', 'attack').dash).toBe(false);
    expect(input(scene2({ 0: { x: 0, z: 0 }, 2: fleeing(9, 4) }), 'hard', 'attack').dash).toBe(false);
    expect(input(scene2({ 0: { x: 0, z: 0 }, 2: fleeing(3, 4) }), 'hard', 'position').dash).toBe(false);
  });

  it('ダッシュのクールダウン中は出さない', () => {
    const scene = scene2({ 0: { x: 0, z: 0, over: { dashCd: 0.5 } }, 2: fleeing(5, 4) });
    expect(input(scene, 'hard', 'attack').dash).toBe(false);
  });
});

describe('予測回避の爆ぜ (改訂10: 爆ぜは近づかれたときの守り)', () => {
  const preempt = (scene: RoundState, kind: 'burst' | 'step') => {
    const m = { ...createBotMemory(0, 'hard', 'rusher', 1), intent: 'preempt' as const, targetId: 2 as const, goal: { x: 0, z: 3 }, evadeKind: kind };
    const me = scene.players.find((p) => p.id === 0) as PlayerState;
    return act({ m, state: scene, me, sampler: createSampler(scene.island), ctx: CTX });
  };

  it('爆ぜる回避を選んでいて、脅威が 2.4u 以内なら爆ぜる', () => {
    expect(preempt(scene2({ 0: { x: 0, z: 0 }, 2: { x: 2, z: 0 } }), 'burst').burst).toBe(true);
  });

  it('横へ歩く回避 (step) を選んでいれば、近くても爆ぜない', () => {
    expect(preempt(scene2({ 0: { x: 0, z: 0 }, 2: { x: 2, z: 0 } }), 'step').burst).toBe(false);
  });

  it('脅威が 2.4u より遠ければ (3.2u。人間なら 2.8u より遠ければ)、爆ぜる回避でも爆ぜない', () => {
    expect(preempt(scene2({ 0: { x: 0, z: 0 }, 2: { x: 3.2, z: 0 } }), 'burst').burst).toBe(false);
  });
});

describe('予測回避の爆ぜ: 人間の脅威には 2.8u まで広げて爆ぜる', () => {
  it('脅威が人間なら 2.7u でも爆ぜ、CPU なら爆ぜない', () => {
    const m = { ...createBotMemory(0, 'hard', 'rusher', 1), intent: 'preempt' as const, targetId: 2 as const, goal: { x: 0, z: 3 }, evadeKind: 'burst' as const };
    const press = (humans: readonly (0 | 1 | 2 | 3)[]) => {
      const scene = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: 2.7, z: 0 } }, {}, humans);
      const me = scene.players.find((p) => p.id === 0) as PlayerState;
      return act({ m, state: scene, me, sampler: createSampler(scene.island), ctx: CTX }).burst;
    };
    expect(press([2])).toBe(true);
    expect(press([])).toBe(false);
  });
});
