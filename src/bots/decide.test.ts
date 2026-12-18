import { describe, expect, it } from 'vitest';
import { DEFAULT_MODS } from '../config/tuning';
import { tideLevelAt } from '../sim/tideMath';
import { decideBot } from './decide';
import { createBotMemory } from './memory';
import { coneIsland, CTX, makeScene, playerOf, runBots } from './botFixtures.test';

const HARD = { level: 'hard', style: 'rusher' } as const;
const NORMAL = { level: 'normal', style: 'rusher' } as const;

describe('水から出る', () => {
  it('水中に置くと最寄りの陸へ向かい、水切りを使う', () => {
    const island = coneIsland(18);
    // 乾いた縁は r ≒ 15.4。r = 17 は水中。
    const start = makeScene(island, { 0: { x: 17, z: 0, over: { inWater: true, waterSkipReady: true } }, 2: { x: -8, z: 0 } });
    const run = runBots(start, { 0: HARD }, 100);
    const me = playerOf(run.state, 0);
    expect(run.events.some((e) => e.type === 'waterSkip' && e.id === 0)).toBe(true);
    expect(Math.hypot(me.x, me.z)).toBeLessThan(15.4);
    expect(me.inWater).toBe(false);
  });
});

describe('潮の警告', () => {
  it('次の水位 (tide.previewLevel) より低い所にいると高い方へ動く', () => {
    const island = coneIsland(18);
    const preview = tideLevelAt(2);
    const tide = { ...makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: 0, z: 0 } }).tide, stage: 1, level: tideLevelAt(1), warning: true, previewLevel: preview, nextRiseAt: 3 };
    // 高さ 3.5 (r ≒ 10.2)。現在の水位 2.7 より上だが、次の水位 3.96 + 余裕 より下。
    const r = 18 * (1 - 3.5 / 8.1);
    const start = makeScene(island, { 0: { x: r, z: 0 }, 2: { x: -12, z: 12, over: { flame: 100 } } }, { tide, time: 0 });
    const run = runBots(start, { 0: HARD }, 150);
    const me = playerOf(run.state, 0);
    expect(me.y).toBeGreaterThan(preview + 0.5);
    expect(run.intents.get(0)).toContain('retreat');
  });
});

describe('退避', () => {
  it('より安全な地点が無い小さな足場 (半径3u の円錐の頂上) では、敵が近くても退避を選ばない', () => {
    const island = coneIsland(3);
    const start = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: 1.8, z: 0, over: { flame: 60 } } });
    const run = runBots(start, { 0: HARD, 2: { level: 'hard', style: 'rusher' } }, 90);
    const intents = new Set(run.intents.get(0));
    expect(intents.has('retreat')).toBe(false);
    expect([...intents].some((i) => ['attack', 'preempt', 'evade', 'position'].includes(i))).toBe(true);
  });

  it('水際で敵が近くても、サドンデス中は退避を選ばない', () => {
    const island = coneIsland(18);
    const base = makeScene(island, { 0: { x: 14.8, z: 0 }, 2: { x: 13, z: 1.5 } });
    const tide = { ...base.tide, suddenDeath: true, nextRiseAt: Infinity, previewLevel: null, level: 1.44 };
    const run = runBots({ ...base, tide }, { 0: HARD }, 60);
    expect(new Set(run.intents.get(0)).has('retreat')).toBe(false);
  });

  it('警告中に低い所にいて、安全な地点があれば退避する (対照)', () => {
    const island = coneIsland(18);
    const base = makeScene(island, { 0: { x: 13.5, z: 0 }, 2: { x: -10, z: 10 } });
    const tide = { ...base.tide, stage: 1, level: tideLevelAt(1), warning: true, previewLevel: tideLevelAt(2), nextRiseAt: 3 };
    const run = runBots({ ...base, tide }, { 0: HARD }, 40);
    expect(run.intents.get(0)).toContain('retreat');
  });
});

describe('攻撃', () => {
  it('水際の敵に対し、陸側へ回り込んでから水の方向へダッシュする', () => {
    const island = coneIsland(18);
    // 乾いた縁 r ≒ 15.4。敵は縁の手前 (r ≒ 14.4) にいて、bot は敵の横 (同じ半径) から始める。
    const start = makeScene(island, { 0: { x: 14.2, z: 4.5 }, 2: { x: 14.4, z: 0, over: { flame: 35 } } });
    const run = runBots(start, { 0: { level: 'hard', style: 'rusher' } }, 240);
    const dash = run.events.find((e) => e.type === 'dashStart' && e.id === 0);
    expect(dash).toBeDefined();
    if (dash?.type !== 'dashStart') return;
    const foe = playerOf(start, 2);
    // 敵 → 水際 (外向き) の向きと、ダッシュ方向の内積が正。
    const out = { x: foe.x / Math.hypot(foe.x, foe.z), z: foe.z / Math.hypot(foe.x, foe.z) };
    expect(dash.dirX * out.x + dash.dirZ * out.z).toBeGreaterThan(0);
  });
});

