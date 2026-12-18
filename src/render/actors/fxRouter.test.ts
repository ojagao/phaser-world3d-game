import { describe, expect, it } from 'vitest';
import { AURA, DECALS, EMBER_FX, FLASHES } from '../../config/feel/decals';
import { EMIT_COUNTS } from '../../config/feel/particles';
import { PLAYER_COLORS } from '../../config/palette';
import type { SimEvent } from '../../sim/types';
import { advanceCadence, FX_EVENT_TYPES, planFx, type FxCommand, type FxContext } from './fxRouter';

const ctx: FxContext = { colorOf: (id) => PLAYER_COLORS[id] ?? 0xffffff, groundAt: () => 2, waterLevel: 1.5, posOf: (id) => (id === 0 ? { x: 5, y: 6, z: 7 } : null) };
const plan = (e: SimEvent): readonly FxCommand[] => planFx(e, ctx);
const emits = (cmds: readonly FxCommand[], emitter: string) => cmds.filter((c) => (c.kind === 'emit' || c.kind === 'emitRing') && c.emitter === emitter);

/** すべての SimEvent の種類のサンプル。型に新しい種類が増えたらここが型エラーになる。 */
const SAMPLES: { readonly [K in SimEvent['type']]: Extract<SimEvent, { type: K }> } = {
  dashStart: { type: 'dashStart', id: 0, x: 1, y: 2, z: 3, dirX: 1, dirZ: 0, firework: false },
  waterSkip: { type: 'waterSkip', id: 0, x: 1, z: 3, dirX: 1, dirZ: 0 },
  dashHit: { type: 'dashHit', attacker: 1, victim: 2, x: 1, y: 2, z: 3, dirX: 1, dirZ: 0, power: 0.5 },
  clash: { type: 'clash', a: 0, b: 1, x: 1, y: 2, z: 3 },
  burst: { type: 'burst', id: 2, x: 1, y: 2, z: 3, radius: 3.5 },
  burstHit: { type: 'burstHit', attacker: 0, victim: 1, x: 1, y: 2, z: 3, power: 0.5 },
  land: { type: 'land', id: 0, x: 1, y: 2, z: 3, speed: 5 },
  splash: { type: 'splash', id: 0, x: 1, z: 3, waterY: 1.5 },
  recover: { type: 'recover', id: 0, x: 1, z: 3 },
  extinguish: { type: 'extinguish', id: 0, x: 1, z: 3, waterY: 1.5, by: 1, assistBy: null, landX: 4, landZ: 5, last: false, cause: 'water' },
  tideWarning: { type: 'tideWarning', stage: 1, toLevel: 2 },
  tideRise: { type: 'tideRise', stage: 1, toLevel: 2 },
  suddenDeath: { type: 'suddenDeath' },
  bonfireOut: { type: 'bonfireOut', id: 0, x: 1, y: 2, z: 3 },
  itemSpawn: { type: 'itemSpawn', id: 1, kind: 'oil', x: 1, y: 2, z: 3 },
  itemPickup: { type: 'itemPickup', id: 1, kind: 'oil', by: 3, x: 1, y: 2, z: 3 },
  itemLost: { type: 'itemLost', id: 1, x: 1, y: 2, z: 3 },
  meteorWarn: { type: 'meteorWarn', id: 1, x: 1, y: 2, z: 3, radius: 3.6 },
  explosion: { type: 'explosion', source: 'firework', by: 2, x: 1, y: 2, z: 3, radius: 3.6, inWater: false },
  explosionHit: { type: 'explosionHit', victim: 1, by: 0, power: 0.5 },
  gust: { type: 'gust', id: 1, x: 1, z: 3, radius: 3, hits: 1 },
  roundEnd: { type: 'roundEnd', ranking: [[0]], winnerTeam: null },
  emberSpawn: { type: 'emberSpawn', id: 1, x: 1, y: 2, z: 3, big: false },
  emberWarn: { type: 'emberWarn', id: 1, x: 1, y: 2, z: 3 },
  emberPickup: { type: 'emberPickup', id: 1, by: 0, value: 12, big: false, x: 1, y: 2, z: 3, charge: 12 },
  emberDrop: { type: 'emberDrop', from: 0, id: 1, x: 1, y: 2, z: 3, value: 15 },
  emberLost: { type: 'emberLost', id: 1, x: 1, y: 2, z: 3 },
  chargeLevel: { type: 'chargeLevel', id: 0, level: 1, up: true },
  lowFlame: { type: 'lowFlame', id: 0 },
  superWindup: { type: 'superWindup', id: 0, x: 1, y: 2, z: 3, radius: 7.5 },
  superCancel: { type: 'superCancel', id: 0 },
  superRelease: { type: 'superRelease', id: 0, x: 1, y: 2, z: 3, radius: 7.5 },
  superHit: { type: 'superHit', attacker: 0, victim: 1, x: 1, y: 2, z: 3, power: 0.5 },
};

