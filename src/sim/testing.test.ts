import { describe, expect, it } from 'vitest';
import { GRID, ISLAND_SIZE, TERRAIN_HEIGHT } from '../config/world';
import { heightAt, slopeAngleAt } from './heightfield';
import { makeTestIsland, makeTestPlayer, makeTestRound } from './testing';

describe('makeTestIsland', () => {
  it('IslandData の寸法と個数が設計どおり', () => {
    const i = makeTestIsland();
    expect(i.size).toBe(ISLAND_SIZE);
    expect(i.cols).toBe(GRID);
    expect(i.rows).toBe(GRID);
    expect(i.maxHeight).toBe(TERRAIN_HEIGHT);
    expect(i.heights.length).toBe(GRID * GRID);
    expect(i.spawns).toHaveLength(4);
    expect(i.bonfires).toHaveLength(6);
    expect(i.rocks).toHaveLength(6);
    expect(i.reeds).toHaveLength(90);
    expect(i.poles).toHaveLength(4);
    for (const h of i.heights) {
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);
    }
  });

  it('cone は中心が山頂で外へ下がる', () => {
    const i = makeTestIsland({ kind: 'cone', peak01: 0.9 });
    expect(heightAt(i, 0, 0)).toBeCloseTo(0.9 * TERRAIN_HEIGHT, 1);
    expect(heightAt(i, 10, 0)).toBeLessThan(heightAt(i, 5, 0));
    expect(heightAt(i, 22, 0)).toBeCloseTo(0, 5);
    expect(i.summit).toEqual({ x: 0, z: 0 });
  });

  it('ramp は指定の傾斜になる', () => {
    const i = makeTestIsland({ kind: 'ramp', slopeDeg: 30 });
    expect(slopeAngleAt(i, 0, 0)).toBeCloseTo((30 * Math.PI) / 180, 2);
  });

  it('同じ引数から同じ島 (決定的)', () => {
    expect(Array.from(makeTestIsland().heights)).toEqual(Array.from(makeTestIsland().heights));
  });
});

describe('makeTestPlayer / makeTestRound', () => {
  it('makeTestPlayer は上書きできる', () => {
    const p = makeTestPlayer({ id: 2, flame: 40 });
    expect(p.id).toBe(2);
    expect(p.flame).toBe(40);
    expect(p.alive).toBe(true);
    expect(p.ghost).toBeNull();
  });

  it('既定は4人が円錐の島に立つ静的な状態', () => {
    const r = makeTestRound();
    expect(r.players).toHaveLength(4);
    expect(r.phase).toBe('fight');
    expect(r.tide.stage).toBe(0);
    expect(r.tide.level).toBeCloseTo(0.16 * 9, 10);
    expect(r.tide.previewLevel).toBeNull();
    expect(r.bonfires).toHaveLength(6);
    expect(r.config.participants.map((x) => x.id)).toEqual([0, 1, 2, 3]);
    for (const p of r.players) {
      expect(p.y).toBeCloseTo(heightAt(r.island, p.x, p.z), 6);
      expect(p.grounded).toBe(true);
    }
  });

  it('ids: [0, 2] なら参加者は2人で、spawns も id に対応する', () => {
    const r = makeTestRound({}, { ids: [0, 2] });
    expect(r.players.map((p) => p.id)).toEqual([0, 2]);
    expect(r.config.participants.map((x) => x.id)).toEqual([0, 2]);
    expect(r.players[1]?.x).toBe(r.island.spawns[2]?.x);
  });

  it('overrides が反映される', () => {
    const r = makeTestRound({ tick: 120, time: 2 });
    expect(r.tick).toBe(120);
    expect(r.time).toBe(2);
  });
});
