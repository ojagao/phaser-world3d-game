import { describe, expect, it } from 'vitest';
import type { EmberState } from '../sim/types';
import { createBotMemory } from './memory';
import { decideBot } from './decide';
import { coneIsland, CTX, makeScene, playerOf, runBots } from './botFixtures.test';
import { createSampler } from './perception';
import { shouldSuper } from './embers';

const island = coneIsland(18);
const ember = (id: number, x: number, z: number, value = 12, big = false): EmberState => ({ id, x, z, groundY: 4, value, big, age: 0, ttl: null });

describe('火種を拾う', () => {
  it('火種あつめの間、敵が遠ければ火種へ向かい、拾って灯気が増える', () => {
    const start = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: -12, z: 12 } }, { embers: [ember(1, 4, 0)], time: 1 });
    const run = runBots(start, { 0: { level: 'normal', style: 'rusher' } }, 120);
    expect(run.intents.get(0)).toContain('ember');
    expect(playerOf(run.state, 0).charge).toBeGreaterThanOrEqual(12);
  });

  it('価値 ÷ (距離 + 2) が最大の火種を選ぶ: 遠い大火種より近い小火種ではなく、点数の高い方', () => {
    const start = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: -12, z: 12 } }, { embers: [ember(1, 3, 0, 12), ember(2, 0, 5, 50, true)], time: 1 });
    const r = decideBot({ ...createBotMemory(0, 'hard', 'rusher', 1), thinkIn: 0 }, start, 1 / 60, CTX);
    expect(r.memory.pendingGoal ?? r.memory.goal).toEqual({ x: 0, z: 5 });
  });

  it('敵が 4u 以内にいるときは火種より敵を優先する (ember にならない)', () => {
    const start = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: 2.5, z: 0 } }, { embers: [ember(1, -4, 0)], time: 1 });
    const run = runBots(start, { 0: { level: 'normal', style: 'rusher' } }, 30);
    expect(run.intents.get(0)).not.toContain('ember');
  });

  it('水位より低い所の火種へは向かわない', () => {
    const low: EmberState = { ...ember(1, 4, 0), groundY: -1 };
    const start = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: -12, z: 12 } }, { embers: [low], time: 1 });
    const run = runBots(start, { 0: { level: 'normal', style: 'rusher' } }, 30);
    expect(run.intents.get(0)).not.toContain('ember');
  });

  it('大火種の予告へは normal / hard が向かい、easy は向かわない', () => {
    const warn = { id: 9, x: 6, z: 0, groundY: 4, t: 0 };
    const mk = () => makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: -12, z: 12 } }, { emberWarns: [warn], time: 1 });
    expect(runBots(mk(), { 0: { level: 'hard', style: 'rusher' } }, 30).intents.get(0)).toContain('ember');
    expect(runBots(mk(), { 0: { level: 'easy', style: 'rusher' } }, 30).intents.get(0)).not.toContain('ember');
  });
});

describe('奥義を出す', () => {
  const sampler = () => createSampler(island);
  const full = { charge: 100 };
  const me = (over = {}) => playerOf(makeScene(island, { 0: { x: 0, z: 0, over: { ...full, ...over } }, 2: { x: 0, z: 0 } }), 0);
  const foeAt = (x: number, z: number) => playerOf(makeScene(island, { 0: { x: 0, z: 0 }, 2: { x, z } }), 2);

  it('灯気が 100 に満たなければ出さない', () => {
    expect(shouldSuper(me({ charge: 99 }), [foeAt(3, 0)], sampler(), 0, 'easy')).toBe(false);
  });
  it('easy は 5u 以内に 1 人で出し、5.5u では出さない', () => {
    expect(shouldSuper(me(), [foeAt(4.5, 0)], sampler(), 0, 'easy')).toBe(true);
    expect(shouldSuper(me(), [foeAt(5.5, 0)], sampler(), 0, 'easy')).toBe(false);
  });
  it('normal は 6u 以内に 1 人で出す', () => {
    expect(shouldSuper(me(), [foeAt(5.8, 0)], sampler(), 0, 'normal')).toBe(true);
    expect(shouldSuper(me(), [foeAt(6.4, 0)], sampler(), 0, 'normal')).toBe(false);
  });
  it('hard は 1 人だけなら出さず、2 人以内 6.5u なら出す', () => {
    expect(shouldSuper(me(), [foeAt(3, 0)], sampler(), 0, 'hard')).toBe(false);
    expect(shouldSuper(me(), [foeAt(3, 0), foeAt(0, 4)], sampler(), 0, 'hard')).toBe(true);
  });
  it('hard は 1 人でも、その人が水際から 4u 以内なら出す', () => {
    // 円錐の島 (半径 18): r ≒ 15.4 が水位 2.7 の縁。縁の手前 1u の相手。
    const edgeFoe = foeAt(14.5, 0);
    expect(shouldSuper({ ...me(), x: 11, z: 0 }, [edgeFoe], sampler(), 2.7, 'hard')).toBe(true);
  });
  it('地上でなく水中、または構え中なら出さない', () => {
    expect(shouldSuper(me({ inWater: true }), [foeAt(3, 0)], sampler(), 0, 'easy')).toBe(false);
    expect(shouldSuper(me({ action: 'superWindup' }), [foeAt(3, 0)], sampler(), 0, 'easy')).toBe(false);
  });
});

describe('奥義を実際に出す (ダッシュ + 爆ぜの同時押し)', () => {
  it('灯気 100 で 3u に敵がいる normal は、奥義を構える', () => {
    const start = makeScene(island, { 0: { x: 0, z: 0, over: { charge: 100 } }, 2: { x: 3, z: 0 } }, { time: 20 });
    const run = runBots(start, { 0: { level: 'normal', style: 'rusher' } }, 60);
    expect(run.events.some((e) => e.type === 'superWindup' && e.id === 0)).toBe(true);
  });
});

describe('相手の構えへの対応', () => {
  const winder = (x: number, z: number) => ({ x, z, over: { action: 'superWindup' as const, actionT: 0.05, charge: 0 } });

  it('easy は避けない', () => {
    const start = makeScene(island, { 0: { x: 0, z: 0 }, 2: winder(5, 0) }, { time: 20 });
    expect(new Set(runBots(start, { 0: { level: 'easy', style: 'rusher' } }, 8).intents.get(0)).has('dodgeSuper')).toBe(false);
  });
  it('normal は半径の外へ逃げる (構えの中心から離れる)', () => {
    const start = makeScene(island, { 0: { x: 0, z: 0 }, 2: winder(5, 0) }, { time: 20 });
    const run = runBots(start, { 0: { level: 'normal', style: 'rusher' } }, 20);
    expect(run.intents.get(0)).toContain('dodgeSuper');
    expect(playerOf(run.state, 0).x).toBeLessThan(0);
  });
  it('hard は 4u 以内ならダッシュで割り込み、遠ければ逃げる', () => {
    const near = makeScene(island, { 0: { x: 0, z: 0, over: { facing: Math.PI / 2 } }, 2: winder(3, 0) }, { time: 20 });
    expect(runBots(near, { 0: { level: 'hard', style: 'rusher' } }, 20).events.some((e) => e.type === 'dashStart' && e.id === 0)).toBe(true);
    const far = makeScene(island, { 0: { x: 0, z: 0 }, 2: winder(6, 0) }, { time: 20 });
    const run = runBots(far, { 0: { level: 'hard', style: 'rusher' } }, 20);
    expect(run.events.some((e) => e.type === 'dashStart' && e.id === 0)).toBe(false);
    expect(playerOf(run.state, 0).x).toBeLessThan(0);
  });
});
