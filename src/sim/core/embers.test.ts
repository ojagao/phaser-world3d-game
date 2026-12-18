// 火種 (改訂9 1-3): 配置の決定性、補充、大火種の予告と出現、水没、取得。
import { describe, expect, it } from 'vitest';
import { CHARGE, EMBER } from '../../config/tuning';
import { makeTestIsland, makeTestRound } from '../testing';
import { tideLevelAt } from '../tideMath';
import type { EmberState, RoundState } from '../types';
import { generateIsland } from '../terrain';
import { createRound, stepRound } from './index';
import { splitValue } from './emberDrops';
import { highestStandable } from './emberPlace';
import { inputs, makeRound, ofType, player, run } from './coreFixtures.test';

const island = makeTestIsland();
const roundOf = (seed: number): RoundState => createRound({ ...makeTestRound().config, seed }, island);

/** 潮とアイテムを止め、全員の灯気を満タンにして (拾えないので) 火種が増減しないようにする。 */
const noEnv = (round: RoundState): RoundState =>
  ({ ...round, nextItemAt: Infinity, tide: { ...round.tide, nextRiseAt: Infinity }, players: round.players.map((p) => ({ ...p, charge: CHARGE.max })) });

const ember = (o: Partial<EmberState> = {}): EmberState =>
  ({ id: 90, x: 0, z: 0, groundY: 4.5, value: 12, big: false, age: 0, ttl: null, ...o });

describe('火種の初期配置', () => {
  it('14 個。開始位置から 3u 以上、互いに 2.5u 以上、潮 0 段の水位 + 0.6u 以上の高さ', () => {
    const s = roundOf(7);
    expect(s.embers).toHaveLength(EMBER.initialCount);
    for (const e of s.embers) {
      expect(e.value).toBe(12);
      expect(e.big).toBe(false);
      expect(e.ttl).toBeNull();
      expect(e.groundY).toBeGreaterThanOrEqual(tideLevelAt(0) + 0.6);
      for (const sp of island.spawns) expect(Math.hypot(e.x - sp.x, e.z - sp.z)).toBeGreaterThanOrEqual(3);
      for (const o of s.embers) if (o !== e) expect(Math.hypot(e.x - o.x, e.z - o.z)).toBeGreaterThanOrEqual(2.5);
      for (const r of island.rocks) expect(Math.hypot(e.x - r.x, e.z - r.z)).toBeGreaterThan(r.r);
    }
  });

  it('乱数の種で決定的。同じ種なら同じ配置、違う種なら違う配置。id は重ならない', () => {
    expect(roundOf(7).embers).toEqual(roundOf(7).embers);
    expect(roundOf(8).embers).not.toEqual(roundOf(7).embers);
    expect(new Set(roundOf(7).embers.map((e) => e.id)).size).toBe(EMBER.initialCount);
    const s = roundOf(7);
    expect(s.nextEntityId).toBeGreaterThan(Math.max(...s.embers.map((e) => e.id)));
  });

  it('ラウンド番号でも配置が変わる。items の乱数 (rng) は火種で動かない', () => {
    const a = createRound({ ...makeTestRound().config, seed: 7, roundIndex: 1 }, island);
    expect(a.embers).not.toEqual(roundOf(7).embers);
    expect(a.rng).toBe(createRound({ ...makeTestRound().config, seed: 7, roundIndex: 1 }, island).rng);
  });
});

describe('補充', () => {
  const empty = (): RoundState => noEnv(makeTestRound({ embers: [], emberRng: 5, nextEmberAt: EMBER.refillInterval }));

  it('8 秒 (EMBER.refillInterval) に 1 個、同時に最大 6 個まで', () => {
    const at = (sec: number) => run(empty(), Math.round(sec * 60));
    expect(at(EMBER.refillInterval - 0.1).state.embers).toHaveLength(0);
    const first = at(EMBER.refillInterval + 0.1);
    expect(first.state.embers).toHaveLength(1);
    expect(ofType(first.events, 'emberSpawn')).toHaveLength(1);
    expect(ofType(first.events, 'emberSpawn')[0]?.big).toBe(false);
    expect(at(EMBER.refillInterval * 3 + 0.1).state.embers).toHaveLength(3);
    const full = at(100).state;
    expect(full.embers).toHaveLength(EMBER.maxSmall);
    expect(at(130).state.embers).toHaveLength(EMBER.maxSmall);
  });

  it('落とした火種 (ttl あり) と大火種は上限の数に入らない', () => {
    const drops = Array.from({ length: 12 }, (_, i) => ember({ id: 100 + i, x: 20, z: i, groundY: 4.5, ttl: 99 }));
    const s = noEnv(makeTestRound({ embers: drops, emberRng: 5, nextEmberAt: 0.01 }));
    expect(run(s, 3).state.embers.filter((e) => e.ttl === null)).toHaveLength(1);
  });

  it('補充の場所は決定的で、水位 + 0.6u 以上の高さ、ほかの火種から 2.5u 以上', () => {
    const a = run(empty(), 300).state.embers;
    expect(run(empty(), 300).state.embers).toEqual(a);
    for (const e of a) {
      expect(e.groundY).toBeGreaterThanOrEqual(tideLevelAt(0) + 0.6);
      for (const o of a) if (o !== e) expect(Math.hypot(e.x - o.x, e.z - o.z)).toBeGreaterThanOrEqual(2.5);
    }
  });
});

