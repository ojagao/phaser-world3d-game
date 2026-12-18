import { describe, expect, it } from 'vitest';
import { coneIsland, CTX, makeScene, playerOf, runBots } from './botFixtures.test';
import { decideBot } from './decide';
import { landSide } from './ghostBot';
import { createBotMemory } from './memory';

const island = coneIsland(18);
const GHOST = { alive: false, ghost: { x: 0, z: 0, vx: 0, vz: 0, gustCd: 0, assisted: false } } as const;

describe('ヒトダマの bot', () => {
  it('マッチの首位 (leaderIds) の生存者を追う', () => {
    const scene = makeScene(island, {
      0: { x: 0, z: 0, over: GHOST }, 1: { x: -8, z: 0 }, 2: { x: 8, z: 0 },
    }, { config: { ...makeScene(island, { 0: { x: 0, z: 0 }, 1: { x: 1, z: 0 } }).config, participants: makeScene(island, { 0: { x: 0, z: 0 }, 1: { x: 0, z: 1 }, 2: { x: 0, z: 2 } }).config.participants, leaderIds: [2] } });
    const run = runBots(scene, { 0: { level: 'normal', style: 'rusher' } }, 60);
    expect(run.memories.get(0)?.targetId).toBe(2);
    expect(playerOf(run.state, 0).x).toBeGreaterThan(1);
  });

  it('首位が生存していなければ、水際に最も近い生存者を追う', () => {
    const base = makeScene(island, { 0: { x: 0, z: 0, over: GHOST }, 1: { x: -4, z: 0 }, 2: { x: 14.6, z: 4 } });
    const scene = { ...base, config: { ...base.config, leaderIds: [3 as const] } };
    const run = runBots(scene, { 0: { level: 'normal', style: 'rusher' } }, 12);
    expect(run.memories.get(0)?.targetId).toBe(2);
  });

  it('相手が水際にいて陸側にいるときに突風を出す', () => {
    const base = makeScene(island, { 0: { x: 12.9, z: 0, over: { ...GHOST, ghost: { x: 12.9, z: 0, vx: 0, vz: 0, gustCd: 0, assisted: false } } }, 1: { x: -10, z: 0 }, 2: { x: 14.5, z: 0 } });
    const scene = { ...base, config: { ...base.config, leaderIds: [2 as const] } };
    const run = runBots(scene, { 0: { level: 'normal', style: 'rusher' } }, 60);
    expect(run.events.some((e) => e.type === 'gust' && e.id === 0)).toBe(true);
  });

  it('突風はクールダウン中と、標的が水際にいないときは出さない', () => {
    const calm = makeScene(island, { 0: { x: 0.5, z: 0, over: GHOST }, 1: { x: -9, z: 0 }, 2: { x: 2, z: 0 } });
    const run = runBots(calm, { 0: { level: 'normal', style: 'rusher' } }, 60);
    expect(run.events.some((e) => e.type === 'gust')).toBe(false);
  });

  it('決定的で、標的がいなければ何もしない', () => {
    const alone = makeScene(island, { 0: { x: 0, z: 0, over: GHOST }, 2: { x: 5, z: 0, over: { alive: false, ghost: { x: 5, z: 0, vx: 0, vz: 0, gustCd: 0, assisted: false } } } });
    const m = createBotMemory(0, 'normal', 'rusher', 5);
    const r = decideBot(m, alone, 1 / 60, CTX);
    expect(r.input).toEqual({ moveX: 0, moveZ: 0, dash: false, burst: false });
    expect(decideBot(m, alone, 1 / 60, CTX)).toEqual(r);
  });

  it('目標点は常に標的から 1.7u 以上離れる (崖に近くても、真上に重なっていても)', () => {
    const scene = makeScene(island, { 0: { x: 0, z: 0 }, 1: { x: 3, z: 4 } });
    const me = playerOf(scene, 0);
    const target = playerOf(scene, 1);
    const edges = [
      { dirX: 0, dirZ: 0, proximity: 0 },
      { dirX: 1, dirZ: 0, proximity: 0.1 },
      { dirX: 1, dirZ: 0, proximity: 0.8 },
      { dirX: 0, dirZ: -1, proximity: 1 },
      { dirX: 0, dirZ: 0, proximity: 0.9 },
    ];
    const selves = [me, { ...me, x: target.x, z: target.z }, { ...me, id: 2 as const, x: target.x + 0.01, z: target.z }];
    for (const self of selves) {
      for (const edge of edges) {
        const goal = landSide(self, target, edge);
        expect(Math.hypot(goal.x - target.x, goal.z - target.z)).toBeGreaterThanOrEqual(1.7);
      }
    }
  });

  it('崖から遠い標的には、自分側の 1.8u の点へ向かう', () => {
    const scene = makeScene(island, { 0: { x: 0, z: 0 }, 1: { x: 4, z: 0 } });
    const goal = landSide(playerOf(scene, 0), playerOf(scene, 1), { dirX: 1, dirZ: 0, proximity: 0 });
    expect(goal.x).toBeCloseTo(2.2, 6);
    expect(goal.z).toBeCloseTo(0, 6);
  });
});
