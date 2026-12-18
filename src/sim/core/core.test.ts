import { describe, expect, it } from 'vitest';
import { TIDE } from '../../config/tuning';
import { TERRAIN_HEIGHT } from '../../config/world';
import { hash2 } from '../../shared/rng';
import { heightAt } from '../heightfield';
import { getPlayer } from '../players';
import { makeTestIsland, makeTestPlayer, makeTestRound } from '../testing';
import type { PlayerId, PlayerInput, RoundConfig, RoundState } from '../types';
import { inputs, makeRound, ofType, player, run } from './coreFixtures.test';
import {
  aliveTeams, createRound, footingY, isInWater, knockbackMultiplier, landAreaAbove, NEUTRAL_INPUT, stepRound,
} from './index';
import { DEFAULT_MODS } from '../../config/tuning';

function config(ids: readonly PlayerId[]): RoundConfig {
  const base = makeTestRound({}, { ids }).config;
  return { ...base, seed: 42 };
}

function scripted(i: number): PlayerInput[] {
  const pick = (id: number): PlayerInput => {
    const a = hash2(7, i >> 3, id);
    return {
      moveX: Math.cos(a * 6.28), moveZ: Math.sin(a * 6.28),
      dash: hash2(9, i, id) < 0.06, burst: hash2(11, i >> 2, id) < 0.25,
    };
  };
  return [pick(0), pick(1), pick(2), pick(3)];
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value)) return value;
  for (const v of Object.values(value as object)) deepFreeze(v);
  return Object.freeze(value);
}

describe('createRound', () => {
  it('参加者だけを id の昇順で、spawns[id] に置く', () => {
    const island = makeTestIsland({ kind: 'cone' });
    const s = createRound(config([2, 0]), island);
    expect(s.players.map((p) => p.id)).toEqual([0, 2]);
    expect(player(s, 2).x).toBe(island.spawns[2]?.x);
    expect(player(s, 2).z).toBe(island.spawns[2]?.z);
    expect(player(s, 0).y).toBeCloseTo(heightAt(island, player(s, 0).x, player(s, 0).z), 9);
  });

  it('初期状態: 火力100、潮0段、かがり火6基が点灯、最初のアイテムは3秒', () => {
    const s = createRound(config([0, 1, 2, 3]), makeTestIsland());
    expect(s.tick).toBe(0);
    expect(s.phase).toBe('fight');
    expect(s.players.every((p) => p.flame === 100 && p.alive && p.ghost === null && p.grounded)).toBe(true);
    expect(s.tide.stage).toBe(0);
    expect(s.tide.level).toBeCloseTo(TIDE.levels[0]! * TERRAIN_HEIGHT, 9);
    expect(s.tide.nextRiseAt).toBe(TIDE.firstRise);
    expect(s.tide.previewLevel).toBeNull();
    expect(s.bonfires).toHaveLength(6);
    expect(s.bonfires.every((b) => b.lit)).toBe(true);
    expect(s.nextItemAt).toBe(3);
    expect(s.nextMeteorAt).toBe(Infinity);
    expect(s.ranking).toEqual([]);
  });

  it('流星の夜だけ流星の予定が入る (最初は8秒)', () => {
    const s = createRound({ ...config([0, 1]), whim: 'meteor' }, makeTestIsland());
    expect(s.nextMeteorAt).toBe(8);
  });

  it('参加者の team と mods を引き継ぐ', () => {
    const cfg = config([0, 1]);
    const participants = cfg.participants.map((p) => ({ ...p, team: 3 as const, mods: { ...DEFAULT_MODS, moveSpeedMul: 1.2 } }));
    const s = createRound({ ...cfg, participants }, makeTestIsland());
    expect(s.players.every((p) => p.team === 3 && p.mods.moveSpeedMul === 1.2)).toBe(true);
  });
});

