// sim-core のテスト用データ。本番コードからは import しない (check:deps の規則で *.test.ts にしてある)。
import { expect, it } from 'vitest';
import { SIM_DT } from '../../config/world';
import { heightAt } from '../heightfield';
import { getPlayer } from '../players';
import { makeTestIsland, makeTestRound } from '../testing';
import type { TestIslandKind } from '../testing';
import type { IslandData, PlayerId, PlayerInput, PlayerState, RoundState, SimEvent } from '../types';
import { NEUTRAL_INPUT, stepRound } from './index';

export const DT = SIM_DT;

export type InputMap = Partial<Record<PlayerId, Partial<PlayerInput>>>;

/** 添字 = PlayerId の長さ4。指定しない席は NEUTRAL_INPUT。 */
export function inputs(map: InputMap = {}): PlayerInput[] {
  return ([0, 1, 2, 3] as const).map((id) => ({ ...NEUTRAL_INPUT, ...(map[id] ?? {}) }));
}

export interface RoundOpts {
  readonly kind?: TestIslandKind;
  readonly peak01?: number;
  readonly slopeDeg?: number;
  readonly ids?: readonly PlayerId[];
  readonly rocks?: IslandData['rocks'];
  readonly round?: Partial<RoundState>;
}

/** 指定した島の上に、players の上書きを適用した RoundState を作る。岩は既定で無し。 */
export function makeRound(players: Partial<Record<PlayerId, Partial<PlayerState>>> = {}, opts: RoundOpts = {}): RoundState {
  const ids = opts.ids ?? ((Object.keys(players).map(Number) as PlayerId[]).sort((a, b) => a - b));
  const useIds = ids.length > 0 ? ids : ([0, 1, 2, 3] as const);
  const island = { ...makeTestIsland({ kind: opts.kind ?? 'flat', peak01: opts.peak01, slopeDeg: opts.slopeDeg }), rocks: opts.rocks ?? [] };
  const base = makeTestRound({}, { ids: useIds });
  const built = base.players.map((p) => {
    const o = players[p.id] ?? {};
    const x = o.x ?? p.x;
    const z = o.z ?? p.z;
    return { ...p, x, z, y: heightAt(island, x, z), lastLandX: x, lastLandZ: z, ...o };
  });
  return { ...base, island, players: built, bonfires: base.bonfires.map((b) => ({ ...b, groundY: heightAt(island, b.x, b.z) })), ...(opts.round ?? {}) };
}

export interface RunResult { readonly state: RoundState; readonly events: readonly SimEvent[] }

/** n ステップ進める。inputsAt(i) は i ステップ目 (0 始まり) の入力。 */
export function run(state: RoundState, n: number, inputsAt: (i: number) => readonly PlayerInput[] = () => inputs(), dt: number = DT): RunResult {
  let s = state;
  const events: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    const r = stepRound(s, inputsAt(i), dt);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

/** 最初の1ステップだけ first、以後は idle。 */
export function pulse(first: InputMap, then: InputMap = {}): (i: number) => PlayerInput[] {
  return (i) => inputs(i === 0 ? first : then);
}

export function ofType<T extends SimEvent['type']>(events: readonly SimEvent[], type: T): Extract<SimEvent, { type: T }>[] {
  return events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);
}

export function player(state: RoundState, id: PlayerId): PlayerState {
  const p = getPlayer(state, id);
  if (p === null) throw new Error(`player ${id} not found`);
  return p;
}

export function speedOf(p: PlayerState): number {
  return Math.hypot(p.vx, p.vz);
}

export function dist(a: PlayerState, b: PlayerState): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** 1ステップ目に当たる配置 (攻撃側 id 0 が x = 0、被害側が dx だけ +x)。 */
export function duel(dx: number, victim: Partial<PlayerState> = {}, attacker: Partial<PlayerState> = {}, opts: RoundOpts = {}): RoundState {
  return makeRound({ 0: { x: 0, z: 0, ...attacker }, 1: { x: dx, z: 0, ...victim } }, { ids: [0, 1], ...opts });
}

it('fixtures: makeRound は指定した島と位置で作る', () => {
  const s = makeRound({ 0: { x: 3, z: 4 } }, { ids: [0, 1] });
  expect(player(s, 0).x).toBe(3);
  expect(s.island.rocks).toHaveLength(0);
  expect(s.players).toHaveLength(2);
});
