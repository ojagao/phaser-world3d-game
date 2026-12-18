import { describe, expect, it } from 'vitest';
import type { RenderFrame } from '../../contracts/render';
import { DECALS } from '../../config/feel/decals';
import { PLAYER_COLORS, TEAM_COLORS } from '../../config/palette';
import { makeTestPlayer, makeTestRound } from '../../sim/testing';
import type { EmberState, ItemState, MeteorState, PlayerId, RoundState, SimEvent } from '../../sim/types';
import { createActors, type ActorsHandle } from './index';
import { FakeMesh, FakeWorld } from './fakeWorld.testutil';
import { createPlayerModel, TEAM_RING_SIZE } from './playerModel';

const frameOf = (curr: RoundState, over: Partial<RenderFrame> = {}): RenderFrame => ({
  prev: curr, curr, alpha: 1, events: [], realTime: 1, realDt: 1 / 60, frozen: false, paused: false,
  cameraMode: 'play', cameraModeT: 0, cameraModeDuration: 0, focusIds: [], lanternLedger: [], dawn: 0, attract: false, layout: 'match', ...over,
});

function setup(quality: 'high' | 'mid' | 'low' = 'high'): { readonly world: FakeWorld; readonly actors: ActorsHandle } {
  const world = new FakeWorld();
  const actors = createActors({} as never, world.asWorld(), { quality });
  return { world, actors };
}

const withPlayer = (state: RoundState, id: PlayerId, over: Parameters<typeof makeTestPlayer>[0]): RoundState => ({
  ...state, players: state.players.map((p) => (p.id === id ? { ...p, ...over } : p)),
});

const ALL_EVENTS: readonly SimEvent[] = [
  { type: 'dashStart', id: 0, x: 1, y: 3, z: 2, dirX: 1, dirZ: 0, firework: false },
  { type: 'waterSkip', id: 0, x: 1, z: 3, dirX: 1, dirZ: 0 },
  { type: 'dashHit', attacker: 1, victim: 0, x: 1, y: 3, z: 2, dirX: 1, dirZ: 0, power: 0.5 },
  { type: 'clash', a: 0, b: 1, x: 1, y: 3, z: 2 },
  { type: 'burst', id: 0, x: 2, y: 3, z: 2, radius: 3.5 },
  { type: 'burstHit', attacker: 0, victim: 1, x: 2, y: 3, z: 2, power: 0.5 },
  { type: 'land', id: 0, x: 1, y: 3, z: 2, speed: 5 },
  { type: 'splash', id: 0, x: 1, z: 3, waterY: 1.4 },
  { type: 'recover', id: 0, x: 1, z: 3 },
  { type: 'extinguish', id: 0, x: 1, z: 3, waterY: 1.4, by: 1, assistBy: null, landX: 3, landZ: 3, last: false, cause: 'water' },
  { type: 'tideWarning', stage: 1, toLevel: 2 },
  { type: 'tideRise', stage: 1, toLevel: 2 },
  { type: 'suddenDeath' },
  { type: 'bonfireOut', id: 0, x: 1, y: 3, z: 2 },
  { type: 'itemSpawn', id: 1, kind: 'oil', x: 1, y: 3, z: 2 },
  { type: 'itemPickup', id: 1, kind: 'oil', by: 0, x: 1, y: 3, z: 2 },
  { type: 'itemLost', id: 1, x: 1, y: 3, z: 2 },
  { type: 'meteorWarn', id: 1, x: 1, y: 3, z: 2, radius: 3.6 },
  { type: 'explosion', source: 'firework', by: 1, x: 2, y: 3, z: 2, radius: 3.6, inWater: false },
  { type: 'explosion', source: 'meteor', by: null, x: -2, y: 3, z: 2, radius: 3.6, inWater: true },
  { type: 'explosionHit', victim: 1, by: 0, power: 0.5 },
  { type: 'gust', id: 1, x: 1, z: 3, radius: 3, hits: 1 },
  { type: 'roundEnd', ranking: [[0]], winnerTeam: null },
  { type: 'emberSpawn', id: 1, x: 1, y: 3, z: 2, big: false },
  { type: 'emberWarn', id: 2, x: 1, y: 3, z: 2 },
  { type: 'emberPickup', id: 1, by: 0, value: 12, big: false, x: 1, y: 3, z: 2, charge: 12 },
  { type: 'emberPickup', id: 2, by: 1, value: 50, big: true, x: 1, y: 3, z: 2, charge: 50 },
  { type: 'emberDrop', from: 0, id: 3, x: 1, y: 3, z: 2, value: 15 },
  { type: 'emberLost', id: 4, x: 1, y: 1, z: 2 },
  { type: 'chargeLevel', id: 0, level: 3, up: true },
  { type: 'lowFlame', id: 0 },
  { type: 'superWindup', id: 0, x: 1, y: 3, z: 2, radius: 7.5 },
  { type: 'superCancel', id: 0 },
  { type: 'superRelease', id: 0, x: 1, y: 3, z: 2, radius: 7.5 },
  { type: 'superHit', attacker: 0, victim: 1, x: 1, y: 3, z: 2, power: 0.5 },
  { type: 'extinguish', id: 1, x: 1, z: 3, waterY: 1.4, by: 0, assistBy: null, landX: 3, landZ: 3, last: false, cause: 'snuffed' },
  { type: 'neverSeenBefore' } as unknown as SimEvent,
];