describe('stepRound の性質', () => {
  it('同じ初期状態と入力列からは、同じ状態列とイベント列になる', () => {
    const a = run(createRound(config([0, 1, 2, 3]), makeTestIsland()), 900, scripted);
    const b = run(createRound(config([0, 1, 2, 3]), makeTestIsland()), 900, scripted);
    expect(JSON.stringify(b.events)).toBe(JSON.stringify(a.events));
    expect(JSON.stringify(b.state.players)).toBe(JSON.stringify(a.state.players));
    expect(a.events.length).toBeGreaterThan(5);
  });

  it('引数を書き換えない (凍結した状態と入力で例外にならず、元の値も変わらない)', () => {
    const s0 = createRound(config([0, 1, 2, 3]), makeTestIsland());
    const before = JSON.stringify(s0.players);
    const frozen = deepFreeze(JSON.parse(JSON.stringify({ ...s0, island: undefined })) as RoundState);
    const withIsland: RoundState = { ...frozen, island: s0.island };
    const ins = deepFreeze(scripted(0));
    expect(() => stepRound(withIsland, ins, 1 / 60)).not.toThrow();
    let s = s0;
    for (let i = 0; i < 300; i++) s = stepRound(deepFreeze(s) as RoundState, deepFreeze(scripted(i)), 1 / 60).state;
    expect(JSON.stringify(s0.players)).toBe(before);
  });

  it('tick と time を進める', () => {
    const s = run(createRound(config([0, 1]), makeTestIsland()), 120).state;
    expect(s.tick).toBe(120);
    expect(s.time).toBeCloseTo(2, 9);
  });

  it('1P と 3P だけの2人版でも1ステップが正しく進む (添字で引かない)', () => {
    const s0 = makeRound({ 0: { x: -2, z: 0 }, 2: { x: 2, z: 5 } }, { ids: [0, 2] });
    const r = run(s0, 30, () => inputs({ 2: { moveX: -1 }, 0: { moveX: 1 } }));
    expect(r.state.players).toHaveLength(2);
    expect(player(r.state, 2).vx).toBeLessThan(0);
    expect(player(r.state, 0).x).toBeGreaterThan(-2);
    expect(getPlayer(r.state, 1)).toBeNull();
  });

  it('1ステップの処理時間が平均0.2ms以下 (4人)', () => {
    let s = createRound(config([0, 1, 2, 3]), makeTestIsland());
    s = run(s, 300, scripted).state;
    const t0 = performance.now();
    const n = 1500;
    for (let i = 0; i < n; i++) s = stepRound(s, scripted(i + 300), 1 / 60).state;
    const avg = (performance.now() - t0) / n;
    expect(avg).toBeLessThan(0.2);
  });

  it('何も操作しなくても110秒以内に必ず決着する (サドンデス)', () => {
    let s = createRound(config([0, 1, 2, 3]), makeTestIsland());
    let steps = 0;
    while (s.phase === 'fight' && steps < 110 * 60) {
      s = stepRound(s, inputs(), 1 / 60).state;
      steps++;
    }
    expect(s.phase).toBe('ended');
    expect(s.endedAt).not.toBeNull();
    expect(s.endedAt ?? 999).toBeLessThanOrEqual(110);
  });
});

describe('公開ヘルパー', () => {
  const island = makeTestIsland({ kind: 'cone', peak01: 0.9 });

  it('NEUTRAL_INPUT は何も押していない', () => {
    expect(NEUTRAL_INPUT).toEqual({ moveX: 0, moveZ: 0, dash: false, burst: false });
  });

  it('knockbackMultiplier: 火力100で1、火力5で2.14、mods の被吹き飛び倍率を掛ける', () => {
    expect(knockbackMultiplier(100, DEFAULT_MODS)).toBeCloseTo(1, 9);
    expect(knockbackMultiplier(5, DEFAULT_MODS)).toBeCloseTo(2.14, 9);
    expect(knockbackMultiplier(5, DEFAULT_MODS) / knockbackMultiplier(100, DEFAULT_MODS)).toBeCloseTo(2.14, 9);
    expect(knockbackMultiplier(100, { ...DEFAULT_MODS, knockbackTakenMul: 0.5 })).toBeCloseTo(0.5, 9);
  });

  it('isInWater は地面が水位 − 0.25 より低いとき', () => {
    const level = 4;
    const gz = heightAt(island, 0, 0);
    expect(gz).toBeGreaterThan(level);
    expect(isInWater(island, 0, 0, level)).toBe(false);
    expect(isInWater(island, 17.9, 0, level)).toBe(true);
    // 境界: 地面高 = 水位 − 0.25 ちょうどは水中ではない
    expect(isInWater(island, 0, 0, gz + 0.25)).toBe(false);
    expect(isInWater(island, 0, 0, gz + 0.26)).toBe(true);
  });

  it('footingY は max(地面, 水位 − 0.45)', () => {
    expect(footingY(island, 0, 0, 3)).toBeCloseTo(heightAt(island, 0, 0), 9);
    expect(footingY(island, 17.9, 0, 3)).toBeCloseTo(3 - 0.45, 9);
  });

  it('landAreaAbove は水位より上の陸地の面積 (円錐なら πr² に近い)', () => {
    const level = 3;
    const r = 18 * (1 - level / (0.9 * TERRAIN_HEIGHT));
    expect(landAreaAbove(island, level)).toBeGreaterThan(Math.PI * r * r * 0.9);
    expect(landAreaAbove(island, level)).toBeLessThan(Math.PI * r * r * 1.1);
    expect(landAreaAbove(island, 100)).toBe(0);
  });

  it('aliveTeams は生存者のチームを重複なく昇順で返す', () => {
    const s = makeTestRound({ players: [
      makeTestPlayer({ id: 0, team: 2 }), makeTestPlayer({ id: 1, team: 2 }),
      makeTestPlayer({ id: 2, team: 1, alive: false }), makeTestPlayer({ id: 3, team: 0 }),
    ] });
    expect(aliveTeams(s)).toEqual([0, 2]);
  });
});

describe('潮の気まぐれなし、島の上で何もしない場合', () => {
  it('開始直後の10秒間はイベントが出ない (アイテムを除く)', () => {
    const r = run(createRound(config([0, 1]), makeTestIsland()), 9 * 60);
    expect(ofType(r.events, 'tideRise')).toHaveLength(0);
    expect(ofType(r.events, 'extinguish')).toHaveLength(0);
  });
});
