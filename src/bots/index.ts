// bots の公開インターフェース (F-7)。BotContext と BotDriver は src/contracts/bots.ts。
import type { BotDriver } from '../contracts/bots';
import { decideBot } from './decide';
import { createBotMemory } from './memory';
import type { BotMemory } from './memory';

export type { BotIntent, BotMemory, EdgeInfo } from './memory';
export { createBotMemory } from './memory';
export { decideBot } from './decide';
export { simulateRound } from './autoplay';
export type { AutoplayResult } from './autoplay';

/** integration が session へ渡す。 */
export const botDriver: BotDriver<BotMemory> = { createMemory: createBotMemory, decide: decideBot };