describe('createActors: 数の不変条件', () => {
  it('エミッタはちょうど 14 本。蛍だけ emitting: true', () => {
    const { world, actors } = setup();
    expect(world.emitters).toHaveLength(14);
    expect(actors.debug().emitterCount).toBe(14);
    expect(world.emitters.filter((e) => e.emitting).map((e) => e.name)).toEqual(['firefly']);
  });

  it('ラウンドをまたいでメッシュ・ライト・エミッタの総数が増えない (戦いの跡は消える)', () => {
    const { world, actors } = setup();
    const round = makeTestRound();
    const items: ItemState[] = [{ id: 1, kind: 'oil', x: 2, z: 2, groundY: 3, age: 0 }, { id: 2, kind: 'firework', x: -2, z: 2, groundY: 3, age: 0 }];
    const meteors: MeteorState[] = [{ id: 3, x: 0, z: 4, groundY: 4, t: 1.9, radius: 3.6 }];
    const busy = { ...round, items, meteors };
    actors.buildRound(round);
    actors.update(frameOf(busy, { events: [], realTime: 0 }));   // 灯気の輪は最初の更新で全部作る。基準はその後
    actors.buildRound(round);
    const baseline = { m: world.meshes.length, l: world.lights.length, e: world.emitters.length };
    for (let r = 0; r < 4; r++) {
      actors.buildRound(round);
      for (let f = 0; f < 5; f++) actors.update(frameOf(busy, { events: ALL_EVENTS, realTime: r * 10 + f * 0.1 }));
      actors.buildRound(round);
      expect(world.meshes.length).toBe(baseline.m);
      expect(world.lights.length).toBeLessThanOrEqual(baseline.l + 2);
      expect(world.emitters.length).toBe(baseline.e);
      expect(actors.debug().trailCount).toBe(0);
    }
  });

  it('火種、灯気の輪、奥義の構えを出しながらラウンドを繰り返しても、メッシュとライトが増えない', () => {
    const { world, actors } = setup();
    const round = makeTestRound();
    const embers: EmberState[] = [
      ...Array.from({ length: 14 }, (_, i): EmberState => ({ id: i + 1, x: i - 7, z: 2, groundY: 3, value: 12, big: false, age: 2, ttl: null })),
      { id: 50, x: 0, z: -3, groundY: 4, value: 50, big: true, age: 2, ttl: null },
    ];
    const busy = {
      ...withPlayer(withPlayer(round, 0, { charge: 100 }), 1, { charge: 0, action: 'superWindup', actionT: 0.2 }),
      embers, emberWarns: [{ id: 60, x: 3, z: 3, groundY: 3, t: 1 }],
    };
    actors.buildRound(round);
    actors.update(frameOf(busy, { events: ALL_EVENTS }));
    actors.buildRound(round);
    const baseline = { m: world.meshes.length, l: world.lights.length };
    for (let r = 0; r < 4; r++) {
      actors.buildRound(round);
      for (let f = 0; f < 5; f++) actors.update(frameOf(busy, { events: ALL_EVENTS, realTime: r * 10 + f * 0.1 }));
    }
    actors.buildRound(round);
    expect(world.meshes.length).toBe(baseline.m);
    expect(world.lights.length).toBeLessThanOrEqual(baseline.l + 2);
    expect(world.emitters).toHaveLength(14);
  });

  it('戦いの跡のデカールは 40 枚以内', () => {
    const { actors } = setup();
    const round = makeTestRound();
    actors.buildRound(round);
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const ev: SimEvent = { type: 'explosion', source: 'firework', by: 1, x: Math.cos(a) * 6, y: 3, z: Math.sin(a) * 6, radius: 3.6, inWater: false };
      actors.update(frameOf(round, { events: [ev], realTime: i * 0.05 }));
      expect(actors.debug().trailCount).toBeLessThanOrEqual(40);
    }
    expect(actors.debug().trailCount).toBe(40);
  });

  it('水没した戦いの跡は壊れる', () => {
    const { actors } = setup();
    const round = makeTestRound();
    actors.buildRound(round);
    const ev: SimEvent = { type: 'explosion', source: 'firework', by: 1, x: 12, y: 3, z: 0, radius: 3.6, inWater: false };
    actors.update(frameOf(round, { events: [ev] }));
    expect(actors.debug().trailCount).toBe(1);
    const flooded = { ...round, tide: { ...round.tide, level: 6 } };
    actors.update(frameOf(flooded, { realTime: 2 }));
    expect(actors.debug().trailCount).toBe(0);
  });
});

