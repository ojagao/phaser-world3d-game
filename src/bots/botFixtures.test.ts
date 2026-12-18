// bots のテスト用データ (check:deps の規則で *.test.ts。sim/testing.ts を使うため)。1件の小さなテストも持つ。
import { expect, it } from 'vitest';
import type { BotContext } from '../contracts/bots';
import { GRID, ISLAND_SIZE, TERRAIN_HEIGHT } from '../config/world';
import { stepRound } from '../sim/core';
import { heightAt } from '../sim/heightfield';
import { makeTestIsland, makeTestRound } from '../sim/testing';
import type { BotLevel, BotStyle, IslandData, PlayerId, PlayerInput, PlayerState, RoundState, SimEvent } from '../sim/types';
import { decideBot } from './decide';
import { createBotMemory } from './memory';
import type { BotMemory } from './memory';

export const CTX: BotContext = { matchScores: [0, 0, 0, 0], rubberBand: false, humanTargetMul: 1, singleHunter: false };
export const IDLE: PlayerInput = { moveX: 0, moveZ: 0, dash: false, burst: false };
const DT = 1 / 60;

/** 半径 radius の円錐の島 (peak01 = 頂上の高さ 0〜1)。 */
export function coneIsland(radius: number, peak01 = 0.9): IslandData {
  const base = makeTestIsland();
  const heights = new Float32Array(GRID * GRID);
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const x = (c / (GRID - 1) - 0.5) * ISLAND_SIZE;
      const z = (r / (GRID - 1) - 0.5) * ISLAND_SIZE;
      heights[r * GRID + c] = peak01 * Math.max(0, 1 - Math.hypot(x, z) / radius);
    }
  }
  return { ...base, heights, rocks: [], bonfires: [] };
}

export interface Place { readonly x: number; readonly z: number; readonly over?: Partial<PlayerState> }

/** 島の上に ids の人を置く。位置と上書きは places[id]。すべての y は地面に合わせる。 */
export function makeScene(
  island: IslandData, places: Partial<Record<PlayerId, Place>>, round: Partial<RoundState> = {}, humans: readonly PlayerId[] = [],
): RoundState {
  const ids = (Object.keys(places).map(Number) as PlayerId[]).sort((a, b) => a - b);
  const base = makeTestRound({}, { ids });
  const players = base.players.map((p) => {
    const spot = places[p.id]!;
    const y = heightAt(island, spot.x, spot.z);
    return { ...p, isBot: !humans.includes(p.id), x: spot.x, z: spot.z, y, lastLandX: spot.x, lastLandZ: spot.z, ...(spot.over ?? {}) };
  });
  return {
    ...base, island, players,
    bonfires: island.bonfires.map((b, id) => ({ id, x: b.x, z: b.z, groundY: heightAt(island, b.x, b.z), lit: true })),
    ...round,
  };
}

export interface Run {
  readonly state: RoundState;
  readonly memories: ReadonlyMap<PlayerId, BotMemory>;
  readonly events: readonly SimEvent[];
  /** 各ステップの終わりの意図 (bot ごと)。 */
  readonly intents: ReadonlyMap<PlayerId, readonly string[]>;
}

export interface BotSpec { readonly level: BotLevel; readonly style: BotStyle; readonly seed?: number }

/**
 * bots に指定した人を bot として回す。それ以外の人は inputs の関数 (既定は何もしない)。
 * 注意: players[].isBot は見ない。bots に入れた人だけが decideBot で動く。
 */
export function runBots(
  start: RoundState, bots: Partial<Record<PlayerId, BotSpec>>, steps: number,
  opts: { readonly ctx?: BotContext; readonly others?: (id: PlayerId, step: number) => Partial<PlayerInput> } = {},
): Run {
  let state = start;
  let memories = new Map<PlayerId, BotMemory>(
    (Object.keys(bots).map(Number) as PlayerId[]).map((id) => {
      const b = bots[id]!;
      return [id, createBotMemory(id, b.level, b.style, b.seed ?? 1)];
    }),
  );
  const events: SimEvent[] = [];
  const intents = new Map<PlayerId, string[]>([...memories.keys()].map((id) => [id, []]));
  for (let i = 0; i < steps; i++) {
    const inputs: PlayerInput[] = [IDLE, IDLE, IDLE, IDLE].map((x, id) => ({ ...x, ...(opts.others?.(id as PlayerId, i) ?? {}) }));
    const next = new Map<PlayerId, BotMemory>();
    for (const [id, mem] of memories) {
      const r = decideBot(mem, state, DT, opts.ctx ?? CTX);
      inputs[id] = r.input;
      next.set(id, r.memory);
      intents.get(id)!.push(r.memory.intent);
    }
    memories = next;
    const step = stepRound(state, inputs, DT);
    state = step.state;
    events.push(...step.events);
  }
  return { state, memories, events, intents };
}

export function playerOf(state: RoundState, id: PlayerId): PlayerState {
  const p = state.players.find((q) => q.id === id);
  if (p === undefined) throw new Error(`player ${id} not found`);
  return p;
}

it('fixtures: 円錐の島の高さと runBots の基本', () => {
  const island = coneIsland(3);
  expect(heightAt(island, 0, 0)).toBeCloseTo(0.9 * TERRAIN_HEIGHT, 1);
  expect(heightAt(island, 5, 0)).toBe(0);
  const run = runBots(makeScene(coneIsland(18), { 0: { x: 0, z: 0 }, 2: { x: 5, z: 0 } }), { 0: { level: 'normal', style: 'rusher' } }, 5);
  expect(run.state.tick).toBe(5);
  expect(run.intents.get(0)).toHaveLength(5);
});
