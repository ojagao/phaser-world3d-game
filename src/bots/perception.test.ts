import { describe, expect, it } from 'vitest';
import { tideLevelAt } from '../sim/tideMath';
import { coneIsland, makeScene, playerOf } from './botFixtures.test';
import { createSampler, dangerLevel, edgeOf, enemiesOf, facingError, probe, retreatMargin, upcomingLevel, wetDistance } from './perception';

const island = coneIsland(18);

describe('標本器', () => {
  it('上限を超えたら高さを読まず、直前の値を返す', () => {
    const s = createSampler(island, 3);
    const first = s.height(0, 0);
    s.height(1, 0);
    s.height(2, 0);
    expect(s.used).toBe(3);
    expect(s.height(15, 0)).toBe(s.last);
    expect(s.used).toBe(3);
    expect(first).toBeGreaterThan(7);
  });

  it('probe: 方向 × 半径の標本と中心を読む (中心なしなら NaN)', () => {
    const s = createSampler(island);
    const p = probe(s, 0, 0, [2, 4]);
    expect(p.samples).toHaveLength(16);
    expect(s.used).toBe(17);
    expect(Number.isNaN(probe(createSampler(island), 0, 0, [2], undefined, false).h)).toBe(true);
  });
});

describe('水際の推定', () => {
  it('縁の近くでは水の向き (外向き) と近さを返す', () => {
    const level = 1.44;
    const s = createSampler(island);
    const p = probe(s, 14.5, 0, [3]);
    const e = edgeOf(p, level);
    expect(e.dirX).toBeGreaterThan(0.9);
    expect(e.proximity).toBeGreaterThan(0.5);
    expect(wetDistance(p, 14.5, 0, level)).toBeLessThanOrEqual(3.2);
  });

  it('島の中心 (水が遠い) では水際なし。四方が水の小さな足場でも向きなし', () => {
    expect(edgeOf(probe(createSampler(island), 0, 0, [3]), 1.44).proximity).toBe(0);
    const tiny = coneIsland(3);
    expect(edgeOf(probe(createSampler(tiny), 0, 0, [4]), 1.44).proximity).toBe(0);
  });
});

describe('敵と水位の問い合わせ', () => {
  it('enemiesOf: 生存していてチームメイトでない相手だけ (添字ではなく id)', () => {
    const scene = makeScene(island, {
      0: { x: 0, z: 0 }, 2: { x: 3, z: 0 }, 3: { x: -3, z: 0, over: { alive: false } },
    });
    expect(enemiesOf(scene, playerOf(scene, 0)).map((p) => p.id)).toEqual([2]);
    const team = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: 3, z: 0, over: { team: 0 } } });
    expect(enemiesOf(team, playerOf(team, 0))).toEqual([]);
  });

  it('upcomingLevel / dangerLevel: 警告中と6秒以内は次の水位、それより先とサドンデスは無し', () => {
    const base = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: 3, z: 0 } });
    expect(upcomingLevel(base)).toBeNull();
    const soon = { ...base, time: 5, tide: { ...base.tide, nextRiseAt: 10 } };
    expect(upcomingLevel(soon)).toBe(tideLevelAt(1));
    expect(dangerLevel(soon)).toBe(tideLevelAt(1));
    const preview = { ...base, tide: { ...base.tide, warning: true, previewLevel: 7 } };
    expect(upcomingLevel(preview)).toBe(7);
    const sudden = { ...base, time: 50, tide: { ...base.tide, suddenDeath: true, nextRiseAt: Infinity } };
    expect(upcomingLevel(sudden)).toBeNull();
    expect(dangerLevel(sudden)).toBe(base.tide.level);
  });

  it('retreatMargin: その水位より上の陸地が30u² 未満なら小さい余裕', () => {
    const base = makeScene(island, { 0: { x: 0, z: 0 }, 2: { x: 3, z: 0 } });
    expect(retreatMargin(base, 1.44)).toBe(0.6);
    expect(retreatMargin(base, 7.9)).toBe(0.15);
  });

  it('facingError: 正面なら 0、真後ろなら π', () => {
    const scene = makeScene(island, { 0: { x: 0, z: 0, over: { facing: -Math.PI / 2 } }, 2: { x: 4, z: 0 } });
    const me = playerOf(scene, 0);
    expect(facingError(me, { x: 4, z: 0 })).toBeCloseTo(0, 5);
    expect(facingError(me, { x: -4, z: 0 })).toBeCloseTo(Math.PI, 5);
  });
});