describe('createActors: 描画の規則', () => {
  it('デカールに setGlow を付けない。足元リングの明暗で setAlpha を呼ばない', () => {
    const { world, actors } = setup();
    const round = makeTestRound();
    actors.buildRound(round);
    for (let f = 0; f < 30; f++) {
      const ev: readonly SimEvent[] = f % 10 === 0 ? ALL_EVENTS : [];
      const state = withPlayer(round, 0, { dashCd: f % 2 === 0 ? 0.5 : 0, x: f * 0.1 });
      actors.update(frameOf(state, { events: ev, realTime: f / 60 }));
    }
    const decals = world.meshes.filter((m) => m.decal);
    expect(decals.length).toBeGreaterThan(8);
    for (const d of decals) {
      expect(d.glowCalls, `decal ${d.frame}`).toEqual([]);
      if (d.frame === 'ring-solid' || d.frame === 'ring-dash') expect(d.alphaCalls).toEqual([]);
    }
  });

  it('目と足は castShadow: false、胴は影を落とす', () => {
    const world = new FakeWorld();
    const model = createPlayerModel(world.asWorld(), 0);
    for (const m of [...model.eyes, ...model.feet]) expect((m as unknown as FakeMesh).castShadow).toBe(false);
    expect((model.body as unknown as FakeMesh).castShadow).toBe(true);
    expect((model.footRing as unknown as FakeMesh).glowCalls).toEqual([]);
    expect((model.body as unknown as FakeMesh).glow).toBeGreaterThanOrEqual(0.3);
  });

  it('頭飾りは P1 笠 / P2 二本角 / P3 葉 / P4 輪 で、ジオメトリを二重に作らない', () => {
    const world = new FakeWorld();
    for (const id of [0, 1, 2, 3] as const) createPlayerModel(world.asWorld(), id);
    expect(world.geometries.get('lanternBody')).toBe(1);
    expect(world.geometries.get('leaf')).toBe(1);
    expect(world.geometries.get('halo')).toBe(1);
  });

  it('足元の印: 陸では足元リング、入水中は水中リング (どちらか一方が必ず出る)', () => {
    const { actors } = setup();
    const round = makeTestRound();
    actors.buildRound(round);
    for (let f = 0; f < 6; f++) {
      const wet = f >= 3;
      // 円錐の島の端 (x = 17) は 水位 1.44 より低い
      const state = withPlayer(round, 1, wet ? { x: 17, z: 0, y: 0.95, inWater: true, drown: 0.5 } : {});
      actors.update(frameOf(state, { realTime: f / 60 }));
      const m = actors.debug().models.find((x) => x.id === 1);
      expect(m?.footRingShown === true, `f=${f}`).toBe(!wet);
      expect(m?.waterRingShown === true, `f=${f}`).toBe(wet);
    }
  });

  it('チーム戦のあいだだけ、足元リングの外側にチーム色の輪を出す (個人戦では出さない)', () => {
    const teamRings = (w: FakeWorld): FakeMesh[] => w.meshes.filter((m) => m.decal && m.size === TEAM_RING_SIZE);
    const ffa = setup();
    const round = makeTestRound();
    ffa.actors.buildRound(round);
    ffa.actors.update(frameOf(round));
    expect(teamRings(ffa.world).filter((m) => m.visible)).toHaveLength(0);

    const teamed = setup();
    const teams = [0, 0, 1, 1] as const;
    const pairs: RoundState = {
      ...round,
      config: { ...round.config, participants: round.config.participants.map((p) => ({ ...p, team: teams[p.id] ?? 0 })) },
      players: round.players.map((p) => ({ ...p, team: teams[p.id] ?? 0 })),
    };
    teamed.actors.buildRound(pairs);
    teamed.actors.update(frameOf(pairs));
    const shown = teamRings(teamed.world).filter((m) => m.visible);
    expect(shown.length).toBe(pairs.players.length);
    expect(shown.map((m) => m.tint).sort()).toEqual(pairs.players.map((p) => TEAM_COLORS[p.team === 0 ? 0 : 1]).sort());
  });

  it('生存中の全員で、リングはいつもどちらか一方だけ', () => {
    const { actors } = setup();
    const round = makeTestRound();
    actors.buildRound(round);
    actors.update(frameOf(round));
    for (const m of actors.debug().models) expect(m.footRingShown !== m.waterRingShown).toBe(true);
  });

  it('消灯したプレイヤーは本体を沈めて隠し、リングを出さず、ヒトダマが出る', () => {
    const { actors } = setup();
    const round = makeTestRound();
    actors.buildRound(round);
    const dead = withPlayer(round, 2, { alive: false, ghost: { x: 4, z: 4, vx: 0, vz: 0, gustCd: 1, assisted: false } });
    const ev: SimEvent = { type: 'extinguish', id: 2, x: 6, z: 6, waterY: 1.4, by: 0, assistBy: null, landX: 5, landZ: 5, last: false, cause: 'water' };
    actors.update(frameOf(dead, { events: [ev], realTime: 5 }));
    let m = actors.debug().models.find((x) => x.id === 2);
    expect(m?.visible).toBe(true);
    expect(m?.footRingShown).toBe(false);
    expect(m?.ghostShown).toBe(true);
    actors.update(frameOf(dead, { realTime: 6.2 }));
    m = actors.debug().models.find((x) => x.id === 2);
    expect(m?.visible).toBe(false);
    expect(m?.ghostShown).toBe(true);
  });
});