describe('planFx: 全イベントへの対応', () => {
  it('SimEvent のすべての種類にハンドラがあり、例外を出さず配列を返す', () => {
    expect([...FX_EVENT_TYPES].sort()).toEqual(Object.keys(SAMPLES).sort());
    for (const e of Object.values(SAMPLES)) expect(Array.isArray(plan(e as SimEvent))).toBe(true);
  });
  it('知らない種類が来ても例外にならず、何も出さない', () => {
    expect(plan({ type: 'somethingNew' } as unknown as SimEvent)).toEqual([]);
    expect(plan(null as unknown as SimEvent)).toEqual([]);
  });
  it('生成するコマンドの数値はすべて有限', () => {
    for (const e of Object.values(SAMPLES)) {
      for (const c of plan(e as SimEvent)) {
        for (const v of Object.values(c)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});

describe('planFx: B-8 / B-9 の発生量', () => {
  it('ダッシュ開始: dust 8 を後方へ', () => {
    const c = emits(plan(SAMPLES.dashStart), 'dust')[0];
    expect(c).toMatchObject({ kind: 'emit', count: EMIT_COUNTS.dashStartDust, dirX: -1 });
  });
  it('ダッシュ命中: spark 18 と攻撃側の色の trail 10 と閃光', () => {
    const cmds = plan(SAMPLES.dashHit);
    expect(emits(cmds, 'spark')[0]).toMatchObject({ count: 18 });
    expect(emits(cmds, 'trail1')[0]).toMatchObject({ count: 10 });
    expect(cmds.some((c) => c.kind === 'flash' && c.flash === 'dashHit')).toBe(true);
  });
  it('相殺: spark 40、dust 12、閃光、リング', () => {
    const cmds = plan(SAMPLES.clash);
    expect(emits(cmds, 'spark')[0]).toMatchObject({ count: 40 });
    expect(emits(cmds, 'dust')[0]).toMatchObject({ count: 12 });
    expect(cmds.some((c) => c.kind === 'flash' && c.flash === 'clash')).toBe(true);
    expect(cmds.some((c) => c.kind === 'ring')).toBe(true);
  });
  it('爆ぜ: dust は輪状に 14、spark 8、リング。ひびも閃光も出ない', () => {
    const cmds = plan(SAMPLES.burst);
    expect(emits(cmds, 'dust')[0]).toMatchObject({ kind: 'emitRing', count: 14, radius: 3.5 });
    expect(emits(cmds, 'spark')[0]).toMatchObject({ count: 8 });
    expect(cmds.some((c) => c.kind === 'ring')).toBe(true);
    expect(cmds.some((c) => c.kind === 'decal' || c.kind === 'flash')).toBe(false);
  });
  it('着地 dust 6 / 入水 splash 22 + steam 6 / 岸へ復帰 splash 8', () => {
    expect(emits(plan(SAMPLES.land), 'dust')[0]).toMatchObject({ count: 6 });
    const splash = plan(SAMPLES.splash);
    expect(emits(splash, 'splash')[0]).toMatchObject({ count: 22, y: 1.5 });
    expect(emits(splash, 'steam')[0]).toMatchObject({ count: 6 });
    expect(emits(plan(SAMPLES.recover), 'splash')[0]).toMatchObject({ count: 8 });
  });
  it('消灯: steam 26 + splash 14、飛沫のデカールは押した側の色で最後に陸にいた位置へ。自滅は白', () => {
    const cmds = plan(SAMPLES.extinguish);
    expect(emits(cmds, 'steam')[0]).toMatchObject({ count: 26 });
    expect(emits(cmds, 'splash')[0]).toMatchObject({ count: 14 });
    expect(cmds.find((c) => c.kind === 'decal')).toMatchObject({ decal: 'splash', x: 4, z: 5, tint: PLAYER_COLORS[1], size: DECALS.splash.size });
    const self = plan({ ...SAMPLES.extinguish, by: null });
    expect(self.find((c) => c.kind === 'decal')).toMatchObject({ tint: DECALS.splash.selfTint });
  });
  it('かがり火の水没 steam 30 / アイテム取得: 取得者の色の trail 16 + spark 6', () => {
    expect(emits(plan(SAMPLES.bonfireOut), 'steam')[0]).toMatchObject({ count: 30 });
    const pick = plan(SAMPLES.itemPickup);
    expect(emits(pick, 'trail3')[0]).toMatchObject({ count: 16 });
    expect(emits(pick, 'spark')[0]).toMatchObject({ count: 6 });
  });
  it('花火の爆発: firework 80 (攻撃側の色)、spark 30、dust 16、焦げ跡、閃光、リング', () => {
    const cmds = plan(SAMPLES.explosion);
    expect(cmds.find((c) => c.kind === 'firework')).toMatchObject({ count: 80, color: PLAYER_COLORS[2] });
    expect(emits(cmds, 'spark')[0]).toMatchObject({ count: 30 });
    expect(emits(cmds, 'dust')[0]).toMatchObject({ count: 16 });
    expect(cmds.find((c) => c.kind === 'decal')).toMatchObject({ decal: 'scorch', size: DECALS.scorch.size });
    expect(cmds.find((c) => c.kind === 'flash')).toMatchObject({ flash: 'explosion' });
    expect(cmds.some((c) => c.kind === 'ring')).toBe(true);
  });
  it('流星の着弾: spark 50 + dust 24。水面なら splash 40 で焦げ跡なし', () => {
    const land = plan({ ...SAMPLES.explosion, source: 'meteor', by: null });
    expect(emits(land, 'spark')[0]).toMatchObject({ count: 50 });
    expect(emits(land, 'dust')[0]).toMatchObject({ count: 24 });
    expect(land.some((c) => c.kind === 'decal')).toBe(true);
    expect(emits(land, 'splash')).toHaveLength(0);
    const water = plan({ ...SAMPLES.explosion, source: 'meteor', by: null, inWater: true });
    expect(emits(water, 'splash')[0]).toMatchObject({ count: 40 });
    expect(water.some((c) => c.kind === 'decal')).toBe(false);
  });
  it('ヒトダマの突風: wisp 20 と小さなリング', () => {
    const cmds = plan(SAMPLES.gust);
    expect(emits(cmds, 'wisp')[0]).toMatchObject({ count: 20 });
    const ring = cmds.find((c) => c.kind === 'ring');
    expect(ring).toBeDefined();
    expect(ring?.kind === 'ring' && ring.scale).toBeLessThan(1);
  });
  it('突風の高さは「地面か水面の高い方 + 1.2」(ヒトダマ本体に合わせる)', () => {
    const at = (ground: number, water: number): readonly FxCommand[] => planFx(SAMPLES.gust, { ...ctx, groundAt: () => ground, waterLevel: water });
    const ys = (cmds: readonly FxCommand[]): number[] =>
      cmds.flatMap((c) => (c.kind === 'ring' || c.kind === 'emit' ? [c.y] : []));
    expect(ys(at(0, 3))).toEqual([4.2, 4.2]);
    expect(ys(at(5, 3))).toEqual([6.2, 6.2]);
  });
});

describe('advanceCadence', () => {
  it('間隔ごとに 1 回ずつ発火し、余りを持ち越す', () => {
    let acc = 0;
    let fires = 0;
    for (let i = 0; i < 60; i++) {
      const r = advanceCadence(acc, 1 / 60, 0.09);
      acc = r.acc;
      fires += r.fires;
    }
    expect(fires).toBe(11);
    expect(acc).toBeLessThan(0.09);
  });
  it('長い停止の後でも一度に出しすぎない (上限 3)', () => {
    expect(advanceCadence(0, 5, 0.1).fires).toBe(3);
  });
});

describe('planFx: 改訂9 (火種、灯気、奥義、吹き消し)', () => {
  it('吹き消し: 煙が上がり、水しぶき・水蒸気・水のデカールは出ない', () => {
    const cmds = plan({ ...SAMPLES.extinguish, cause: 'snuffed' });
    expect(emits(cmds, 'smoke')[0]).toMatchObject({ count: EMIT_COUNTS.snuff.smoke, dirY: 1 });
    expect(emits(cmds, 'splash')).toHaveLength(0);
    expect(emits(cmds, 'steam')).toHaveLength(0);
    expect(cmds.some((c) => c.kind === 'decal')).toBe(false);
  });
  it('吹き消しの煙は陸なら地面の上、水面の上なら水面の上に出る', () => {
    const at = (ground: number): number => (emits(planFx({ ...SAMPLES.extinguish, cause: 'snuffed' }, { ...ctx, groundAt: () => ground }), 'smoke')[0] as { y: number }).y;
    expect(at(5)).toBeGreaterThan(5);
    expect(at(0)).toBeGreaterThan(1.5);
  });
  it('水没の消灯は従来どおり (cause: water)', () => {
    const cmds = plan(SAMPLES.extinguish);
    expect(emits(cmds, 'smoke')).toHaveLength(0);
    expect(emits(cmds, 'splash')).toHaveLength(1);
  });

  it('火種を拾う: 吸い込みの軌跡と火の粉。大火種は金の閃光と輪も出る', () => {
    const small = plan(SAMPLES.emberPickup);
    expect(small.find((c) => c.kind === 'flight')).toMatchObject({ by: 0, big: false });
    expect(emits(small, 'spark')[0]).toMatchObject({ count: EMIT_COUNTS.emberPickup.spark });
    expect(small.some((c) => c.kind === 'flash')).toBe(false);
    const big = plan({ ...SAMPLES.emberPickup, big: true, value: 50 });
    expect(big.find((c) => c.kind === 'flight')).toMatchObject({ big: true });
    expect(emits(big, 'spark')[0]).toMatchObject({ count: EMIT_COUNTS.emberPickup.bigSpark });
    expect(big.find((c) => c.kind === 'flash')).toMatchObject({ flash: 'emberBig' });
    expect(big.find((c) => c.kind === 'ring')).toMatchObject({ color: EMBER_FX.big.color });
  });
  it('大火種の予告: 地面に輪が広がる', () => {
    expect(plan(SAMPLES.emberWarn).find((c) => c.kind === 'ring')).toMatchObject({ color: EMBER_FX.warn.color });
  });
  it('火種が水没すると小さい水しぶき (水面の上)', () => {
    const c = emits(plan(SAMPLES.emberLost), 'splash')[0] as { y: number };
    expect(c.y).toBeGreaterThan(1.5);
  });

  it('段が上がる: その人の位置に閃光と輪と火の粉。下がるときは小さい火の粉だけ。位置が分からなければ何も出さない', () => {
    const up = plan(SAMPLES.chargeLevel);
    expect(up.find((c) => c.kind === 'flash')).toMatchObject({ flash: 'levelUp', x: 5, z: 7 });
    expect(up.find((c) => c.kind === 'ring')).toMatchObject({ radius: AURA.levelUpRing });
    expect(emits(up, 'spark')[0]).toMatchObject({ count: EMIT_COUNTS.levelUp.spark });
    const down = plan({ ...SAMPLES.chargeLevel, up: false });
    expect(down.some((c) => c.kind === 'flash' || c.kind === 'ring')).toBe(false);
    expect(plan({ ...SAMPLES.chargeLevel, id: 2 })).toEqual([]);
  });

  it('奥義の構え: 火の粉と小さい閃光 (輪は状態から出る)', () => {
    const cmds = plan(SAMPLES.superWindup);
    expect(emits(cmds, 'spark')).toHaveLength(1);
    expect(cmds.find((c) => c.kind === 'flash')).toMatchObject({ flash: 'superWindup' });
    expect(cmds.some((c) => c.kind === 'ring')).toBe(false);
  });
  it('奥義の中断: 火の粉と煙', () => {
    const cmds = plan(SAMPLES.superCancel);
    expect(emits(cmds, 'spark')).toHaveLength(1);
    expect(emits(cmds, 'smoke')).toHaveLength(1);
  });
  it('奥義の発動: 半径 7.5 の二重の輪 (外はプレイヤー色、内は白)、白い閃光、火の粉、輪状の土煙、大きい焦げ跡', () => {
    const cmds = plan(SAMPLES.superRelease);
    const rings = cmds.filter((c) => c.kind === 'ring');
    expect(rings).toHaveLength(2);
    expect(rings[0]).toMatchObject({ radius: 7.5, color: PLAYER_COLORS[0], scale: 1 });
    expect(rings[1]).toMatchObject({ radius: 7.5, color: 0xffffff });
    expect((rings[1] as { scale: number }).scale).toBeLessThan(1);
    expect(cmds.find((c) => c.kind === 'flash')).toMatchObject({ flash: 'superRelease', color: 0xffffff });
    expect(emits(cmds, 'spark')[0]).toMatchObject({ count: EMIT_COUNTS.superRelease.spark });
    expect(cmds.find((c) => c.kind === 'firework')).toMatchObject({ color: PLAYER_COLORS[0] });
    expect(cmds.filter((c) => c.kind === 'emitRing').some((c) => (c as { emitter: string }).emitter === 'dust')).toBe(true);
    expect(cmds.find((c) => c.kind === 'decal')).toMatchObject({ decal: 'scorch', size: DECALS.superScorch.size });
    expect(DECALS.superScorch.size).toBeGreaterThan(DECALS.scorch.size);
  });
  it('奥義の発動: 閃光は 0.1 秒以内に引き、輪は閃光より長く残って範囲 7.5u を読ませる', () => {
    const cmds = plan(SAMPLES.superRelease);
    const flash = cmds.find((c) => c.kind === 'flash') as { override?: { sec: number; sprite: number } } | undefined;
    expect(flash?.override?.sec).toBeLessThanOrEqual(0.1);
    expect(flash?.override?.sprite ?? 99).toBeLessThan(10);
    const rings = cmds.filter((c) => c.kind === 'ring') as { sec?: number }[];
    for (const r of rings) expect(r.sec ?? 0).toBeGreaterThan(0.3);
    expect(rings[0]?.sec ?? 0).toBeGreaterThanOrEqual(rings[1]?.sec ?? 0);
  });
  it('奥義の発動: 火の粉と火種の粒が半径 7.5u の縁に輪を描いて出る', () => {
    const rims = plan(SAMPLES.superRelease).filter((c) => c.kind === 'emitRing') as { emitter: string; radius: number }[];
    expect(rims.map((r) => r.emitter).sort()).toEqual(['dust', 'ember', 'spark']);
    for (const r of rims.filter((x) => x.emitter !== 'dust')) expect(r.radius).toBe(7.5);
  });
  it('奥義の命中: 火の粉と閃光', () => {
    const cmds = plan(SAMPLES.superHit);
    expect(emits(cmds, 'spark')).toHaveLength(1);
    expect(cmds.some((c) => c.kind === 'flash')).toBe(true);
  });
  it('溜め爆ぜの演出は無い (爆ぜは 1 種類)', () => {
    const keys = [...FX_EVENT_TYPES].filter((k) => /charge(Start|End)|burstCharged|counter/i.test(k));
    expect(keys).toEqual([]);
  });
});
