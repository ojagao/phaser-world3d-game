import type { BotLevel, BotStyle, PlayerId, PlayerInput, RoundState } from '../sim/types';

export interface BotContext {
  readonly matchScores: readonly number[];   // 添字 = PlayerId (長さ4)
  readonly rubberBand: boolean;
  readonly humanTargetMul: number;           // 人間を標的にする価値の倍率。通常1、ひとり旅0.8
  readonly singleHunter: boolean;            // ひとり旅: 同時に人間を狙う CPU を1体に抑える (A-12)
}
/** bot の実装を session へ注入する形。app-logic が bots を import せずに並列で作れるようにする。M = bot の記憶 (中身は bots だけが知る)。 */
export interface BotDriver<M> {
  createMemory(id: PlayerId, level: BotLevel, style: BotStyle, seed: number): M;
  decide(memory: M, state: RoundState, dt: number, ctx: BotContext): { readonly input: PlayerInput; readonly memory: M };
}