describe('大火種', () => {
  const start = (): RoundState => noEnv(makeTestRound({ embers: [], emberRng: 5, nextBigWarnAt: EMBER.bigFirstWarnAt, nextEmberAt: Infinity }));

  it('3 秒で予告 (最初の 1 個は立てる場所で最も高い点)、6 秒で出現、値は EMBER.bigValue (30)', () => {
    const before = run(start(), 179);
    expect(before.state.emberWarns).toHaveLength(0);
    const warn = run(before.state, 2);
    const w = ofType(warn.events, 'emberWarn');
    expect(w).toHaveLength(1);
    const top = highestStandable(island);
    expect([w[0]?.x, w[0]?.z, w[0]?.y]).toEqual([top.x, top.z, top.groundY]);
    expect(warn.state.emberWarns).toHaveLength(1);
    const early = run(warn.state, 170);
    expect(early.state.embers).toHaveLength(0);
    const born = run(early.state, 20);
    const sp = ofType(born.events, 'emberSpawn');
    expect(sp).toHaveLength(1);
    expect(sp[0]).toMatchObject({ big: true, id: w[0]?.id });
    expect(born.state.emberWarns).toHaveLength(0);
    expect(born.state.embers[0]).toMatchObject({ big: true, value: EMBER.bigValue, ttl: null });
  });

  it('以後 20 秒ごと (予告 23 秒、出現 26 秒)。予告水位より 1u 以上高い陸地で、決定的', () => {
    const run2 = () => run(start(), Math.round(23.1 * 60));
    const r = run2();
    const warns = ofType(r.events, 'emberWarn');
    expect(warns).toHaveLength(2);
    const second = warns[1]!;
    expect(second.y).toBeGreaterThanOrEqual(tideLevelAt(0) + 1);
    expect(ofType(run2().events, 'emberWarn')[1]).toEqual(second);
    expect(r.state.nextBigWarnAt).toBeCloseTo(43, 6);
  });

  it('予告水位 (警告中の次の水位) が高ければ、それより 1u 以上高い所に置く', () => {
    const s = { ...start(), bigCount: 1, nextBigWarnAt: 0.01, tide: { ...start().tide, previewLevel: 6 } };
    const w = ofType(run(s, 2).events, 'emberWarn')[0]!;
    expect(w.y).toBeGreaterThanOrEqual(7);
  });

  it('サドンデス中は予告しない。予告中のものも消える', () => {
    const s = start();
    const sd = { ...s, nextBigWarnAt: 0.01, tide: { ...s.tide, suddenDeath: true } };
    const r = run(sd, 10);
    expect(ofType(r.events, 'emberWarn')).toHaveLength(0);
    expect(r.state.nextBigWarnAt).toBe(Infinity);
    const warned = { ...sd, emberWarns: [{ id: 5, x: 0, z: 0, groundY: 8, t: 1 }] };
    expect(run(warned, 1).state.emberWarns).toHaveLength(0);
  });
});

describe('水没と期限', () => {
  it('水没した火種は消える (emberLost)。水位より上のものは残る', () => {
    const s = makeTestRound({ embers: [ember({ id: 1, groundY: 0.5 }), ember({ id: 2, x: 5, groundY: 4.5 })], nextEmberAt: Infinity });
    const r = run(s, 2);
    expect(ofType(r.events, 'emberLost').map((e) => e.id)).toEqual([1]);
    expect(r.state.embers.map((e) => e.id)).toEqual([2]);
  });

  it('落とした火種は 8 秒で消える', () => {
    const s = makeTestRound({ embers: [ember({ x: 20, ttl: EMBER.dropTtl })], nextEmberAt: Infinity });
    expect(run(s, 7 * 60).state.embers).toHaveLength(1);
    expect(run(s, 8 * 60 + 2).state.embers).toHaveLength(0);
  });
});

