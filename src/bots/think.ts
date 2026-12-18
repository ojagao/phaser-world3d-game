// 1回の思考の入力と、思考の結果の型。
import type { BotContext } from '../contracts/bots';
import type { BotLevelSpec, BotStyleSpec } from '../config/bots';
import type { PlayerState, RoundState, Vec2 } from '../sim/types';
import type { BotIntent, BotMemory, EdgeInfo, EvadeKind, RngBox } from './memory';
import type { Probe, Sampler } from './perception';

export interface Think {
  readonly memory: BotMemory;
  readonly state: RoundState;
  readonly me: PlayerState;
  readonly ctx: BotContext;
  readonly sampler: Sampler;
  readonly box: RngBox;
  readonly level: BotLevelSpec;
  readonly style: BotStyleSpec;
  readonly fog: boolean;
  /** 思考の中だけで使う使い回し (自分の周りの標本)。 */
  readonly cache: { selfProbe: Probe | null };
}

export interface Choice {
  readonly intent: BotIntent;
  readonly goal: Vec2 | null;
  readonly targetId: PlayerState['id'] | null;
  readonly targetEdge: EdgeInfo;
  /** true なら反応遅延なしで切り替える (回避、予測回避)。 */
  readonly immediate: boolean;
  readonly lockFor: number;
  readonly evadeSide: 1 | -1;
  /** 予測回避の手段 ('burst' なら近づかれたとき爆ぜる)。それ以外の意図では null。 */
  readonly evadeKind: EvadeKind | null;
}

export function choice(intent: BotIntent, goal: Vec2 | null, extra: Partial<Choice> = {}): Choice {
  return {
    intent, goal, targetId: null, targetEdge: { dirX: 0, dirZ: 0, proximity: 0 }, immediate: false,
    lockFor: 0, evadeSide: 1, evadeKind: null, ...extra,
  };
}