describe('createActors: id でモデルを引く', () => {
  it('id 0 と 2 だけの試合: id 2 は 3P のモデルに入り、1P と 3 番目以外は隠れる', () => {
    const { actors } = setup();
    const round = makeTestRound({}, { ids: [0, 2] });
    actors.buildRound(round);
    actors.update(frameOf(round));
    const models = actors.debug().models;
    const spawn2 = round.island.spawns[2];
    expect(models.map((m) => m.visible)).toEqual([true, false, true, false]);
    expect(models[2]?.x).toBeCloseTo(spawn2?.x ?? NaN, 6);
    expect(models[2]?.z).toBeCloseTo(spawn2?.z ?? NaN, 6);
    expect(round.players[1]?.id).toBe(2);
  });
});

describe('createActors: 補間と一時停止', () => {
  it('位置を prev と curr の alpha で補間する', () => {
    const { actors } = setup();
    const a = makeTestRound();
    const b = withPlayer(a, 0, { x: 10, z: -4 });
    const startX = a.players[0]?.x ?? 0;
    actors.buildRound(a);
    actors.update(frameOf(b, { prev: a, alpha: 0.5 }));
    expect(actors.debug().models[0]?.x).toBeCloseTo((startX + 10) / 2, 6);
  });

  it('paused の間は何も動かさず、エミッタを止める', () => {
    const { world, actors } = setup();
    const a = makeTestRound();
    actors.buildRound(a);
    actors.update(frameOf(a));
    const before = actors.debug().models[0]?.x;
    actors.setPaused(true);
    expect(world.emitters.every((e) => !e.active)).toBe(true);
    actors.update(frameOf(withPlayer(a, 0, { x: 9 }), { events: ALL_EVENTS }));
    expect(actors.debug().models[0]?.x).toBe(before);
    expect(world.emitters.reduce((n, e) => n + e.emitted.length, 0)).toBeGreaterThanOrEqual(0);
    actors.setPaused(false);
    expect(world.emitters.every((e) => e.active)).toBe(true);
    actors.update(frameOf(withPlayer(a, 0, { x: 9 }), { realTime: 2 }));
    expect(actors.debug().models[0]?.x).toBe(9);
  });
});

