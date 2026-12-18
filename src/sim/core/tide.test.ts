import { describe, expect, it } from 'vitest';
import { TIDE } from '../../config/tuning';
import { TERRAIN_HEIGHT } from '../../config/world';
import { tideLevelAt } from '../tideMath';
import { inputs, makeRound, ofType, run } from './coreFixtures.test';
import { stepRound } from './index';

/** 全員が死なない高い島 (peak01 = 1 でも水位が上がり切ると沈むので、プレイヤーを無敵にはせず短時間だけ見る)。 */
function highRound(round: Parameters<typeof makeRound>[1] = {}) {
  return makeRound({ 0: { x: 0, z: 0 }, 1: { x: 3, z: 0 } }, { ids: [0, 1], peak01: 1, ...round });
}

function at(seconds: number): number {
  return Math.round(seconds * 60);
}

describe('潮', () => {
  it('16秒に上昇を始め、警告は12秒から。警告開始の tick で previewLevel が次の水位になる', () => {
    const s0 = highRound();
    const a = run(s0, at(12) - 1);
    expect(a.state.tide.warning).toBe(false);
    expect(a.state.tide.previewLevel).toBeNull();
    const b = run(a.state, 1);
    expect(b.state.tide.warning).toBe(true);
    expect(b.state.tide.previewLevel).toBeCloseTo(tideLevelAt(1), 9);
    const warn = ofType(b.events, 'tideWarning');
    expect(warn).toHaveLength(1);
    expect(warn[0]?.stage).toBe(1);
    expect(warn[0]?.toLevel).toBeCloseTo(tideLevelAt(1), 9);
  });

  it('上昇は16秒に始まり、2.5秒かけて上がり、完了の tick で previewLevel が null に戻る', () => {
    const s0 = highRound();
    const pre = run(s0, at(16) - 1);
    expect(pre.state.tide.riseT).toBe(-1);
    const start = run(pre.state, 1);
    expect(start.state.tide.riseT).toBeGreaterThanOrEqual(0);
    expect(start.state.tide.warning).toBe(false);
    expect(start.state.tide.previewLevel).toBeCloseTo(tideLevelAt(1), 9);
    expect(ofType(start.events, 'tideRise')[0]?.stage).toBe(1);
    const mid = run(start.state, at(1.25));
    expect(mid.state.tide.level).toBeGreaterThan(tideLevelAt(0));
    expect(mid.state.tide.level).toBeLessThan(tideLevelAt(1));
    expect(mid.state.tide.previewLevel).not.toBeNull();
    const done = run(start.state, at(2.5));
    expect(done.state.tide.stage).toBe(1);
    expect(done.state.tide.level).toBeCloseTo(tideLevelAt(1), 9);
    expect(done.state.tide.previewLevel).toBeNull();
    expect(done.state.tide.riseT).toBe(-1);
    // 完了ちょうどの tick 前は null ではない
    const almost = run(start.state, at(2.5) - 2);
    expect(almost.state.tide.previewLevel).not.toBeNull();
  });

  it('16秒間隔で5段まで上がり、その後6秒でサドンデスになる', () => {
    let s = highRound();
    const rises: number[] = [];
    let sudden = -1;
    for (let i = 0; i < at(95); i++) {
      const r = stepRound(s, inputs(), 1 / 60);
      s = r.state;
      for (const e of r.events) {
        if (e.type === 'tideRise') rises.push(r.state.time);
        if (e.type === 'suddenDeath') sudden = r.state.time;
      }
    }
    expect(rises).toHaveLength(5);
    expect(rises[0]).toBeCloseTo(16, 1);
    expect(rises[1]! - rises[0]!).toBeCloseTo(16, 1);
    expect(rises[4]! - rises[3]!).toBeCloseTo(16, 1);
    expect(s.tide.stage).toBe(5);
    expect(sudden - rises[4]!).toBeCloseTo(2.5 + 6, 1);
    expect(s.tide.suddenDeath).toBe(true);
    expect(s.tide.nextRiseAt).toBe(Infinity);
  });

  it('tideInterval: 13 (大潮) でも間隔が13秒になる', () => {
    let s = highRound();
    s = { ...s, config: { ...s.config, tideInterval: 13 } };
    const rises: number[] = [];
    for (let i = 0; i < at(60); i++) {
      const r = stepRound(s, inputs(), 1 / 60);
      s = r.state;
      for (const e of r.events) if (e.type === 'tideRise') rises.push(r.state.time);
    }
    expect(rises[0]).toBeCloseTo(16, 1);
    expect(rises[1]! - rises[0]!).toBeCloseTo(13, 1);
    expect(rises[2]! - rises[1]!).toBeCloseTo(13, 1);
  });

  it('サドンデスは毎秒0.27u で上がり、上限は最大高の1.12倍', () => {
    const level = tideLevelAt(5);
    const s0 = highRound();
    const sd = { ...s0, tide: { ...s0.tide, stage: 5, level, fromLevel: level, toLevel: level, nextRiseAt: Infinity, suddenDeath: true, suddenDeathAt: 0 } };
    const one = run(sd, 60).state;
    expect(one.tide.level - level).toBeCloseTo(0.27, 2);
    const capped = run({ ...sd, tide: { ...sd.tide, level: 10 } }, 120).state;
    expect(capped.tide.level).toBeCloseTo(TIDE.suddenMaxFactor * TERRAIN_HEIGHT, 6);
  });

  it('サドンデスの開始で suddenDeath イベントが1回出る', () => {
    const level = tideLevelAt(5);
    const s0 = highRound();
    const at5 = { ...s0, time: 0, tide: { ...s0.tide, stage: 5, level, fromLevel: level, toLevel: level, nextRiseAt: Infinity, suddenDeathAt: 0.5 } };
    const r = run(at5, 120);
    expect(ofType(r.events, 'suddenDeath')).toHaveLength(1);
    expect(r.state.tide.suddenDeath).toBe(true);
  });

  it('かがり火は水没で消えて bonfireOut が出る。消えたかがり火は戻らない', () => {
    const s0 = highRound();
    const b0 = s0.bonfires[0]!;
    const lowered = { ...s0, bonfires: s0.bonfires.map((b, i) => (i === 0 ? { ...b, groundY: 1.0 } : b)) };
    expect(b0.lit).toBe(true);
    const r = run(lowered, 2);
    expect(ofType(r.events, 'bonfireOut')).toHaveLength(1);
    expect(r.state.bonfires[0]?.lit).toBe(false);
    expect(r.state.bonfires[1]?.lit).toBe(true);
    const again = run(r.state, 5);
    expect(ofType(again.events, 'bonfireOut')).toHaveLength(0);
  });
});
