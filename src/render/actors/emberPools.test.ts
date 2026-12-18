import { describe, expect, it } from 'vitest';
import { EMBER_FX } from '../../config/feel/decals';
import { SUPER } from '../../config/tuning';
import { makeTestIsland, makeTestPlayer } from '../../sim/testing';
import type { EmberState, EmberWarnState } from '../../sim/types';
import { createAuraPool } from './aura';
import { createEmberPool, type EmberHooks } from './embers';
import { FakeWorld } from './fakeWorld.testutil';

const hooks = (log: string[] = []): EmberHooks => ({
  playerAt: (id) => (id === 0 ? { x: 4, y: 2, z: 0 } : null),
  trail: () => log.push('trail'),
  arrive: () => log.push('arrive'),
});
const ember = (id: number, over: Partial<EmberState> = {}): EmberState => ({ id, x: id, z: 0, groundY: 1, value: 12, big: false, age: 1, ttl: null, ...over });
const warn = (id: number): EmberWarnState => ({ id, x: 0, z: 0, groundY: 1, t: 1 });
const ground = () => 1;

describe('createEmberPool', () => {
  it('火種の数だけ見え、いなくなったら隠れる。小と大は別に数える', () => {
    const world = new FakeWorld();
    const pool = createEmberPool(world.asWorld(), 'high');
    pool.update([ember(1), ember(2), ember(3, { big: true, value: 50 })], [warn(9)], ground, 1, 0.016, hooks());
    expect(pool.counts()).toMatchObject({ small: 2, big: 1, warns: 1 });
    pool.update([ember(2)], [], ground, 1.1, 0.016, hooks());
    expect(pool.counts()).toMatchObject({ small: 1, big: 0, warns: 0 });
  });

  it('ラウンドをまたいで繰り返しても、メッシュとライトが増えない (プール)', () => {
    const world = new FakeWorld();
    const pool = createEmberPool(world.asWorld(), 'high');
    const round = (n: number): void => {
      const list = Array.from({ length: 14 }, (_, i) => ember(100 * n + i));
      pool.update([...list, ember(100 * n + 50, { big: true, value: 50 })], [warn(n)], ground, n, 0.016, hooks());
      pool.fly({ x: 0, y: 1, z: 0 }, 0, false);
      pool.hideAll();
    };
    round(1);
    const meshes = world.meshes.length;
    const lights = world.lights.length;
    for (let n = 2; n < 12; n++) round(n);
    expect(world.meshes.length).toBe(meshes);
    expect(world.lights.length).toBe(lights);
    expect(pool.counts()).toEqual({ small: 0, big: 0, warns: 0, flights: 0 });
  });

  it('ライトを持つのは大火種だけ。画質「低」では持たない', () => {
    const world = new FakeWorld();
    const pool = createEmberPool(world.asWorld(), 'high');
    pool.update(Array.from({ length: 10 }, (_, i) => ember(i)), [], ground, 1, 0.016, hooks());
    expect(world.lights).toHaveLength(0);
    pool.update([ember(50, { big: true, value: 50 })], [], ground, 1, 0.016, hooks());
    expect(world.lights).toHaveLength(1);
    expect(world.lights[0]?.visible).toBe(true);
    pool.update([], [], ground, 1, 0.016, hooks());
    expect(world.lights[0]?.visible).toBe(false);

    const low = new FakeWorld();
    const lowPool = createEmberPool(low.asWorld(), 'low');
    lowPool.update([ember(50, { big: true, value: 50 })], [], ground, 1, 0.016, hooks());
    expect(low.lights).toHaveLength(0);
  });

  it('吸い込みの軌跡は sec 秒で着いて消え、尾を引く。行き先がいなければ黙って消える', () => {
    const world = new FakeWorld();
    const pool = createEmberPool(world.asWorld(), 'high');
    const log: string[] = [];
    pool.fly({ x: 0, y: 1, z: 0 }, 0, false);
    pool.fly({ x: 0, y: 1, z: 0 }, 2, false);
    expect(pool.counts().flights).toBe(2);
    pool.update([], [], ground, 1, EMBER_FX.flight.sec / 2, hooks(log));
    expect(log).toContain('trail');
    expect(pool.counts().flights).toBe(1);   // 行き先のいない方は消えた
    pool.update([], [], ground, 1, EMBER_FX.flight.sec, hooks(log));
    expect(log.filter((l) => l === 'arrive')).toHaveLength(1);
    expect(pool.counts().flights).toBe(0);
  });

  it('軌跡の数が上限を超えても例外にならず、古いものを使い回す', () => {
    const world = new FakeWorld();
    const pool = createEmberPool(world.asWorld(), 'high');
    const before = world.meshes.length;
    for (let i = 0; i < EMBER_FX.flight.pool * 3; i++) pool.fly({ x: 0, y: 1, z: 0 }, 0, i % 2 === 0);
    expect(pool.counts().flights).toBe(EMBER_FX.flight.pool);
    expect(world.meshes.length).toBe(before);
  });
});