describe('createActors: イベントと演出', () => {
  it('すべての種類のイベント (と知らない種類) を流しても例外にならない', () => {
    const { actors } = setup();
    const round = makeTestRound();
    actors.buildRound(round);
    expect(() => actors.update(frameOf(round, { events: ALL_EVENTS }))).not.toThrow();
  });

  it('ダッシュ命中で、攻撃側の色の trail エミッタから粒が出る', () => {
    const { world, actors } = setup();
    const round = makeTestRound();
    actors.buildRound(round);
    actors.update(frameOf(round, { events: [ALL_EVENTS[2] as SimEvent] }));
    const trail1 = world.emitters.find((e) => e.name === 'trail1');
    expect(trail1?.emitted.some((e) => e.count === 10)).toBe(true);
    expect(trail1?.tint.start).toBe(PLAYER_COLORS[1]);
  });

  it('launchFirework は firework エミッタに 70 粒、勝者の色で出す', () => {
    const { world, actors } = setup();
    actors.launchFirework(1, 16, 2, PLAYER_COLORS[2]);
    const fw = world.emitters.find((e) => e.name === 'firework');
    expect(fw?.emitted).toEqual([{ count: 70, x: 1, y: 16, z: 2 }]);
    expect(fw?.tint.end).not.toBe(fw?.tint.start);
  });

  it('流星と予告の点: 12 個ずつ、落下中だけ球とライトが出る', () => {
    const { world, actors } = setup();
    const round = makeTestRound();
    actors.buildRound(round);
    const dotsBefore = world.meshes.filter((m) => m.decal && m.frame === 'd-dot');
    expect(dotsBefore).toHaveLength(24);
    const early: MeteorState = { id: 1, x: 0, z: 4, groundY: 4, t: 0.5, radius: 3.6 };
    actors.update(frameOf({ ...round, meteors: [early] }));
    expect(dotsBefore.filter((d) => d.visible)).toHaveLength(12);
    const meteorLights = world.lights.filter((l) => l.visible && l.intensity === 2.5);
    expect(meteorLights).toHaveLength(0);
    actors.update(frameOf({ ...round, meteors: [{ ...early, t: 2.0 }] }, { realTime: 2 }));
    expect(world.lights.filter((l) => l.visible && l.intensity === 2.5)).toHaveLength(1);
    actors.update(frameOf(round, { realTime: 3 }));
    expect(dotsBefore.filter((d) => d.visible)).toHaveLength(0);
  });

  it('かがり火は点灯中だけ ember を出し、輪も点灯中だけ見える', () => {
    const { world, actors } = setup();
    const round = makeTestRound();
    actors.buildRound(round);
    const ember = world.emitters.find((e) => e.name === 'ember');
    for (let f = 0; f < 30; f++) actors.update(frameOf(round, { realTime: f / 60, realDt: 1 / 60 }));
    expect(ember?.emitted.length ?? 0).toBeGreaterThanOrEqual(6);
    const rings = world.meshes.filter((m) => m.decal && m.frame === 'd-ring' && m.size === DECALS.recoverRing.size);
    expect(rings).toHaveLength(6);
    expect(rings.every((r) => r.visible)).toBe(true);
    const out = { ...round, bonfires: round.bonfires.map((b, i) => (i === 0 ? { ...b, lit: false } : b)) };
    actors.update(frameOf(out, { realTime: 2 }));
    expect(rings.filter((r) => r.visible)).toHaveLength(5);
  });
});

