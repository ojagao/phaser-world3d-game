// 標的の価値: 長く被弾していない人間への加点 (idle ボーナス)。
import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, BOT_STYLES, BOT_TARGETING } from '../config/bots';
import type { PlayerState, RoundState } from '../sim/types';
import { coneIsland, CTX, makeScene } from './botFixtures.test';
import { createBotMemory, NO_EDGE } from './memory';
import { createSampler } from './perception';
import { isIdleTarget, scoreTargets } from './targeting';
import type { Think } from './think';

const island = coneIsland(18);

function thinkOf(state: RoundState): Think {
  const me = state.players.find((p) => p.id === 0) as PlayerState;
  return {
    memory: createBotMemory(0, 'hard', 'rusher', 1), state, me, ctx: CTX, sampler: createSampler(island), box: { state: 1 },
    level: BOT_LEVELS.hard, style: BOT_STYLES.rusher, fog: false, cache: { selfProbe: null },
  };
}

/** 標的 (id 2) の被弾からの秒を変えた 2 人の場面。 */
function valueWith(sinceDamage: number, humans: readonly (0 | 1 | 2 | 3)[], time: number): number {
  const scene = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: 5, z: 0, over: { sinceDamage } } }, { time }, humans);
  return scoreTargets(thinkOf(scene), NO_EDGE)[0]?.value ?? NaN;
}

describe('標的の価値: 長く被弾していない人間への加点', () => {
  it('idleSec を超えた分だけ idleBonusPerSec ずつ増え、idleBonusMax で止まる', () => {
    const t = 100;
    const base = valueWith(BOT_TARGETING.idleSec, [2], t);
    expect(valueWith(BOT_TARGETING.idleSec + 2, [2], t) - base).toBeCloseTo(2 * BOT_TARGETING.idleBonusPerSec, 6);
    expect(valueWith(1000, [2], t) - base).toBeCloseTo(BOT_TARGETING.idleBonusMax, 6);
  });

  it('CPU の標的には加点しない', () => {
    expect(valueWith(1000, [], 100)).toBeCloseTo(valueWith(0, [], 100), 6);
  });

  it('一度も被弾していない (Infinity) 人間は、ラウンド開始からの秒で数える', () => {
    const early = valueWith(Infinity, [2], BOT_TARGETING.idleSec - 1);
    const late = valueWith(Infinity, [2], BOT_TARGETING.idleSec + 3);
    expect(late - early).toBeCloseTo(3 * BOT_TARGETING.idleBonusPerSec, 6);
  });

  it('isIdleTarget は人間が idleSec を超えて被弾していないときだけ真', () => {
    const human = { isBot: false, sinceDamage: Infinity } as PlayerState;
    expect(isIdleTarget(human, BOT_TARGETING.idleSec - 0.1)).toBe(false);
    expect(isIdleTarget(human, BOT_TARGETING.idleSec + 0.1)).toBe(true);
    expect(isIdleTarget({ ...human, isBot: true }, 1000)).toBe(false);
    expect(isIdleTarget({ ...human, sinceDamage: 1 }, 1000)).toBe(false);
  });
});