describe('createAuraPool', () => {
  const island = makeTestIsland();
  const at = { x: 0, y: 1, z: 0 };
  const player = (over: Parameters<typeof makeTestPlayer>[0]) => makeTestPlayer({ id: 0, ...over });

  it('灯気の段の本数だけ輪が出る。段が下がると減る', () => {
    const world = new FakeWorld();
    const aura = createAuraPool(world.asWorld());
    const g = () => 1;
    for (const [charge, rings] of [[0, 0], [34, 1], [67, 2], [100, 3], [20, 0]] as const) {
      aura.update(player({ charge }), at, g, 0.5);
      expect(aura.shownCount(0).rings, `charge ${charge}`).toBe(rings);
    }
    void island;
  });

  it('消灯と入水で隠れる', () => {
    const world = new FakeWorld();
    const aura = createAuraPool(world.asWorld());
    aura.update(player({ charge: 100 }), at, () => 1, 0.5);
    expect(aura.shownCount(0).rings).toBe(3);
    aura.update(player({ charge: 100, inWater: true }), at, () => 1, 0.5);
    expect(aura.shownCount(0).rings).toBe(0);
    aura.update(player({ charge: 100 }), at, () => 1, 0.5);
    aura.update(player({ charge: 100, alive: false }), at, () => 1, 0.5);
    expect(aura.shownCount(0).rings).toBe(0);
  });

  it('構え中だけ構えの輪が出て、半径は SUPER.radius まで広がる', () => {
    const world = new FakeWorld();
    const aura = createAuraPool(world.asWorld());
    aura.update(player({ charge: 0, action: 'superWindup', actionT: 0.05 }), at, () => 1, 0.5);
    expect(aura.shownCount(0).windup).toBe(true);
    aura.update(player({ charge: 0, action: 'superWindup', actionT: SUPER.windup }), at, () => 1, 0.5);
    const full = Math.max(...world.meshes.map((m) => Math.abs(m.x)));
    expect(full).toBeGreaterThan(SUPER.radius - 0.5);
    aura.update(player({ charge: 0, action: 'idle' }), at, () => 1, 0.5);
    expect(aura.shownCount(0).windup).toBe(false);
  });

  it('プレイヤーが増減してもメッシュは必要なときだけ作られ、繰り返しても増えない', () => {
    const world = new FakeWorld();
    const aura = createAuraPool(world.asWorld());
    const cycle = (): void => {
      aura.update(player({ charge: 100 }), at, () => 1, 0.5);
      aura.update(player({ charge: 0, action: 'superWindup', actionT: 0.2 }), at, () => 1, 0.5);
      aura.hideAll();
    };
    cycle();
    const n = world.meshes.length;
    for (let i = 0; i < 20; i++) cycle();
    expect(world.meshes.length).toBe(n);
  });
});