describe('取得', () => {
  const at = (charge: number, e: Partial<EmberState> = {}, p: Parameters<typeof makeRound>[0] = {}): RoundState =>
    makeRound({ 0: { x: 0, z: 0, charge }, 1: { x: 12, z: 12 }, ...p }, { ids: [0, 1], round: { embers: [ember(e)] } });

  it('小火種は +12、大火種は +50。拾った後の灯気がイベントに入り、統計が増える', () => {
    const r = run(at(0), 1);
    expect(player(r.state, 0).charge).toBe(12);
    expect(player(r.state, 0).stats.embers).toBe(1);
    expect(r.state.embers).toHaveLength(0);
    expect(ofType(r.events, 'emberPickup')[0]).toMatchObject({ id: 90, by: 0, value: 12, big: false, charge: 12 });
    const big = run(at(30, { big: true, value: 50 }), 1);
    expect(player(big.state, 0).charge).toBe(80);
    expect(ofType(big.events, 'emberPickup')[0]).toMatchObject({ big: true, charge: 80 });
  });

  it('灯気は 100 を超えない。満タンの人は拾えない (火種は残る)', () => {
    expect(player(run(at(95), 1).state, 0).charge).toBe(CHARGE.max);
    const full = run(at(100), 5);
    expect(player(full.state, 0).charge).toBe(100);
    expect(full.state.embers).toHaveLength(1);
  });

  it('拾う半径は 1.1u。近い人が先、同じ距離なら id の小さい人', () => {
    expect(run(at(0, { x: 1.2 }), 1).state.embers).toHaveLength(1);
    expect(run(at(0, { x: 1.0 }), 1).state.embers).toHaveLength(0);
    const both = run(at(0, { x: 5 }, { 0: { x: 4.5, z: 0, charge: 0 }, 1: { x: 5.5, z: 0 } }), 1);
    expect(player(both.state, 0).charge).toBe(12);
    expect(player(both.state, 1).charge).toBe(0);
    const nearer = run(at(0, { x: 5 }, { 0: { x: 4.2, z: 0, charge: 0 }, 1: { x: 5.5, z: 0 } }), 1);
    expect(player(nearer.state, 1).charge).toBe(12);
  });

  it('落とした火種は 0.6 秒たつまで拾えない (落とした本人が拾い直さない)', () => {
    const d = { ttl: EMBER.dropTtl, age: 0.1 };
    expect(run(at(0, d), 5).state.embers).toHaveLength(1);
    expect(run(at(0, { ...d, age: 0.7 }), 1).state.embers).toHaveLength(0);
  });

  it('消灯した人 (ヒトダマ) は拾わない', () => {
    const ghost = { x: 0, z: 0, vx: 0, vz: 0, gustCd: 0, assisted: false };
    const s = at(0, {}, { 0: { x: 0, z: 0, alive: false, ghost, charge: 0 } });
    expect(run(s, 5, () => inputs()).state.embers).toHaveLength(1);
  });
});

describe('splitValue', () => {
  it('合計が変わらず、端数は先頭から 1 ずつ', () => {
    expect(splitValue(100, 4)).toEqual([25, 25, 25, 25]);
    expect(splitValue(50, 3)).toEqual([17, 17, 16]);
    expect(splitValue(7, 1)).toEqual([7]);
  });
});

describe('本物の島 (3 種 × 2 つの種)', () => {
  const kinds = ['twin', 'crescent', 'atoll'] as const;

  it('どの島でも初期の火種が 14 個置け、開始位置から 3u 以上離れる', () => {
    for (const kind of kinds) {
      for (const seed of [1, 2]) {
        const isl = generateIsland(kind, seed);
        const s = createRound({ ...makeTestRound().config, seed, islandKind: kind }, isl);
        expect(s.embers.length, `${kind}/${seed}`).toBe(EMBER.initialCount);
        for (const e of s.embers) for (const sp of isl.spawns) expect(Math.hypot(e.x - sp.x, e.z - sp.z)).toBeGreaterThanOrEqual(3);
      }
    }
  }, 30000);

  it('最初の大火種は 6 秒に最も高い点へ出る。同じ種なら状態が完全に一致する (決定的)', () => {
    const isl = generateIsland('twin', 3);
    const play = (): RoundState => {
      let s = createRound({ ...makeTestRound().config, seed: 3, islandKind: 'twin' }, isl);
      for (let i = 0; i < 6.1 * 60; i++) s = stepRound(s, inputs(), 1 / 60).state;
      return s;
    };
    const a = play();
    const big = a.embers.filter((e) => e.big);
    expect(big).toHaveLength(1);
    const top = highestStandable(isl);
    expect([big[0]?.x, big[0]?.z]).toEqual([top.x, top.z]);
    expect(play()).toEqual(a);
  });
});