describe('createActors: 画質と破棄', () => {
  it('画質「低」で蛍を止め、アイテムのライトを作らない', () => {
    const { world, actors } = setup('low');
    const round = makeTestRound();
    actors.buildRound(round);
    expect(world.emitters.find((e) => e.name === 'firefly')?.emitting).toBe(false);
    const lights = world.lights.length;
    actors.update(frameOf({ ...round, items: [{ id: 1, kind: 'oil', x: 2, z: 2, groundY: 3, age: 0 }] }));
    expect(world.lights.length).toBe(lights);
  });

  it('画質「高」ならアイテムのライトを遅れて作り、setQuality("low") で消す', () => {
    const { world, actors } = setup('high');
    const round = makeTestRound();
    actors.buildRound(round);
    const lights = world.lights.length;
    const withItem = { ...round, items: [{ id: 1, kind: 'firework' as const, x: 2, z: 2, groundY: 3, age: 0 }] };
    actors.update(frameOf(withItem));
    expect(world.lights.length).toBe(lights + 1);
    actors.setQuality('low');
    actors.update(frameOf(withItem, { realTime: 2 }));
    expect(world.lights.filter((l) => l.color === 0xff4a6a && l.visible)).toHaveLength(0);
    expect(world.emitters.find((e) => e.name === 'firefly')?.emitting).toBe(false);
    actors.setQuality('mid');
    expect(world.emitters.find((e) => e.name === 'firefly')?.emitting).toBe(true);
  });

  it('タイルドライト非対応の GPU ではアイテムのライトを作らない', () => {
    const { world, actors } = setup('high');
    world.tiledLights = false;
    const round = makeTestRound();
    actors.buildRound(round);
    const lights = world.lights.length;
    actors.update(frameOf({ ...round, items: [{ id: 1, kind: 'oil', x: 2, z: 2, groundY: 3, age: 0 }] }));
    expect(world.lights.length).toBe(lights);
  });

  it('destroy は自分が作った物だけを片付ける', () => {
    const world = new FakeWorld();
    const stranger = world.addSphere(0, 0, 0, 1);
    const light = world.addLight(0, 0, 0, 1, 0, 1);
    const actors = createActors({} as never, world.asWorld(), { quality: 'mid' });
    actors.buildRound(makeTestRound());
    actors.update(frameOf(makeTestRound(), { events: [ALL_EVENTS[20] as SimEvent] }));
    actors.destroy();
    expect(world.meshes).toEqual([stranger]);
    expect(world.lights).toEqual([light]);
    expect(world.emitters).toHaveLength(0);
  });
});
