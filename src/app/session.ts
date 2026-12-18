// 進行中の1ラウンド (prev / curr と bot の記憶)。純粋関数。bot の実装は BotDriver として引数で受ける (bots は import しない)。
import type { BotContext, BotDriver } from '../contracts/bots';
import { SIM_DT } from '../config/world';
import { hash2 } from '../shared/rng';
import { createRound, NEUTRAL_INPUT, stepRound } from '../sim/core';
import type { IslandData, PlayerId, PlayerInput, RoundConfig, RoundState, SimEvent } from '../sim/types';

const SEATS: readonly PlayerId[] = [0, 1, 2, 3];
const SEED_RANGE = 0x7fffffff;

/** running = 決着していない (curr.phase === 'fight')。決着後も sim は進む (ヒトダマ、水位の演出) が、running は false。 */
export interface Session<M> {
  readonly prev: RoundState;
  readonly curr: RoundState;
  /** 添字 = PlayerId。参加者全員の分を持つ (autopilot 用に人間の席も)。不参加の席は null。 */
  readonly bots: readonly (M | null)[];
  readonly running: boolean;
  readonly attract: boolean;
}
export interface SessionDeps<M> { readonly bots: BotDriver<M> }

function memorySeed(seed: number, id: PlayerId): number {
  return Math.floor(hash2(seed, id, 0x51) * SEED_RANGE);
}

export function createSession<M>(deps: SessionDeps<M>, config: RoundConfig, island: IslandData, attract: boolean, seed: number): Session<M> {
  const curr = createRound(config, island);
  const bots = SEATS.map((id) => {
    const spec = config.participants.find((p) => p.id === id);
    return spec === undefined ? null : deps.bots.createMemory(id, spec.botLevel, spec.botStyle, memorySeed(seed, id));
  });
  return { prev: curr, curr, bots, running: curr.phase === 'fight', attract };
}

interface Decided<M> { readonly inputs: readonly PlayerInput[]; readonly bots: readonly (M | null)[] }

/** null の席だけ decide を呼ぶ。人間の入力が渡された席は記憶に触れない。 */
function decideInputs<M>(deps: SessionDeps<M>, s: Session<M>, given: readonly (PlayerInput | null)[], ctx: BotContext): Decided<M> {
  const bots = [...s.bots];
  const inputs = SEATS.map((id): PlayerInput => {
    const human = given[id] ?? null;
    if (human !== null) return human;
    const memory = s.bots[id] ?? null;
    if (memory === null) return NEUTRAL_INPUT;
    const decided = deps.bots.decide(memory, s.curr, SIM_DT, ctx);
    bots[id] = decided.memory;
    return decided.input;
  });
  return { inputs, bots };
}

/** inputs の添字 = PlayerId (長さ4)。null の席は bot が決める (CPU の席、autopilot 中の人間の席)。 */
export function stepSession<M>(
  deps: SessionDeps<M>, s: Session<M>, inputs: readonly (PlayerInput | null)[], ctx: BotContext,
): { readonly session: Session<M>; readonly events: readonly SimEvent[] } {
  const decided = decideInputs(deps, s, inputs, ctx);
  const result = stepRound(s.curr, decided.inputs, SIM_DT);
  const session: Session<M> = { ...s, prev: s.curr, curr: result.state, bots: decided.bots, running: result.state.phase === 'fight' };
  return { session, events: result.events };
}

/** 人間の席 (isBot でない参加者) は NEUTRAL_INPUT、CPU の席は null (bot)。 */
function fastForwardInputs(state: RoundState): readonly (PlayerInput | null)[] {
  return SEATS.map((id) => {
    const p = state.players.find((q) => q.id === id);
    return p === undefined || !p.isBot ? NEUTRAL_INPUT : null;
  });
}

/** 決着まで (最長 maxSeconds) 一気に進める。A-3-11 の早送りと、デバッグの advance で使う。 */
export function fastForwardSession<M>(
  deps: SessionDeps<M>, s: Session<M>, ctx: BotContext, maxSeconds: number,
): { readonly session: Session<M>; readonly eventCounts: Readonly<Record<string, number>>; readonly ended: boolean } {
  const counts: Record<string, number> = {};   // ループ内の集計バッファ (E-4 の例外4。関数の中だけで書き換える)
  const maxSteps = Math.max(0, Math.floor(maxSeconds / SIM_DT + 1e-9));
  const given = fastForwardInputs(s.curr);
  let cur = s;
  for (let i = 0; i < maxSteps && cur.curr.phase === 'fight'; i++) {
    const r = stepSession(deps, cur, given, ctx);
    cur = r.session;
    for (const e of r.events) counts[e.type] = (counts[e.type] ?? 0) + 1;
  }
  return { session: cur, eventCounts: counts, ended: cur.curr.phase === 'ended' };
}