describe('回復とアイテム', () => {
  it('火力が低く安全なとき、かがり火へ向かう', () => {
    const island = { ...coneIsland(18), bonfires: [{ x: 6, z: 0 }] };
    const start = makeScene(island, { 0: { x: 0, z: 0, over: { flame: 25 } }, 2: { x: -12, z: 12 } });
    const run = runBots(start, { 0: NORMAL }, 120);
    const me = playerOf(run.state, 0);
    expect(Math.hypot(me.x - 6, me.z)).toBeLessThan(3);
    expect(run.intents.get(0)).toContain('heal');
  });

  it('6u 以内のアイテムを取りに行く', () => {
    const island = coneIsland(18);
    const start = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: -12, z: 12 } }, {
      items: [{ id: 1, kind: 'oil', x: 4, z: 0, groundY: 7, age: 0 }],
    });
    const run = runBots(start, { 0: NORMAL }, 100);
    expect(run.events.some((e) => e.type === 'itemPickup' && e.by === 0)).toBe(true);
  });
});

describe('標的', () => {
  const island = coneIsland(18);

  it('ひとり旅 (singleHunter): 自分より人間に近い CPU がいるとき、人間以外を標的に選ぶ', () => {
    // id0 = 人間 (本来はいちばんの標的)。id1 = 人間に近い CPU。id2 = 自分。id3 = 別の CPU。
    const places = {
      0: { x: 0, z: 0, over: { flame: 50 } },
      1: { x: 2, z: 0 },
      2: { x: 8, z: 0 },
      3: { x: 8, z: 9, over: { flame: 50 } },
    } as const;
    const solo = { ...CTX, humanTargetMul: 0.8, singleHunter: true };
    const scene = makeScene(island, places, {}, [0]);
    const withHunter = runBots(scene, { 2: NORMAL }, 20, { ctx: solo });
    const free = runBots(scene, { 2: NORMAL }, 20, { ctx: { ...CTX } });
    expect(withHunter.memories.get(2)?.targetId).not.toBe(0);
    expect(free.memories.get(2)?.targetId).toBe(0);
  });

  it('参加者が id 0 と 2 だけのラウンドでも、正しい相手を標的にする', () => {
    const scene = makeScene(island, { 0: { x: -5, z: 0 }, 2: { x: 5, z: 0, over: { flame: 20 } } });
    const a = runBots(scene, { 0: NORMAL }, 12);
    expect(a.memories.get(0)?.targetId).toBe(2);
    const b = runBots(scene, { 2: NORMAL }, 12);
    expect(b.memories.get(2)?.targetId).toBe(0);
  });

  it('チームメイトは標的にしない', () => {
    const scene = makeScene(island, { 0: { x: -5, z: 0 }, 1: { x: 2, z: 0, over: { team: 0, flame: 10 } }, 2: { x: 6, z: 0, over: { team: 2 } } });
    const run = runBots(scene, { 0: NORMAL }, 12);
    expect(run.memories.get(0)?.targetId).toBe(2);
  });
});

describe('決定性と純粋さ', () => {
  it('同じ記憶と状態から同じ入力が出る', () => {
    const scene = makeScene(coneIsland(18), { 0: { x: -3, z: 0 }, 1: { x: 3, z: 0 }, 2: { x: 0, z: 5 }, 3: { x: 0, z: -5 } });
    const m = createBotMemory(0, 'normal', 'camper', 77);
    const a = decideBot(m, scene, 1 / 60, CTX);
    const b = decideBot(m, scene, 1 / 60, CTX);
    expect(a).toEqual(b);
    const r1 = runBots(scene, { 0: NORMAL, 1: HARD }, 90);
    const r2 = runBots(scene, { 0: NORMAL, 1: HARD }, 90);
    expect(r1.state).toEqual(r2.state);
  });

  it('sim の状態を書き換えない (凍結した状態で例外が出ない)', () => {
    const scene = makeScene(coneIsland(18), { 0: { x: -3, z: 0 }, 1: { x: 3, z: 0, over: { action: 'dash', dashDirX: -1, dashDirZ: 0 } } });
    const frozen = Object.freeze({ ...scene, players: Object.freeze(scene.players.map((p) => Object.freeze({ ...p, mods: Object.freeze({ ...DEFAULT_MODS }) }))) });
    const m = Object.freeze(createBotMemory(0, 'hard', 'rusher', 3));
    expect(() => decideBot(m, frozen, 1 / 60, CTX)).not.toThrow();
  });

  it('記憶にいない席 (参加していない id) では何もしない', () => {
    const scene = makeScene(coneIsland(18), { 0: { x: 0, z: 0 }, 2: { x: 4, z: 0 } });
    const r = decideBot(createBotMemory(1, 'normal', 'rusher', 1), scene, 1 / 60, CTX);
    expect(r.input).toEqual({ moveX: 0, moveZ: 0, dash: false, burst: false });
  });
});
